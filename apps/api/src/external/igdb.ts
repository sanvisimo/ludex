import type {
  GameType,
  GameWebsiteType,
  RelatedKind,
  Store,
} from '@repo/contracts/vocabulary';

import { chunk } from '../lib/chunk';
import { countedFetch } from '../lib/api-calls';
import { reserveSlot } from '../lib/redis';

// Client IGDB. Sta fuori da `services/` perché è l'accesso a un servizio
// esterno, non logica di dominio: i servizi lo usano, non lo sono.
//
// L'autenticazione passa da Twitch: `client_credentials` restituisce un token
// applicativo che dura settimane. Va tenuto in memoria e rinnovato quando scade
// o quando IGDB risponde 401, mai richiesto a ogni ricerca.

const TOKEN_URL = 'https://id.twitch.tv/oauth2/token';
const API_URL = 'https://api.igdb.com/v4';

// IGDB consente 4 richieste al secondo **per chiave**, e la chiave la usano
// più processi: il server (ricerca, `fromIgdb`, admin), il worker (enrichment,
// import) e gli arnesi lanciati a mano. Per questo il turno sta in Redis
// (`reserveSlot`), condiviso fra tutti; dentro un processo le richieste restano
// comunque in fila, una aperta alla volta. Con Redis giù ciascuno distanzia da
// sé, come prima del turno condiviso: insieme possono sforare, ma l'enrichment
// non si ferma. Vedi plans/igdb-limite.md.
//
// 275 e non 250: il turno lo prenota Redis, ma la partenza la fa un timer del
// processo, che a volte scatta qualche ms in ritardo. Con due processi un
// ritardo dell'uno avvicina la partenza dell'altro (misurato: 239 ms), e con
// 250 tondi capitava la quinta richiesta nello stesso secondo.
const MIN_INTERVAL_MS = 275;
const SLOT_KEY = 'igdb:next';

// Dopo un 429 si spostano avanti **tutti** i turni, non solo quello respinto,
// e la richiesta si riprova: il limite è al secondo, quindi un secondo basta.
// Oltre i tentativi diventa un errore, e il job lo ritira BullMQ.
const RATE_LIMIT_PAUSE_MS = 1000;
const RATE_LIMIT_RETRIES = 2;

let cachedToken: { value: string; expiresAt: number } | null = null;
let lastRequestAt = 0;
let pausedUntil = 0;
let queue: Promise<unknown> = Promise.resolve();

function credentials() {
  const clientId = process.env.IGDB_CLIENT_ID;
  const clientSecret = process.env.IGDB_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error(
      'IGDB_CLIENT_ID e IGDB_CLIENT_SECRET non impostate nel .env',
    );
  }
  return { clientId, clientSecret };
}

async function fetchToken() {
  const { clientId, clientSecret } = credentials();
  const params = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'client_credentials',
  });

  const response = await fetch(`${TOKEN_URL}?${params}`, { method: 'POST' });
  if (!response.ok) {
    throw new Error(`IGDB: token rifiutato (${response.status})`);
  }

  const body = (await response.json()) as {
    access_token: string;
    expires_in: number;
  };
  // Un minuto di margine, così non si parte con un token che scade a metà richiesta.
  cachedToken = {
    value: body.access_token,
    expiresAt: Date.now() + (body.expires_in - 60) * 1000,
  };
  return cachedToken.value;
}

function getToken() {
  if (cachedToken && cachedToken.expiresAt > Date.now()) {
    return Promise.resolve(cachedToken.value);
  }
  return fetchToken();
}

/** Serializza le chiamate e aspetta il turno, per non sforare il rate limit. */
function schedule<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const shared = await reserveSlot(SLOT_KEY, MIN_INTERVAL_MS);
    const now = Date.now();
    const wait =
      shared ??
      Math.max(MIN_INTERVAL_MS - (now - lastRequestAt), pausedUntil - now);
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastRequestAt = Date.now();
    return task();
  });
  // La coda non deve fermarsi se una richiesta fallisce.
  queue = run.catch(() => undefined);
  return run;
}

/** Sposta avanti i turni di tutti dopo un 429, e quelli di questo processo. */
async function pauseAfterRateLimit() {
  pausedUntil = Date.now() + RATE_LIMIT_PAUSE_MS;
  await reserveSlot(SLOT_KEY, 0, RATE_LIMIT_PAUSE_MS);
}

function send(endpoint: string, body: string, token: string) {
  const { clientId } = credentials();
  return countedFetch('igdb', `${API_URL}/${endpoint}`, {
    method: 'POST',
    headers: {
      'Client-ID': clientId,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'text/plain',
    },
    body,
  });
}

async function query<T>(endpoint: string, body: string): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const response = await schedule(async () => {
      let sent = await send(endpoint, body, await getToken());
      // Token scaduto o revocato prima della sua scadenza dichiarata: si butta
      // la cache e si riprova una volta sola.
      if (sent.status === 401) {
        cachedToken = null;
        sent = await send(endpoint, body, await getToken());
      }
      // La pausa si scrive **dentro** il turno: fuori, la richiesta che segue
      // in questo processo avrebbe già prenotato il suo, prima della pausa.
      if (sent.status === 429) {
        await sent.body?.cancel();
        await pauseAfterRateLimit();
      }
      return sent;
    });

    if (response.status === 429) {
      if (attempt < RATE_LIMIT_RETRIES) continue;
      throw new Error(`IGDB ${endpoint}: 429, troppe richieste`);
    }

    if (!response.ok) {
      throw new Error(
        `IGDB ${endpoint}: ${response.status} ${await response.text()}`,
      );
    }

    return (await response.json()) as T;
  }
}

