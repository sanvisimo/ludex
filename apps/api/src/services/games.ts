import { storeGameUrl } from '@repo/contracts';
import {
  type GameWebsiteType,
  type Store,
  storeValues,
} from '@repo/contracts/vocabulary';
import { db, schema } from '@repo/db';
import { and, asc, eq, inArray, notInArray, sql } from '@repo/db/orm';

import {
  findIgdbGameById,
  findIgdbGameBySlug,
  searchIgdbGames,
} from '../external/igdb';
import { openCriticVisible } from '../external/opencritic';
import { chunk } from '../lib/chunk';
import { enqueueEnrichment } from '../queue/enrichment';
import { reopenSourcesForNewExternalIds } from './enrichment';
import { pickSlugs, retryOnSlugConflict } from './game-slug';
import { igdbPlatformNamer, outOfTablePlatformName } from './platform-names';

// Postgres regge 65535 parametri per istruzione: con librerie da qualche
// migliaio di voci un colpo solo li sfonderebbe.
const READ_CHUNK = 1000;

const WRITE_CHUNK = 500;

/**
 * Le colonne che compongono GameSchema nel contratto. Tenerle esplicite evita
 * che una colonna aggiunta dall'enrichment finisca per sbaglio in una risposta
 * pubblica.
 *
 * Esportata perché la stessa forma serve anche a `backlog.ts`, che annida un
 * gioco in ogni riga: erano due elenchi gemelli, e una colonna aggiunta a uno
 * solo si scopriva a runtime, quando il contratto rifiutava la risposta.
 */
export const gameColumns = {
  id: true,
  slug: true,
  igdbId: true,
  name: true,
  coverImageId: true,
  firstReleaseDate: true,
  hltbMainMinutes: true,
  hltbHasSolo: true,
  hltbHasCoop: true,
  gameType: true,
  criticScore: true,
  criticScoreSource: true,
  createdAt: true,
} as const;

// Le stesse colonne nella forma che vuole `.returning()`, e `.select()`. Derivata da
// `gameColumns` e non riscritta a mano: erano due elenchi gemelli in tre punti,
// e una colonna aggiunta a uno solo sarebbe passata inosservata fino a un errore
// di validazione del contratto.
export const gameReturning = Object.fromEntries(
  Object.keys(gameColumns).map((name) => [
    name,
    schema.games[name as keyof typeof gameColumns],
  ]),
) as { [K in keyof typeof gameColumns]: (typeof schema.games)[K] };

/** L'id del gioco che ha questo slug, o null. */
export async function findGameIdBySlug(slug: string) {
  const game = await db.query.games.findFirst({
    columns: { id: true },
    where: eq(schema.games.slug, slug),
  });
  return game?.id ?? null;
}

export function findGameById(id: string) {
  return db.query.games.findFirst({
    columns: gameColumns,
    where: eq(schema.games.id, id),
  });
}

/**
 * Scheda completa: i campi dell'enrichment piu gli attributi.
 *
 * Restituisce anche quando ciascuna fonte e' stata sincronizzata, cosi la UI puo
 * distinguere "questo gioco non ha generi" da "l'enrichment non e ancora
 * passato" — che senza sarebbero indistinguibili. Sono due campi e non uno
 * perche' le fonti arrivano in momenti diversi: un gioco puo' avere i metadati
 * IGDB e non ancora le durate.
 */