type IgdbGame = {
  id: number;
  name: string;
  first_release_date?: number;
  game_type?: number;
  total_rating_count?: number;
  platforms?: number[];
  // `cover.image_id` è ciò che SEARCH_FIELDS chiede: la URL si compone da lì.
  cover?: { image_id: string };
  involved_companies?: {
    developer: boolean;
    company?: { name: string };
  }[];
};

// Da GET /v4/game_types, tradotti nei nostri valori. **È l'unico punto** in cui
// i numeri di IGDB diventano qualcosa che il resto del progetto capisce: prima
// qui c'erano etichette italiane, cioè testo d'interfaccia dentro un client
// HTTP, e il matcher dell'import confrontava un nome tradotto per riconoscere
// un DLC. I nomi da mostrare stanno nelle traduzioni del web.
//
// Un tipo che IGDB aggiungesse dopo di noi non è qui e rende null: «non lo so»,
// che è esattamente ciò che sappiamo.
const GAME_TYPES: Record<number, GameType> = {
  0: 'main_game',
  1: 'dlc',
  2: 'expansion',
  3: 'bundle',
  4: 'standalone_expansion',
  5: 'mod',
  6: 'episode',
  7: 'season',
  8: 'remake',
  9: 'remaster',
  10: 'expanded_game',
  11: 'port',
  12: 'fork',
  13: 'pack',
  14: 'update',
};

/** Il tipo di una scheda IGDB, o null se il numero non lo conosciamo. */
export function gameTypeFromIgdb(value: number | undefined): GameType | null {
  return value === undefined ? null : (GAME_TYPES[value] ?? null);
}

// Tipi esclusi dalla ricerca: non sono cose che si possiedono in una libreria.
// Come fa Playnite, che cercando "Hollow Knight" non mostra mod.
//
// Si escludono solo questi: remake, remaster, port ed espansioni restano, perché
// sono esattamente ciò che va distinto (i tre "Resident Evil 4" diversi).
// Il filtro sta nella query e non qui, così il limite di 20 risultati non viene
// consumato da roba che poi si butta.
//
// Nota: IGDB rifiuta `sort` insieme a `search` (406, ordina per rilevanza), ma
// `where` insieme a `search` lo accetta.
const EXCLUDED_TYPES = [
  5, // mod
  12, // fork
  14, // aggiornamento
];

const SEARCH_FIELDS =
  'fields name, first_release_date, game_type, total_rating_count, platforms, cover.image_id,' +
  ' involved_companies.developer, involved_companies.company.name;';

/**
 * Il valore finisce dentro una stringa apicalypse fra virgolette: vanno
 * neutralizzati backslash e virgolette, o l'utente potrebbe chiudere la stringa
 * e appendere clausole alla query.
 */
function escapeSearchTerm(value: string) {
  return (
    value
      // I caratteri di controllo qui sono voluti: sono proprio ciò che va ripulito.
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
  );
}

export type IgdbSearchHit = {
  igdbId: number;
  name: string;
  releaseYear: number | null;
  developer: string | null;
  /**
   * Che cos'è la scheda. **Valorizzato sempre**, `main_game` compreso: chi
   * mostra la lista sceglie se dirlo, e il matcher dell'import ha bisogno di
   * distinguere «è un gioco» da «non lo so».
   */
  gameType: GameType | null;
  cover: string | null;
  /**
   * Quante recensioni aggregate ha la scheda. Non è un voto: è **quanto quella
   * scheda è vissuta**, e serve a distinguere un gioco da un doppione vuoto.
   *
   * IGDB è pieno di schede omonime senza niente dentro: cercando «Inside» ne
   * escono tre con lo stesso titolo esatto, e solo una ha 1666 recensioni. Fra
   * titoli identici è l'unico segnale che resta quando il negozio non dà
   * nemmeno l'anno — ed è il caso di Epic.
   */
  totalRatingCount: number | null;
  /**
   * Le piattaforme su cui la scheda è uscita, come id IGDB: si traducono nei
   * nostri slug con `platforms.igdb_id`, e il client HTTP il database non lo
   * conosce. Servono al matcher dell'import quando il nome non basta: le due
   * schede «Toki» sono l'arcade del 1989 e il remake del 2018, e su Switch è
   * uscito solo il secondo.
   */
  platformIds: number[];
};

function toHit(game: IgdbGame): IgdbSearchHit {
  const developer = game.involved_companies?.find((entry) => entry.developer)
    ?.company?.name;

  return {
    igdbId: game.id,
    name: game.name,
    releaseYear: game.first_release_date
      ? new Date(game.first_release_date * 1000).getUTCFullYear()
      : null,
    developer: developer ?? null,
    cover: game.cover?.image_id ?? null,
    gameType: gameTypeFromIgdb(game.game_type),
    totalRatingCount: game.total_rating_count ?? null,
    platformIds: game.platforms ?? [],
  };
}