export async function findGameDetailById(
  id: string,
  viewerId: string | null = null,
) {
  const game = await db.query.games.findFirst({
    columns: {
      ...gameColumns,
      summary: true,
      coverWidth: true,
      coverHeight: true,
      igdbSlug: true,
      artworkImageIds: true,
      screenshotImageIds: true,
      videos: true,
      developers: true,
      publishers: true,
      websites: true,
      platformIgdbIds: true,
      genreLabels: true,
      hltbMainMinutes: true,
      hltbPlusMinutes: true,
      hltbCompletionistMinutes: true,
      hltbAllStylesMinutes: true,
      hltbMainCount: true,
      hltbPlusCount: true,
      hltbCompletionistCount: true,
      hltbAllStylesCount: true,
      hltbHasSolo: true,
      hltbHasCoop: true,
      hltbHasVersus: true,
    },
    where: eq(schema.games.id, id),
    with: {
      attributes: {
        columns: {},
        with: {
          attribute: {
            columns: { id: true, kind: true, igdbId: true, name: true },
          },
        },
      },
      sources: { columns: { source: true, syncedAt: true, externalId: true } },
      scores: {
        columns: { gameId: false, createdAt: false, updatedAt: false },
      },
    },
  });

  if (!game) return null;

  const {
    attributes,
    sources,
    scores,
    igdbSlug,
    websites,
    platformIgdbIds,
    genreLabels,
    ...rest
  } = game;
  const externalId = (source: string) =>
    sources.find((row) => row.source === source)?.externalId ?? null;
  // OpenCritic spento (`SHOW_OPENCRITIC=0`): né voti né link escono da qui,
  // non solo dalla pagina. Le condizioni vietano anche di offrire i loro dati
  // tramite una nostra API.
  const showOpenCritic = openCriticVisible();

  const related = await findRelatedGames(id, viewerId);

  return {
    ...rest,
    scores: showOpenCritic
      ? scores
      : scores.filter((row) => row.source !== 'opencritic'),
    showOpenCritic,
    attributes: attributes.map((row) => row.attribute),
    genreLabels: genreLabels ?? [],
    igdbSyncedAt:
      sources.find((row) => row.source === 'igdb')?.syncedAt ?? null,
    hltbSyncedAt:
      sources.find((row) => row.source === 'hltb')?.syncedAt ?? null,
    related,
    seriesGames: await findSeriesGames(id, viewerId, [
      ...(rest.igdbId === null ? [] : [rest.igdbId]),
      ...related
        .filter((row) => row.kind !== 'similar')
        .map((row) => row.igdbId),
    ]),
    links: sourceLinks({
      igdbSlug,
      hltbId: externalId('hltb'),
      openCriticId: showOpenCritic ? externalId('opencritic') : null,
      metacriticSlug: externalId('metacritic'),
    }),
    storeLinks: await findStoreLinks(id, websites ?? []),
    // I negozi stanno in `storeLinks`: qui il resto, sito ufficiale, Wikipedia
    // e i negozi che non sono nostri (itch, App Store, Google Play).
    websites: (websites ?? []).filter((site) => !isStore(site.type)),
    releasePlatforms: await releasePlatforms(platformIgdbIds),
    owners: await ownersOf(id),
  };
}

/** Nascosti ed esclusi contano, come in home: sono giochi posseduti comunque. */
async function ownersOf(gameId: string) {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.backlog)
    .where(eq(schema.backlog.gameId, gameId));
  return row?.n ?? 0;
}

/**
 * Dove IGDB dice che il gioco è uscito, coi nostri nomi e slug: lo slug serve
 * alla pagina per riconoscere le piattaforme delle tue copie. Quelle che non
 * sappiamo nominare restano fuori.
 */