/**
 * `platformIgdbId` restringe la ricerca a ciò che è uscito su quella
 * piattaforma. Sta nel `where` come i tipi esclusi, per la stessa ragione: i 20
 * risultati sono già tutti di lì, invece di filtrarne 20 qualunque.
 */
export async function searchIgdbGames(
  term: string,
  {
    platformIgdbId,
    limit = 20,
  }: { platformIgdbId?: number; limit?: number } = {},
): Promise<IgdbSearchHit[]> {
  const where = [`game_type != (${EXCLUDED_TYPES.join(',')})`];
  if (platformIgdbId !== undefined)
    where.push(`platforms = (${Math.trunc(platformIgdbId)})`);

  const games = await query<IgdbGame[]>(
    'games',
    `search "${escapeSearchTerm(term)}"; ${SEARCH_FIELDS} ` +
      `where ${where.join(' & ')}; limit ${limit};`,
  );
  return games.map(toHit);
}

export async function findIgdbGameById(
  igdbId: number,
): Promise<IgdbSearchHit | null> {
  const games = await query<IgdbGame[]>(
    'games',
    `where id = ${Math.trunc(igdbId)}; ${SEARCH_FIELDS} limit 1;`,
  );
  const game = games[0];
  return game ? toHit(game) : null;
}

/**
 * Lo slug è ciò che sta nell'URL della scheda (`igdb.com/games/hollow-knight`):
 * l'id numerico nella pagina c'è, ma l'URL è quello che si ha sotto mano.
 */
export async function findIgdbGameBySlug(
  slug: string,
): Promise<IgdbSearchHit | null> {
  // Lo slug finisce fra virgolette nella query: si accetta solo la sua forma,
  // invece di fidarsi dell'escape.
  if (!/^[a-z0-9-]+$/.test(slug)) return null;

  const games = await query<IgdbGame[]>(
    'games',
    `where slug = "${slug}"; ${SEARCH_FIELDS} limit 1;`,
  );
  const game = games[0];
  return game ? toHit(game) : null;
}

// --- Enrichment (step 3): metadati completi, non la ricerca ---

const SERIES_GAME_FIELDS = [
  'name',
  'game_type',
  'version_parent',
  'first_release_date',
  'cover.image_id',
];

const DETAIL_FIELDS = [
  'fields name, slug, summary, first_release_date, aggregated_rating, aggregated_rating_count,',
  // Che cos'è la scheda, e da quale gioco discende, con nome e copertina: quel
  // gioco può non essere in `games`, e la pagina lo mostra lo stesso. Campi su
  // una chiamata che si fa comunque.
  'game_type, parent_game.name, parent_game.cover.image_id,',
  // Su cosa è uscito (9b PSN): la prova che una copia PS5 non può essere
  // l'Harry Potter del 2001. Un campo su una chiamata che si fa comunque.
  'platforms,',
  'cover.image_id, cover.width, cover.height,',
  'genres.id, genres.name, themes.id, themes.name, keywords.slug,',
  'game_modes.id, game_modes.name, player_perspectives.id, player_perspectives.name,',
  // Le serie. `franchises` è il marchio (LEGO, DC Comics) e copre metà dei
  // giochi: la misura è in plans/serie.md.
  'collections.id, collections.name,',
  // I giochi di ogni serie, per la pagina del gioco: IGDB li dà tutti dentro la
  // stessa risposta, anche quando sono cento.
  ...SERIES_GAME_FIELDS.map((field) => `collections.games.${field},`),
  // Gli id che il gioco ha sugli altri negozi. Non costano una richiesta in
  // più: sono due campi su una chiamata che si fa comunque.
  'external_games.uid, external_games.external_game_source,',
  // Per la pagina del gioco (12d): media, autori, e i giochi legati con nome e
  // copertina — questi ultimi possono non essere in `games`, e senza nome non
  // si potrebbero mostrare.
  'artworks.image_id, screenshots.image_id, videos.video_id, videos.name,',
  'involved_companies.developer, involved_companies.publisher, involved_companies.company.name,',
  // I link della pagina del gioco: il tipo per nome, perché `category`, l'enum
  // di prima, IGDB lo dà per deprecato.
  'websites.url, websites.type.type,',
  'remakes.name, remakes.cover.image_id, remasters.name, remasters.cover.image_id,',
  'expanded_games.name, expanded_games.cover.image_id,',
  'similar_games.name, similar_games.cover.image_id;',
].join(' ');

// Quanti giochi per richiesta nel dettaglio in blocco. IGDB ne accetta 500, ma
// qui ogni gioco si porta dietro screenshot, simili e id dei negozi espansi, e
// una risposta da 500 schede è inutilmente grossa: con 100 una libreria di
// duemila giochi sono comunque venti richieste.
const DETAIL_PAGE = 100;

type IgdbNamed = { id: number; name: string };

type IgdbCollection = IgdbNamed & {
  games?: {
    id: number;
    name?: string;
    game_type?: number;
    version_parent?: number;
    first_release_date?: number;
    cover?: { image_id?: string };
  }[];
};

type IgdbRelatedGame = {
  id: number;
  name?: string;
  cover?: { image_id?: string };
};

type IgdbGameDetail = {
  id: number;
  name: string;
  slug?: string;
  summary?: string;
  first_release_date?: number;
  game_type?: number;
  parent_game?: IgdbRelatedGame;
  platforms?: number[];
  aggregated_rating?: number;
  aggregated_rating_count?: number;
  cover?: { image_id?: string; width?: number; height?: number };
  genres?: IgdbNamed[];
  keywords?: { slug?: string }[];
  themes?: IgdbNamed[];
  game_modes?: IgdbNamed[];
  player_perspectives?: IgdbNamed[];
  collections?: IgdbCollection[];
  external_games?: { uid?: string; external_game_source?: number }[];
  artworks?: { image_id?: string }[];
  screenshots?: { image_id?: string }[];
  videos?: { video_id?: string; name?: string }[];
  websites?: { url?: string; type?: { type?: string } }[];
  involved_companies?: {
    developer?: boolean;
    publisher?: boolean;
    company?: { name?: string };
  }[];
  remakes?: IgdbRelatedGame[];
  remasters?: IgdbRelatedGame[];
  expanded_games?: IgdbRelatedGame[];
  similar_games?: IgdbRelatedGame[];
};

export type IgdbRelated = {
  kind: RelatedKind;
  igdbId: number;
  name: string;
  coverImageId: string | null;
};

export type IgdbSeries = {
  igdbId: number;
  games: {
    igdbId: number;
    name: string;
    coverImageId: string | null;
    firstReleaseDate: Date | null;
  }[];
};

export type IgdbAttribute = {
  kind: 'genre' | 'theme' | 'game_mode' | 'player_perspective' | 'series';
  igdbId: number;
  name: string;
};

export type IgdbGameMetadata = {
  igdbId: number;
  name: string;
  /** Lo slug IGDB: l'aggancio a Wikidata, e da lì a OpenCritic. */
  slug: string | null;
  summary: string | null;
  firstReleaseDate: Date | null;
  coverImageId: string | null;
  coverWidth: number | null;
  coverHeight: number | null;
  /** Che cos'è la scheda: un gioco, un DLC, un bundle… Null se non lo sappiamo. */
  gameType: GameType | null;
  /** Per DLC ed espansioni, l'id IGDB del gioco a cui sono attaccati. */
  parentIgdbId: number | null;
  /** Le piattaforme su cui è uscito, come id IGDB. Vuota se IGDB non ne ha. */
  platformIgdbIds: number[];
  aggregatedRating: number | null;
  aggregatedRatingCount: number | null;
  attributes: IgdbAttribute[];
  series: IgdbSeries[];
  /** Gli slug delle keyword: servono solo alle etichette di genere. */
  keywords: string[];
  /**
   * Gli id che questo gioco ha sui negozi che sappiamo tradurre.
   *
   * Serve soprattutto per **l'appid Steam**, che è la prova d'identità su cui
   * poggiano HLTB (l'appid dichiarato dalla pagina) e Metacritic (lo slug
   * dichiarato dalla scheda del negozio). Fino al 9a l'appid ce l'avevano solo i
   * giochi arrivati da un import Steam; con Epic, GOG e Amazon ne è rimasto
   * senza il 68% del catalogo, e con lui senza quelle due strade.
   *
   * È identità, non possesso: dire «questo gioco su Steam si chiama 638990» non
   * dice che l'utente ce l'abbia. Il possesso sta in `ownerships`.
   */
  storeIds: { store: Store; externalId: string }[];
  /** Gli `image_id` degli artwork: il primo fa da sfondo alla hero. */
  artworkImageIds: string[];
  screenshotImageIds: string[];
  /** Video YouTube: l'id del video e il nome che IGDB gli dà. */
  videos: { videoId: string; name: string | null }[];
  developers: string[];
  publishers: string[];
  /** I link che la pagina mostra, uno per tipo: vedi `gameWebsiteTypeValues`. */
  websites: { type: GameWebsiteType; url: string }[];
  /** Padre, remake, remaster, edizioni estese e simili, nell'ordine di IGDB. */
  related: IgdbRelated[];
};

function imageIds(entries: { image_id?: string }[] | undefined): string[] {
  return (entries ?? []).flatMap((entry) =>
    entry.image_id ? [entry.image_id] : [],
  );
}

/** I nomi delle aziende col ruolo chiesto, senza doppioni e nell'ordine di IGDB. */
function companies(
  entries: IgdbGameDetail['involved_companies'],
  role: 'developer' | 'publisher',
): string[] {
  const names = (entries ?? []).flatMap((entry) =>
    entry[role] && entry.company?.name ? [entry.company.name] : [],
  );
  return [...new Set(names)];
}

/**
 * Il nome IGDB del tipo di link (`website_types.type`) → il nostro. Sono i nomi
 * misurati il 16/10/2026 sul catalogo (`igdb:websites`); un tipo che non sta
 * qui non si mostra, ed è la scelta: social, Twitch, Discord, Reddit e le wiki
 * della community restano fuori.
 */
const WEBSITE_TYPES: Record<string, GameWebsiteType> = {
  'Official Website': 'official',
  Wikipedia: 'wikipedia',
  Steam: 'steam',
  GOG: 'gog',
  Epic: 'epic',
  Playstation: 'psn',
  Xbox: 'xbox',
  Nintendo: 'nintendo',
  Itch: 'itch',
  'App Store (iPhone)': 'app_store',
  'App Store (iPad)': 'app_store',
  'Google Play': 'google_play',
};