async function releasePlatforms(igdbIds: number[] | null) {
  if (!igdbIds) return null;
  if (igdbIds.length === 0) return [];
  const righe = await db
    .select({
      slug: schema.platforms.slug,
      igdbId: schema.platforms.igdbId,
      name: schema.platforms.name,
    })
    .from(schema.platforms)
    .where(inArray(schema.platforms.igdbId, igdbIds));
  const byName = new Map<string, { slug: string | null; name: string }>();
  for (const igdbId of igdbIds) {
    const riga = righe.find((row) => row.igdbId === igdbId);
    const name = riga?.name ?? outOfTablePlatformName(igdbId);
    if (name) byName.set(name, { slug: riga?.slug ?? null, name });
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function isStore(type: GameWebsiteType): type is GameWebsiteType & Store {
  return (storeValues as readonly string[]).includes(type);
}

/**
 * Dove si compra il gioco, per la card «Links» della scheda: un link per
 * negozio, dagli id di `external_ids` e dalla pagina che l'import ha salvato su
 * una copia di chiunque (`max(store_page)`, come la scheda admin: è un percorso
 * del negozio, non un dato di chi l'ha importato). Dentro un negozio vince l'id
 * che viene prima, per avere sempre lo stesso.
 *
 * Dove un link nostro non c'è (`storeGameUrl` nullo: Epic, Nintendo, GOG senza
 * pagina, o un negozio di cui non abbiamo l'id) ripiega sul link di IGDB
 * (`games.websites`). Un negozio senza nessuno dei due non compare: una riga
 * ferma non serve a nessuno. L'ordine è quello dell'enum dei negozi.
 */
async function findStoreLinks(
  gameId: string,
  websites: { type: GameWebsiteType; url: string }[],
) {
  const [ids, pages] = await Promise.all([
    db
      .select({
        store: schema.externalIds.source,
        externalId: schema.externalIds.externalId,
      })
      .from(schema.externalIds)
      .where(eq(schema.externalIds.gameId, gameId))
      .orderBy(
        asc(schema.externalIds.source),
        asc(schema.externalIds.externalId),
      ),
    db
      .select({
        store: schema.ownerships.store,
        storePage: sql<string | null>`max(${schema.ownerships.storePage})`,
      })
      .from(schema.ownerships)
      .innerJoin(
        schema.backlog,
        eq(schema.backlog.id, schema.ownerships.backlogId),
      )
      .where(eq(schema.backlog.gameId, gameId))
      .groupBy(schema.ownerships.store),
  ]);
  const pageOf = new Map(pages.map((row) => [row.store, row.storePage]));

  const links: { store: Store; url: string }[] = [];
  for (const { store, externalId } of ids) {
    if (links.some((link) => link.store === store)) continue;
    const url = storeGameUrl(store, externalId, pageOf.get(store) ?? null);
    if (url) links.push({ store, url });
  }
  for (const site of websites) {
    if (!isStore(site.type)) continue;
    if (links.some((link) => link.store === site.type)) continue;
    links.push({ store: site.type, url: site.url });
  }
  return links.sort(
    (a, b) => storeValues.indexOf(a.store) - storeValues.indexOf(b.store),
  );
}

/**
 * Padre, remake, remaster, edizioni estese e simili di un gioco, con ciò che
 * serve a mostrarli: il
 * nostro id se il gioco è in `games`, e se chi guarda ce l'ha nel backlog.
 *
 * Le due LEFT JOIN sono il motivo per cui `game_related` tiene l'`igdbId` e
 * non una FK: un gioco legato che entra in `games` dopo — lo importa
 * qualcuno — si ritrova qui senza che nessuno riscriva la riga.
 */
async function findRelatedGames(gameId: string, viewerId: string | null) {
  const rows = await db
    .select({
      kind: schema.gameRelated.kind,
      igdbId: schema.gameRelated.igdbId,
      name: schema.gameRelated.name,
      coverImageId: schema.gameRelated.coverImageId,
      gameId: schema.games.id,
      slug: schema.games.slug,
      status: schema.backlog.status,
    })
    .from(schema.gameRelated)
    .leftJoin(schema.games, eq(schema.games.igdbId, schema.gameRelated.igdbId))
    .leftJoin(
      schema.backlog,
      and(
        eq(schema.backlog.gameId, schema.games.id),
        // Da sloggati nessuno possiede niente: la condizione non trova righe.
        viewerId ? eq(schema.backlog.userId, viewerId) : sql`false`,
      ),
    )
    .where(eq(schema.gameRelated.gameId, gameId))
    // L'ordine dell'enum è padre, remake, remaster, edizioni estese, simili:
    // quello della pagina.
    .orderBy(schema.gameRelated.kind, schema.gameRelated.position);

  return rows.map((row) => ({ ...row, owned: row.status !== null }));
}

/**
 * Gli altri giochi delle serie di un gioco, in ordine di uscita e una volta sola
 * anche se stanno in due serie (_Metroid Prime 2_ è in «Metroid» e in «Metroid
 * Prime»). Chi non ha una data va in fondo.
 */
async function findSeriesGames(
  gameId: string,
  viewerId: string | null,
  excludedIgdbIds: number[],
) {
  const rows = await db
    .selectDistinctOn([schema.seriesGames.igdbId], {
      igdbId: schema.seriesGames.igdbId,
      name: schema.seriesGames.name,
      coverImageId: schema.seriesGames.coverImageId,
      firstReleaseDate: schema.seriesGames.firstReleaseDate,
      gameId: schema.games.id,
      slug: schema.games.slug,
      status: schema.backlog.status,
    })
    .from(schema.gameAttributes)
    .innerJoin(
      schema.seriesGames,
      eq(schema.seriesGames.attributeId, schema.gameAttributes.attributeId),
    )
    .leftJoin(schema.games, eq(schema.games.igdbId, schema.seriesGames.igdbId))
    .leftJoin(
      schema.backlog,
      and(
        eq(schema.backlog.gameId, schema.games.id),
        viewerId ? eq(schema.backlog.userId, viewerId) : sql`false`,
      ),
    )
    .where(
      and(
        eq(schema.gameAttributes.gameId, gameId),
        notInArray(schema.seriesGames.igdbId, excludedIgdbIds),
      ),
    )
    .orderBy(schema.seriesGames.igdbId);

  const time = (date: Date | null) => date?.getTime() ?? Infinity;
  return rows
    .sort((a, b) =>
      time(a.firstReleaseDate) === time(b.firstReleaseDate)
        ? a.name.localeCompare(b.name)
        : time(a.firstReleaseDate) - time(b.firstReleaseDate),
    )
    .map((row) => ({
      igdbId: row.igdbId,
      name: row.name,
      coverImageId: row.coverImageId,
      gameId: row.gameId,
      slug: row.slug,
      status: row.status,
      owned: row.status !== null,
      releaseYear: row.firstReleaseDate?.getUTCFullYear() ?? null,
    }));
}

/**
 * La pagina del gioco su ciascuna fonte, dai riferimenti che l'enrichment ha
 * salvato. Le forme sono state provate a mano su giochi veri (12d):
 *
 * - IGDB e Metacritic per slug, che abbiamo;
 * - HLTB per id;
 * - OpenCritic vuole `/game/{id}/{slug}`, ma lo slug **non lo guarda**: senza
 *   dà 404, con uno qualunque apre la pagina giusta. Il suo non lo salviamo, e
 *   si usa quello IGDB, che quasi sempre coincide ed è ciò da cui l'aggancio a
 *   OpenCritic passa (via Wikidata). Dove manca, uno fisso.
 */
export function sourceLinks(refs: {
  igdbSlug: string | null;
  hltbId: string | null;
  openCriticId: string | null;
  metacriticSlug: string | null;
}) {
  return {
    igdb: refs.igdbSlug ? `https://www.igdb.com/games/${refs.igdbSlug}` : null,
    hltb: refs.hltbId ? `https://howlongtobeat.com/game/${refs.hltbId}` : null,
    opencritic: refs.openCriticId
      ? `https://opencritic.com/game/${refs.openCriticId}/${refs.igdbSlug ?? 'game'}`
      : null,
    metacritic: refs.metacriticSlug
      ? `https://www.metacritic.com/game/${refs.metacriticSlug}/`
      : null,
  };
}

/**
 * Crea un gioco non risolto, con il solo titolo: `igdbId` resta null finché non
 * passa l'enrichment dello step 3.
 */
export function createGame(name: string) {
  return retryOnSlugConflict(async () => {
    const [slug] = await pickSlugs([{ name }]);
    const [row] = await db
      .insert(schema.games)
      .values({ name, slug: slug! })
      .returning(gameReturning);
    return row;
  });
}

const IGDB_URL = /^(?:https?:\/\/)?(?:www\.)?igdb\.com\/games\/([a-z0-9-]+)/i;

/**
 * Cosa ha scritto l'utente nel campo di ricerca: un URL di IGDB, un id, o un
 * titolo. Pura, per poterla provare senza IGDB.
 */
export function parseSearchTerm(
  term: string,
):
  | { kind: 'slug'; slug: string }
  | { kind: 'id'; igdbId: number }
  | { kind: 'name' } {
  const value = term.trim();

  const url = IGDB_URL.exec(value);
  if (url) return { kind: 'slug', slug: url[1]!.toLowerCase() };

  if (/^\d+$/.test(value)) {
    const igdbId = Number(value);
    if (Number.isSafeInteger(igdbId) && igdbId > 0)
      return { kind: 'id', igdbId };
  }

  return { kind: 'name' };
}

/**
 * Cerca su IGDB per nome, ma riconosce anche l'URL di una scheda o un id: è la
 * via diretta per quando la ricerca per nome non trova il gioco giusto.
 *
 * Ogni risultato porta le piattaforme su cui è uscito, coi nostri nomi: fra
 * _Final Fantasy IX_ del 2000 e i port del 2016 e del 2017 si sceglie da lì.
 */
export async function searchGames(term: string, platform?: string) {
  const piattaforme = await db
    .select({
      slug: schema.platforms.slug,
      igdbId: schema.platforms.igdbId,
      name: schema.platforms.name,
    })
    .from(schema.platforms);
  // Una piattaforma che IGDB non conosce non filtra niente: meglio tutti i
  // risultati che nessuno.
  const platformIgdbId =
    piattaforme.find((p) => p.slug === platform)?.igdbId ?? undefined;
  const hits = await searchIgdbHits(term, platformIgdbId);
  const nome = igdbPlatformNamer(piattaforme);
  return hits.map((hit) => ({
    ...hit,
    platforms: hit.platformIds.map(nome),
  }));
}

// Il filtro per piattaforma vale solo per la ricerca per nome: un id o un URL
// la scheda la dicono già.
async function searchIgdbHits(term: string, platformIgdbId?: number) {
  const parsed = parseSearchTerm(term);

  // Un URL non è un titolo: cercarlo anche per nome non troverebbe niente.
  if (parsed.kind === 'slug') {
    const hit = await findIgdbGameBySlug(parsed.slug);
    return hit ? [hit] : [];
  }

  if (parsed.kind === 'name') return searchIgdbGames(term, { platformIgdbId });

  // Un numero invece può essere un titolo — *1942*, *198X* — quindi la ricerca
  // per nome resta, e il gioco con quell'id le sta davanti.
  const [byId, byName] = await Promise.all([
    findIgdbGameById(parsed.igdbId),
    searchIgdbGames(term, { platformIgdbId }),
  ]);
  if (!byId) return byName;
  return [byId, ...byName.filter((hit) => hit.igdbId !== byId.igdbId)];
}

export function findGameByIgdbId(igdbId: number) {
  return db.query.games.findFirst({
    columns: gameColumns,
    where: eq(schema.games.igdbId, igdbId),
  });
}

/**
 * Passo 1 e 3 del flusso di risoluzione: se il gioco esiste già in `games` si
 * riusa quella riga — è condivisa fra tutti gli utenti, e l'enrichment si paga
 * una volta sola. Altrimenti si crea con id e titolo presi da IGDB.
 */
export async function resolveGameFromIgdb(igdbId: number) {
  const existing = await findGameByIgdbId(igdbId);
  if (existing) return existing;

  const hit = await findIgdbGameById(igdbId);
  if (!hit) return null;

  // `onConflictDoNothing` copre la corsa fra due utenti che importano lo stesso
  // gioco insieme: chi perde non fallisce, rilegge la riga dell'altro. Quella
  // sullo slug, fra due giochi diversi con lo stesso nome, la copre il retry.
  const [inserted] = await retryOnSlugConflict(async () => {
    const [slug] = await pickSlugs([hit]);
    return db
      .insert(schema.games)
      .values({ igdbId: hit.igdbId, name: hit.name, slug: slug! })
      .onConflictDoNothing({ target: schema.games.igdbId })
      .returning(gameReturning);
  });

  // Solo chi ha davvero creato la riga accoda: se la corsa è stata persa, il
  // job lo ha gia' messo in coda l'altro. E l'accodamento sta qui, non nella
  // procedura oRPC, perché vale per qualunque strada porti a un gioco nuovo —
  // compreso l'import Steam dello step 4.
  if (inserted) {
    await enqueueEnrichment('igdb', inserted.id);
    return inserted;
  }

  return (await findGameByIgdbId(igdbId)) ?? null;
}

// --- Risoluzione per id esterno (step 4): import di librerie ---

/**
 * appid → gameId per i giochi che Ludex conosce già.
 *
 * È il **primo** passo dell'import, prima di IGDB: `games` è condivisa fra tutti
 * gli utenti, quindi il secondo che importa la stessa libreria non paga né la
 * risoluzione né l'enrichment. Su una collezione popolare il risparmio è quasi
 * tutto il lavoro.
 */
export async function findGameIdsByExternalIds(
  source: Store,
  externalIds: string[],
) {
  const byExternalId = new Map<string, string>();
  if (externalIds.length === 0) return byExternalId;

  for (const page of chunk(externalIds, READ_CHUNK)) {
    const rows = await db
      .select({
        externalId: schema.externalIds.externalId,
        gameId: schema.externalIds.gameId,
      })
      .from(schema.externalIds)
      .where(
        and(
          eq(schema.externalIds.source, source),
          inArray(schema.externalIds.externalId, page),
        ),
      );

    for (const row of rows) byExternalId.set(row.externalId, row.gameId);
  }

  return byExternalId;
}

export type ExternalGameLink = {
  externalId: string;
  igdbId: number;
  name: string;
  // Serve solo allo slug, se il gioco nasce qui e il suo nome è già preso.
  releaseYear: number | null;
};

/**
 * Registra su `games` i giochi risolti da una sorgente esterna e li mappa in
 * `external_ids`.
 *
 * Due cose che l'import dà per scontate e che devono valere qui:
 *
 * - **riusa la riga esistente**: se un altro utente aveva già importato quel
 *   gioco, non se ne crea una seconda. È la regola che fa pagare l'enrichment
 *   una volta sola.
 * - **più appid possono puntare allo stesso gioco**: su una libreria vera capita
 *   (445 giochi IGDB distinti per 447 appid). Le righe `external_ids` sono due,
 *   la riga `games` una.
 *
 * Restituisce anche i giochi appena nati: sono gli unici per cui vale la pena
 * accodare l'enrichment.
 */
export async function linkExternalGames(
  source: Store,
  links: ExternalGameLink[],
  // Falso per chi risolve voci che **non hanno** un id come quello che
  // `external_ids` tiene per quella sorgente (una voce di wishlist PSN in cui non
  // si trova un `titleId`): i giochi si trovano o si creano lo stesso e la mappa
  // `externalId → gioco` torna, ma niente si scrive in una tabella condivisa fra
  // tutti gli utenti.
  { persistIds = true }: { persistIds?: boolean } = {},
) {
  const byExternalId = new Map<string, string>();
  const createdGameIds: string[] = [];
  if (links.length === 0) return { byExternalId, createdGameIds };

  // Dedotto per igdbId: senza, lo stesso gioco verrebbe proposto due volte nella
  // stessa INSERT.
  const perIgdbId = new Map<number, ExternalGameLink>();
  for (const link of links)
    if (!perIgdbId.has(link.igdbId)) perIgdbId.set(link.igdbId, link);

  const gameIdByIgdbId = new Map<number, string>();

  const readExisting = async (igdbIds: number[]) => {
    if (igdbIds.length === 0) return;
    const esistenti = await db
      .select({ id: schema.games.id, igdbId: schema.games.igdbId })
      .from(schema.games)
      .where(inArray(schema.games.igdbId, igdbIds));
    for (const row of esistenti) {
      if (row.igdbId !== null) gameIdByIgdbId.set(row.igdbId, row.id);
    }
  };

  for (const page of chunk([...perIgdbId.values()], WRITE_CHUNK)) {
    // Prima quelli che ci sono già: lo slug va scelto solo per chi nasce, o un
    // gioco già presente occuperebbe per niente il nome di un omonimo nuovo.
    // Il tutto si ripete se la corsa sullo slug va persa.
    const inserted = await retryOnSlugConflict(async () => {
      await readExisting(page.map((link) => link.igdbId));

      const nuovi = page.filter((link) => !gameIdByIgdbId.has(link.igdbId));
      if (nuovi.length === 0) return [];

      const slugs = await pickSlugs(nuovi);
      return db
        .insert(schema.games)
        .values(
          nuovi.map((link, i) => ({
            igdbId: link.igdbId,
            name: link.name,
            slug: slugs[i]!,
          })),
        )
        .onConflictDoNothing({ target: schema.games.igdbId })
        .returning({ id: schema.games.id, igdbId: schema.games.igdbId });
    });

    for (const row of inserted) {
      if (row.igdbId === null) continue;
      gameIdByIgdbId.set(row.igdbId, row.id);
      createdGameIds.push(row.id);
    }

    // Quelli che un altro import ha creato fra la lettura e la scrittura non
    // tornano dal RETURNING.
    await readExisting(
      page
        .map((link) => link.igdbId)
        .filter((igdbId) => !gameIdByIgdbId.has(igdbId)),
    );
  }

  const mappature = links
    .map((link) => ({ link, gameId: gameIdByIgdbId.get(link.igdbId) }))
    .filter(
      (row): row is { link: ExternalGameLink; gameId: string } =>
        row.gameId !== undefined,
    );

  for (const page of persistIds ? chunk(mappature, WRITE_CHUNK) : []) {
    const inserted = await db
      .insert(schema.externalIds)
      .values(
        page.map(({ link, gameId }) => ({
          gameId,
          source,
          externalId: link.externalId,
        })),
      )
      // Reimportare non deve rompersi sulle mappature già scritte.
      .onConflictDoNothing({
        target: [schema.externalIds.source, schema.externalIds.externalId],
      })
      .returning({
        gameId: schema.externalIds.gameId,
        source: schema.externalIds.source,
      });

    // Un appid Steam nuovo su un gioco che c'era già riapre i suoi `not_found`,
    // come quando lo porta IGDB. Non si accoda: la riapertura li rende dovuti,
    // e la spazzata li riprende da sé senza che l'import sappia delle fonti.
    await reopenSourcesForNewExternalIds(inserted);
  }

  for (const { link, gameId } of mappature)
    byExternalId.set(link.externalId, gameId);

  return { byExternalId, createdGameIds };
}