/**
 * Un link per tipo, il primo che IGDB elenca: iPhone e iPad sono un App Store.
 * Solo `http(s)`: i link di IGDB li scrive la sua comunità, e finiscono in un
 * `href`.
 */
function websites(
  entries: IgdbGameDetail['websites'],
): { type: GameWebsiteType; url: string }[] {
  const out: { type: GameWebsiteType; url: string }[] = [];
  for (const entry of entries ?? []) {
    const type = entry.type?.type ? WEBSITE_TYPES[entry.type.type] : undefined;
    if (!type || !entry.url || !/^https?:\/\//i.test(entry.url)) continue;
    if (out.some((site) => site.type === type)) continue;
    out.push({ type, url: entry.url });
  }
  return out;
}

function related(
  kind: RelatedKind,
  entries: IgdbRelatedGame[] | undefined,
): IgdbRelated[] {
  // Senza nome non c'è niente da mostrare: la riga non si scrive.
  return (entries ?? []).flatMap((entry) =>
    entry.name
      ? [
          {
            kind,
            igdbId: entry.id,
            name: entry.name,
            coverImageId: entry.cover?.image_id ?? null,
          },
        ]
      : [],
  );
}

function collect(
  kind: IgdbAttribute['kind'],
  entries: IgdbNamed[] | undefined,
): IgdbAttribute[] {
  return (entries ?? []).map((entry) => ({
    kind,
    igdbId: entry.id,
    name: entry.name,
  }));
}

// Nella serie contano i giochi, non i loro pezzi: fuori DLC, espansioni,
// raccolte ed edizioni speciali (`version_parent`), che di Assassin's Creed
// sono 57 voci su 108.
const SERIES_GAME_TYPES = new Set<GameType>([
  'main_game',
  'remake',
  'remaster',
  'expanded_game',
  'port',
]);

function toSeries(collection: IgdbCollection): IgdbSeries {
  return {
    igdbId: collection.id,
    games: (collection.games ?? []).flatMap((game) => {
      const type = gameTypeFromIgdb(game.game_type);
      if (!game.name || game.version_parent) return [];
      if (type && !SERIES_GAME_TYPES.has(type)) return [];
      return [
        {
          igdbId: game.id,
          name: game.name,
          coverImageId: game.cover?.image_id ?? null,
          firstReleaseDate: game.first_release_date
            ? new Date(game.first_release_date * 1000)
            : null,
        },
      ];
    }),
  };
}

/** Le serie coi loro giochi, per id: serve all'arnese `igdb:series`. */
export async function fetchIgdbSeries(
  seriesIds: number[],
): Promise<IgdbSeries[]> {
  const out: IgdbSeries[] = [];

  for (const page of chunk(seriesIds, DETAIL_PAGE)) {
    const rows = await query<IgdbCollection[]>(
      'collections',
      `fields name, ${SERIES_GAME_FIELDS.map((f) => `games.${f}`).join(', ')};` +
        ` where id = (${page.map((id) => Math.trunc(id)).join(',')});` +
        ` limit ${DETAIL_PAGE};`,
    );
    out.push(...rows.map(toSeries));
  }

  return out;
}

/**
 * Metadati completi per l'enrichment. Separato da `findIgdbGameById`, che serve
 * alla risoluzione sincrona dello step 2 e chiede molti meno campi: sono due usi
 * distinti di IGDB e vanno tenuti distinti.
 */
export async function fetchIgdbGameMetadata(
  igdbId: number,
): Promise<IgdbGameMetadata | null> {
  const games = await query<IgdbGameDetail[]>(
    'games',
    `where id = ${Math.trunc(igdbId)}; ${DETAIL_FIELDS} limit 1;`,
  );

  const game = games[0];
  return game ? toMetadata(game) : null;
}

/**
 * Lo stesso dettaglio di `fetchIgdbGameMetadata`, per tanti giochi in blocco.
 *
 * Serve all'arnese che riempie i campi nuovi sui giochi arricchiti prima che
 * esistessero: una richiesta ogni cento giochi invece di una per gioco.
 * L'enrichment di tutti i giorni resta un job per gioco e non passa di qui.
 */
export async function fetchIgdbGamesMetadata(
  igdbIds: number[],
): Promise<Map<number, IgdbGameMetadata>> {
  const out = new Map<number, IgdbGameMetadata>();

  for (const page of chunk(igdbIds, DETAIL_PAGE)) {
    const games = await query<IgdbGameDetail[]>(
      'games',
      `where id = (${page.map((id) => Math.trunc(id)).join(',')});` +
        ` ${DETAIL_FIELDS} limit ${DETAIL_PAGE};`,
    );
    for (const game of games) out.set(game.id, toMetadata(game));
  }

  return out;
}

function toMetadata(game: IgdbGameDetail): IgdbGameMetadata {
  return {
    igdbId: game.id,
    name: game.name,
    slug: game.slug ?? null,
    summary: game.summary ?? null,
    firstReleaseDate: game.first_release_date
      ? new Date(game.first_release_date * 1000)
      : null,
    coverImageId: game.cover?.image_id ?? null,
    coverWidth: game.cover?.width ?? null,
    coverHeight: game.cover?.height ?? null,
    gameType: gameTypeFromIgdb(game.game_type),
    parentIgdbId: game.parent_game?.id ?? null,
    platformIgdbIds: game.platforms ?? [],
    aggregatedRating: game.aggregated_rating ?? null,
    aggregatedRatingCount: game.aggregated_rating_count ?? null,
    // Solo i negozi che sappiamo tradurre: IGDB rende anche GiantBomb, Twitch e
    // YouTube, che non sono posti da cui si compra.
    storeIds: (game.external_games ?? []).flatMap(
      (row): { store: Store; externalId: string }[] => {
        if (row.external_game_source === undefined || !row.uid) return [];
        const store = STORE_BY_IGDB_SOURCE.get(row.external_game_source);
        return store ? [{ store, externalId: row.uid }] : [];
      },
    ),
    attributes: [
      ...collect('genre', game.genres),
      ...collect('theme', game.themes),
      ...collect('game_mode', game.game_modes),
      ...collect('player_perspective', game.player_perspectives),
      ...collect('series', game.collections),
    ],
    series: (game.collections ?? []).map(toSeries),
    keywords: keywordSlugs(game.keywords),
    artworkImageIds: imageIds(game.artworks),
    screenshotImageIds: imageIds(game.screenshots),
    videos: (game.videos ?? []).flatMap((video) =>
      video.video_id
        ? [{ videoId: video.video_id, name: video.name ?? null }]
        : [],
    ),
    developers: companies(game.involved_companies, 'developer'),
    publishers: companies(game.involved_companies, 'publisher'),
    websites: websites(game.websites),
    related: [
      ...related('parent', game.parent_game ? [game.parent_game] : []),
      ...related('remake', game.remakes),
      ...related('remaster', game.remasters),
      ...related('expanded', game.expanded_games),
      ...related('similar', game.similar_games),
    ],
  };
}

// --- Piattaforme: arnese di riconciliazione, non codice di runtime ---
//
// La nostra tabella `platforms` è seedata da Playnite e la colonna `igdb_id`
// arriva dallo stesso file, presa sulla fiducia: mai verificata contro IGDB, con
// almeno un id duplicato fra due righe. Questo serve allo script di audit che
// mette le due liste a confronto. Non lo chiama nessun servizio.

export type IgdbPlatform = {
  igdbId: number;
  name: string;
  slug: string;
  alternativeName: string | null;
  abbreviation: string | null;
  generation: number | null;
};

type IgdbPlatformRow = {
  id: number;
  name: string;
  slug: string;
  alternative_name?: string;
  abbreviation?: string;
  generation?: number;
};

const PLATFORM_FIELDS =
  'fields name, slug, alternative_name, abbreviation, generation;';

// 500 è il massimo che IGDB accetta. Le piattaforme sono un paio di centinaio,
// quindi in pratica basta un giro: si scorre comunque, per non dipendere da un
// conteggio che può crescere.
const PLATFORM_PAGE = 500;

export async function fetchIgdbPlatforms(): Promise<IgdbPlatform[]> {
  const collected: IgdbPlatform[] = [];

  for (let offset = 0; ; offset += PLATFORM_PAGE) {
    const page = await query<IgdbPlatformRow[]>(
      'platforms',
      `${PLATFORM_FIELDS} sort id asc; limit ${PLATFORM_PAGE}; offset ${offset};`,
    );

    collected.push(
      ...page.map((row) => ({
        igdbId: row.id,
        name: row.name,
        slug: row.slug,
        alternativeName: row.alternative_name ?? null,
        abbreviation: row.abbreviation ?? null,
        generation: row.generation ?? null,
      })),
    );

    if (page.length < PLATFORM_PAGE) return collected;
  }
}

// --- Risoluzione per id esterno (step 4, generalizzata al 9a) ---

/**
 * Gli id delle sorgenti su IGDB, da GET /v4/external_game_sources.
 *
 * Il filtro sulla sorgente non è prudenziale, è obbligatorio: gli `uid` sono
 * unici solo dentro la propria sorgente, e "220" è Half-Life 2 su Steam ma anche
 * altre due cose su GiantBomb e Twitch.
 *
 * **Non tutti i negozi ci sono**, ed è la cosa che decide quanto costa un
 * import. Righe censite su IGDB al momento dello step 9:
 *
 *     Steam    174.084      GOG        9.340
 *     Microsoft 15.547      Amazon ADG   678
 *     PS Store  15.322      Epic      10.145
 *
 * Per EA, Ubisoft, Battle.net e Nintendo **non esiste alcuna sorgente**, e
 * Amazon ne ha una vuota in pratica: quei negozi si risolvono solo per nome.
 *
 * **Epic è assente di proposito, ed è il caso che inganna**: la sorgente 26
 * esiste e ha diecimila righe, ma i suoi uid sono gli offer id del negozio,
 * mentre le API del launcher danno `catalogItemId`, `namespace` e `productId`.
 * Su una libreria vera di 705 giochi nessuno dei tre trova niente — zero su
 * 705, misurato. Rimetterla qui costerebbe una richiesta per non trovare mai
 * nulla.
 *
 * **PSN è uscito di qui col 9b, ed è la stessa trappola di Epic vista due
 * volte.** La sorgente 36 esiste e ha quindicimila righe, ma i suoi uid sono i
 * `conceptId` numerici dello store — *Dying Light 2* è `232374` — mentre la
 * libreria dell'utente porta `titleId` come `CUSA12555_00`. Il campo
 * `conceptId` c'è nella risposta di Sony e arriva **nullo su ogni riga**: 336
 * su 336, misurato. Tenerla qui costava una richiesta per non trovare mai
 * niente.
 *
 * Il concept però **c'è sull'elenco dei giocati**, e lì la sorgente 36 trova la
 * scheda giusta 46 volte su 47. Resta fuori da questa mappa lo stesso, perché
 * questa mappa vuol dire «l'id esterno del negozio *è* l'uid IGDB», e per PSN
 * l'id esterno resta il `titleId`. Il concept viaggia a parte, sulla voce di
 * libreria dei soli dischi, e si cerca con `findIgdbGamesBySource`.
 *
 * Un negozio assente da questa mappa è quindi legittimo, non un buco da tappare:
 * dice «questa libreria si risolve per nome».
 */
const IGDB_SOURCES: Partial<Record<Store, number>> = {
  steam: 1,
  gog: 5,
  xbox: 11,
};

/** La sorgente IGDB dei `conceptId` del PlayStation Store. Vedi sopra. */
export const IGDB_PS_STORE_SOURCE = 36;

/** L'id della sorgente IGDB per un negozio, o null se IGDB non la mappa. */
export function igdbSourceFor(store: Store): number | null {
  return IGDB_SOURCES[store] ?? null;
}

/** La direzione opposta: da una sorgente IGDB al nostro negozio, se lo è. */
const STORE_BY_IGDB_SOURCE = new Map<number, Store>(
  Object.entries(IGDB_SOURCES).map(([store, source]) => [
    source as number,
    store as Store,
  ]),
);

// IGDB accetta al massimo 500 risultati per richiesta. Su una libreria vera di
// 452 giochi bastano quattro richieste: la risoluzione non è il collo di
// bottiglia dell'import, e non va confusa con l'enrichment, che resta un job per
// gioco.
const EXTERNAL_PAGE = 500;

export type IgdbExternalMatch = {
  igdbId: number;
  name: string;
  releaseYear: number | null;
  /**
   * Il tipo della scheda, perché l'import possa dubitare di una raccolta: IGDB
   * collega a _Alone in the Dark: The Trilogy 1+2+3_ anche gli id GOG di AitD 1
   * e 2, che GOG mostra in libreria come giochi a sé. Opzionale: chi costruisce
   * una corrispondenza a mano non è obbligato a saperlo.
   */
  gameType?: GameType | null;
};

type IgdbExternalGame = {
  uid: string;
  // Espanso: una richiesta sola dà l'id **e** il nome vero del gioco, invece di
  // quello che gli dà il negozio. L'anno viaggia con lui perché serve allo
  // slug dei giochi omonimi (12f), e chiederlo qui non costa una richiesta.
  // Il tipo, per la stessa ragione: vedi `IgdbExternalMatch.gameType`.
  game?: {
    id: number;
    name: string;
    first_release_date?: number;
    game_type?: number;
  };
};

/**
 * Mappa id del negozio → gioco IGDB, in blocco.
 *
 * Gli id che IGDB non conosce semplicemente non compaiono nella mappa: sta al
 * chiamante decidere cosa farne. Quanti siano dipende moltissimo dal negozio, e
 * sono numeri misurati su librerie vere: su Steam l'1%, su GOG il 5,5% (24 voci
 * su 435, per lo più artbook e prologhi), su Amazon **il 100%**.
 *
 * Con un negozio che IGDB non mappa affatto rende una mappa vuota senza uscire
 * in rete: chiamarla è sempre lecito, e il chiamante ha già la strada del match
 * per nome per tutto ciò che non trova.
 */
export async function findIgdbGamesByExternalIds(
  store: Store,
  externalIds: string[],
): Promise<Map<string, IgdbExternalMatch>> {
  const source = igdbSourceFor(store);
  if (source === null) return new Map();
  return findIgdbGamesBySource(source, externalIds);
}

/**
 * Il tipo di una manciata di schede, in blocco.
 *
 * Esiste per riempire i giochi che c'erano **prima** di questa colonna, senza
 * spendere una richiesta per gioco: 500 id per volta, che su un catalogo vero
 * sono una manciata di richieste invece di qualche migliaio. L'enrichment vero
 * e proprio resta un job per gioco e non passa di qui — questa chiede due campi
 * e nient'altro.
 */
export async function fetchIgdbGameTypes(
  igdbIds: number[],
): Promise<
  Map<number, { gameType: GameType | null; parentIgdbId: number | null }>
> {
  const out = new Map<
    number,
    { gameType: GameType | null; parentIgdbId: number | null }
  >();
  if (igdbIds.length === 0) return out;

  for (const page of chunk(igdbIds, EXTERNAL_PAGE)) {
    const rows = await query<
      { id: number; game_type?: number; parent_game?: number }[]
    >(
      'games',
      `fields id, game_type, parent_game;` +
        ` where id = (${page.map((id) => Math.trunc(id)).join(',')});` +
        ` limit ${EXTERNAL_PAGE};`,
    );

    for (const row of rows) {
      out.set(row.id, {
        gameType: gameTypeFromIgdb(row.game_type),
        parentIgdbId: row.parent_game ?? null,
      });
    }
  }

  return out;
}

function keywordSlugs(keywords: { slug?: string }[] | undefined): string[] {
  return (keywords ?? []).flatMap((k) => (k.slug ? [k.slug] : []));
}

export type IgdbGenreSources = {
  keywords: string[];
  genres: number[];
  themes: number[];
  perspectives: number[];
  modes: number[];
};

/**
 * Ciò da cui nascono le etichette di genere, per tanti giochi, 500 per
 * richiesta: gli slug delle keyword e gli id di generi, temi, prospettive e
 * modalità. Gemella di `fetchIgdbGameTypes`, per riempire i giochi arricchiti
 * prima delle etichette senza una richiesta per gioco.
 */
export async function fetchIgdbGenreSources(
  igdbIds: number[],
): Promise<Map<number, IgdbGenreSources>> {
  const out = new Map<number, IgdbGenreSources>();
  if (igdbIds.length === 0) return out;

  for (const page of chunk(igdbIds, EXTERNAL_PAGE)) {
    const rows = await query<
      {
        id: number;
        keywords?: { slug?: string }[];
        genres?: number[];
        themes?: number[];
        player_perspectives?: number[];
        game_modes?: number[];
      }[]
    >(
      'games',
      `fields id, keywords.slug, genres, themes, player_perspectives, game_modes;` +
        ` where id = (${page.map((id) => Math.trunc(id)).join(',')});` +
        ` limit ${EXTERNAL_PAGE};`,
    );

    for (const row of rows) {
      out.set(row.id, {
        keywords: keywordSlugs(row.keywords),
        genres: row.genres ?? [],
        themes: row.themes ?? [],
        perspectives: row.player_perspectives ?? [],
        modes: row.game_modes ?? [],
      });
    }
  }

  return out;
}

/**
 * Le serie di tanti giochi, 500 per richiesta: gemella di
 * `fetchIgdbGameTypes`, per i giochi arricchiti prima che si chiedessero.
 */
export async function fetchIgdbGameSeries(
  igdbIds: number[],
): Promise<Map<number, IgdbAttribute[]>> {
  const out = new Map<number, IgdbAttribute[]>();

  for (const page of chunk(igdbIds, EXTERNAL_PAGE)) {
    const rows = await query<{ id: number; collections?: IgdbNamed[] }[]>(
      'games',
      `fields id, collections.id, collections.name;` +
        ` where id = (${page.map((id) => Math.trunc(id)).join(',')});` +
        ` limit ${EXTERNAL_PAGE};`,
    );

    for (const row of rows) out.set(row.id, collect('series', row.collections));
  }

  return out;
}

/**
 * Le piattaforme di tanti giochi, 500 per richiesta (9b PSN).
 *
 * Gemella di `fetchIgdbGameTypes`, per la stessa ragione: riempire i giochi
 * arricchiti prima della colonna senza una richiesta per gioco. Un gioco che
 * IGDB conosce ma senza piattaforme torna con la lista vuota; uno che non
 * conosce più non torna affatto.
 */
export async function fetchIgdbGamePlatforms(
  igdbIds: number[],
): Promise<Map<number, number[]>> {
  const out = new Map<number, number[]>();
  if (igdbIds.length === 0) return out;

  for (const page of chunk(igdbIds, EXTERNAL_PAGE)) {
    const rows = await query<{ id: number; platforms?: number[] }[]>(
      'games',
      `fields id, platforms;` +
        ` where id = (${page.map((id) => Math.trunc(id)).join(',')});` +
        ` limit ${EXTERNAL_PAGE};`,
    );

    for (const row of rows) out.set(row.id, row.platforms ?? []);
  }

  return out;
}

/**
 * Come `findIgdbGamesByExternalIds`, ma con la sorgente detta da chi chiama.
 *
 * Serve quando l'id che IGDB conosce **non è** l'id esterno del negozio: su PSN
 * l'id esterno è il `titleId`, e ciò che IGDB indicizza è il concept, che
 * arriva da un altro elenco. Mappa uid → gioco, e chi chiama sa a quale voce
 * appartiene ciascun uid.
 */
export async function findIgdbGamesBySource(
  source: number,
  uids: string[],
): Promise<Map<string, IgdbExternalMatch>> {
  const matches = new Map<string, IgdbExternalMatch>();
  if (uids.length === 0) return matches;

  for (const page of chunk(uids, EXTERNAL_PAGE)) {
    // Gli id dei negozi sono spesso numerici, ma finiscono dentro una stringa
    // apicalypse: si passano dallo stesso filtro delle ricerche.
    const list = page.map((id) => `"${escapeSearchTerm(id)}"`).join(',');

    const rows = await query<IgdbExternalGame[]>(
      'external_games',
      `fields uid, game, game.name, game.first_release_date, game.game_type;` +
        ` where external_game_source = ${source} & uid = (${list});` +
        ` limit ${EXTERNAL_PAGE};`,
    );

    for (const row of rows) {
      if (!row.game) continue;
      matches.set(row.uid, {
        igdbId: row.game.id,
        name: row.game.name,
        releaseYear: row.game.first_release_date
          ? new Date(row.game.first_release_date * 1000).getUTCFullYear()
          : null,
        gameType: gameTypeFromIgdb(row.game.game_type),
      });
    }
  }

  return matches;
}
