import {
  adminUnlinkedDefaultSort,
  storeAccountName,
  storeGameUrl,
  type AdminUnlinkedSort,
} from '@repo/contracts';
import type {
  EnrichmentSource,
  Medium,
  Store,
} from '@repo/contracts/vocabulary';
import { db, schema } from '@repo/db';
import {
  and,
  asc,
  count,
  eq,
  ilike,
  inArray,
  isNull,
  ne,
  sql,
} from '@repo/db/orm';

import { findIgdbGameById } from '../external/igdb';
import { nintendoStoreUrl } from '../external/nintendo-eshop';
import { enqueueEnrichment } from '../queue/enrichment';
import { isEmpty } from './admin-sources';
import { adminOrderBy } from './admin-sort';
import {
  advanceAddedAt,
  ensureBacklogEntries,
  ensureOwnerships,
} from './backlog';
import { reopenSourcesForNewExternalIds } from './enrichment';
import { findGameByIgdbId, resolveGameFromIgdb, sourceLinks } from './games';
import { isDemoLikeName } from './library-import';
import { igdbPlatformNamer } from './platform-names';
import { absorbCopyEntries } from './play-entries';
import { closeReports, listOpenReports } from './reports';

/**
 * `games.id` scritto a mano e non `${schema.games.id}`: in una select su una
 * tabella sola Drizzle scrive la colonna senza tabella, `"id"`, e dentro la
 * sottoquery Postgres la legge come `b.id`. Contava sempre zero.
 */
const users = sql<number>`(
  select count(*)::int from backlog b where b.game_id = games.id
)`;

export async function listUnlinkedGames(input: {
  q?: string;
  limit: number;
  offset: number;
  sorting?: AdminUnlinkedSort;
}) {
  const where = and(
    isNull(schema.games.igdbId),
    input.q ? ilike(schema.games.name, `%${input.q}%`) : undefined,
  );
  const { sort, direction } = input.sorting ?? adminUnlinkedDefaultSort;
  const columns = {
    game: sql`lower(${schema.games.name})`,
    users,
    added: schema.games.createdAt,
  };
  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: schema.games.id,
        name: schema.games.name,
        slug: schema.games.slug,
        createdAt: schema.games.createdAt,
        users,
      })
      .from(schema.games)
      .where(where)
      .orderBy(
        adminOrderBy(columns[sort], direction),
        asc(schema.games.name),
        asc(schema.games.id),
      )
      .limit(input.limit)
      .offset(input.offset),
    db.select({ n: count() }).from(schema.games).where(where),
  ]);
  return { rows, total: total?.n ?? 0 };
}

/**
 * «Collega a IGDB» per un gioco che non ce l'ha. Solo se l'id è libero: se è
 * già di un altro gioco, i due sono lo stesso gioco e vanno fusi (11b,
 * `admin-merge.ts`), e rende quell'altro perché il dialog parta da lì.
 */
export async function linkGameToIgdb(gameId: string, igdbId: number) {
  const game = await db.query.games.findFirst({
    columns: { id: true, igdbId: true },
    where: eq(schema.games.id, gameId),
  });
  if (!game) return { status: 'not_found' as const };
  if (game.igdbId !== null) return { status: 'already_linked' as const };

  const altro = await findGameByIgdbId(igdbId);
  if (altro)
    return {
      status: 'taken' as const,
      game: {
        id: altro.id,
        name: altro.name,
        slug: altro.slug,
        igdbId: altro.igdbId,
      },
    };

  if (!(await findIgdbGameById(igdbId)))
    return { status: 'unknown_igdb_id' as const };

  await db
    .update(schema.games)
    .set({ igdbId, updatedAt: new Date() })
    .where(eq(schema.games.id, gameId));
  await db
    .insert(schema.gameSources)
    .values({ gameId, source: 'igdb', status: 'pending' })
    .onConflictDoUpdate({
      target: [schema.gameSources.gameId, schema.gameSources.source],
      set: { status: 'pending', error: null, reason: null, attemptedAt: null },
    });
  await enqueueEnrichment('igdb', gameId);
  return { status: 'ok' as const };
}

export async function gameAdminDetail(slug: string) {
  const game = await db
    .select({
      id: schema.games.id,
      name: schema.games.name,
      slug: schema.games.slug,
      igdbId: schema.games.igdbId,
      igdbSlug: schema.games.igdbSlug,
      firstReleaseDate: schema.games.firstReleaseDate,
      gameType: schema.games.gameType,
      coverImageId: schema.games.coverImageId,
      platformIgdbIds: schema.games.platformIgdbIds,
      users,
    })
    .from(schema.games)
    .where(eq(schema.games.slug, slug))
    .then((rows) => rows[0]);
  if (!game) return null;

  // Le copie per negozio, non per id: le copie non sanno da quale id sono
  // nate. Due id dello stesso negozio mostrano gli stessi numeri, ed è vero.
  const copie = await db
    .select({
      store: schema.ownerships.store,
      users: sql<number>`count(distinct ${schema.backlog.userId})::int`,
      copies: sql<number>`count(*)::int`,
      // La pagina che l'import ha salvato su una delle copie: è il link più
      // sicuro, quello che il negozio stesso ha dato.
      storePage: sql<string | null>`max(${schema.ownerships.storePage})`,
      platforms: sql<
        string[]
      >`array_agg(distinct ${schema.platforms.name} order by ${schema.platforms.name})`,
    })
    .from(schema.ownerships)
    .innerJoin(
      schema.backlog,
      eq(schema.backlog.id, schema.ownerships.backlogId),
    )
    .innerJoin(
      schema.platforms,
      eq(schema.platforms.slug, schema.ownerships.platformSlug),
    )
    .where(eq(schema.backlog.gameId, game.id))
    .groupBy(schema.ownerships.store);
  const copiePer = new Map(copie.map((row) => [row.store, row]));

  const links = await db
    .select({
      id: schema.externalIds.id,
      source: schema.externalIds.source,
      externalId: schema.externalIds.externalId,
      storeTitle: schema.externalIds.storeTitle,
      storeImageUrl: schema.externalIds.storeImageUrl,
    })
    .from(schema.externalIds)
    .where(eq(schema.externalIds.gameId, game.id))
    .orderBy(
      asc(schema.externalIds.source),
      asc(schema.externalIds.externalId),
    );

  const sources = await db
    .select({
      source: schema.gameSources.source,
      status: schema.gameSources.status,
      reason: schema.gameSources.reason,
      error: schema.gameSources.error,
      externalId: schema.gameSources.externalId,
      manual: schema.gameSources.manual,
      empty: sql<boolean>`${schema.gameSources.status} = 'ok' and ${isEmpty}`,
      emptyAccepted: schema.gameSources.emptyAccepted,
      attemptedAt: schema.gameSources.attemptedAt,
    })
    .from(schema.gameSources)
    .innerJoin(schema.games, eq(schema.games.id, schema.gameSources.gameId))
    .where(
      and(
        eq(schema.gameSources.gameId, game.id),
        ne(schema.gameSources.source, 'steamgriddb'),
      ),
    )
    .orderBy(asc(schema.gameSources.source));

  const { rows: reports } = await listOpenReports({
    gameId: game.id,
    limit: 100,
    offset: 0,
  });

  const idOf = (source: string) =>
    sources.find((row) => row.source === source)?.externalId ?? null;
  const sourceUrl = sourceLinks({
    igdbSlug: game.igdbSlug,
    hltbId: idOf('hltb'),
    openCriticId: idOf('opencritic'),
    metacriticSlug: idOf('metacritic'),
  });

  const { platformIgdbIds, ...resto } = game;
  const nomeIgdb = igdbPlatformNamer(await db.select().from(schema.platforms));

  return {
    game: { ...resto, igdbPlatforms: (platformIgdbIds ?? []).map(nomeIgdb) },
    links: links.map((link) => ({
      ...link,
      users: copiePer.get(link.source)?.users ?? 0,
      copies: copiePer.get(link.source)?.copies ?? 0,
      platforms: copiePer.get(link.source)?.platforms ?? [],
      url: storeLinkUrl(
        link.source,
        link.externalId,
        copiePer.get(link.source)?.storePage ?? null,
      ),
    })),
    sources: sources.map((row) => {
      const source = row.source as EnrichmentSource;
      const url =
        source === 'nintendo_eshop'
          ? row.externalId && nintendoStoreUrl(row.externalId)
          : sourceUrl[source];
      return { ...row, source, url: url ?? null };
    }),
    reports,
  };
}

/**
 * La pagina di un collegamento sul suo negozio, per controllare che sia giusto.
 *
 * Prima quella che l'import ha salvato su una copia: è il negozio stesso ad
 * averla data, con le regole di `storeGameUrl`. Senza copie si ricava dall'id
 * dove la forma è nota (docs/negozi.md): Steam per appid, PSN per concept (gli
 * id numerici sono concept, quelli che IGDB dà), Xbox per id prodotto. GOG
 * dall'id da solo non dà una pagina ufficiale: si passa da gogdb.org, che è
 * fatto apposta. Epic, Amazon e Nintendo un link non lo danno.
 */
function storeLinkUrl(
  store: Store,
  externalId: string,
  storePage: string | null,
) {
  const official = storeGameUrl(store, externalId, storePage);
  if (official) return official;
  // L'admin controlla il collegamento, e gogdb.org per questo va bene.
  return store === 'gog' && /^\d+$/.test(externalId)
    ? `https://www.gogdb.org/product/${externalId}`
    : null;
}

/**
 * Cosa farebbe «Non è questo gioco», utente per utente. È la stessa funzione
 * per l'anteprima e per la conferma, così l'admin vede esattamente ciò che
 * succederà.
 *
 * Per ogni utente che ha, sul gioco sbagliato, copie di quel negozio:
 *
 * - **la riga intera** cambia gioco se non ha altre copie lì e non ha già il
 *   gioco giusto: stato, voto, note e tag li aveva dati al gioco che credeva di
 *   avere, ed è quello giusto;
 * - **solo le copie**, altrimenti. La riga sul gioco sbagliato resta: è roba
 *   dell'utente, e due righe dello stesso utente si fondono nell'11b.
 */
async function planRepoint(
  wrongGameId: string,
  store: Store,
  rightGameId: string | null,
) {
  const righe = await db
    .select({
      backlogId: schema.backlog.id,
      userId: schema.backlog.userId,
      userName: schema.user.name,
      ownershipId: schema.ownerships.id,
      ownershipStore: schema.ownerships.store,
      platformSlug: schema.ownerships.platformSlug,
      medium: schema.ownerships.medium,
      label: schema.storeAccounts.label,
      displayName: schema.storeAccounts.displayName,
      externalAccountId: schema.storeAccounts.externalAccountId,
    })
    .from(schema.backlog)
    .innerJoin(schema.user, eq(schema.user.id, schema.backlog.userId))
    .innerJoin(
      schema.ownerships,
      eq(schema.ownerships.backlogId, schema.backlog.id),
    )
    .leftJoin(
      schema.storeAccounts,
      eq(schema.storeAccounts.id, schema.ownerships.storeAccountId),
    )
    .where(eq(schema.backlog.gameId, wrongGameId))
    .orderBy(asc(schema.user.name));

  const giaGiusto = new Set(
    rightGameId === null
      ? []
      : (
          await db
            .select({ userId: schema.backlog.userId })
            .from(schema.backlog)
            .where(eq(schema.backlog.gameId, rightGameId))
        ).map((row) => row.userId),
  );

  const perRiga = new Map<
    string,
    {
      backlogId: string;
      userId: string;
      userName: string;
      copies: {
        ownershipId: string;
        platformSlug: string;
        medium: Medium | null;
        account: string | null;
      }[];
      altreCopie: boolean;
    }
  >();
  for (const riga of righe) {
    const voce = perRiga.get(riga.backlogId) ?? {
      backlogId: riga.backlogId,
      userId: riga.userId,
      userName: riga.userName,
      copies: [],
      altreCopie: false,
    };
    if (riga.ownershipStore === store) {
      voce.copies.push({
        ownershipId: riga.ownershipId,
        platformSlug: riga.platformSlug,
        medium: riga.medium,
        account: riga.externalAccountId
          ? storeAccountName({
              label: riga.label,
              displayName: riga.displayName,
              externalAccountId: riga.externalAccountId,
            })
          : null,
      });
    } else {
      voce.altreCopie = true;
    }
    perRiga.set(riga.backlogId, voce);
  }

  return [...perRiga.values()]
    .filter((voce) => voce.copies.length > 0)
    .map((voce) => ({
      backlogId: voce.backlogId,
      userId: voce.userId,
      userName: voce.userName,
      copies: voce.copies,
      wholeRow: !voce.altreCopie && !giaGiusto.has(voce.userId),
    }));
}

async function findLink(linkId: string) {
  const [link] = await db
    .select({
      id: schema.externalIds.id,
      gameId: schema.externalIds.gameId,
      source: schema.externalIds.source,
      externalId: schema.externalIds.externalId,
      storeTitle: schema.externalIds.storeTitle,
      storeImageUrl: schema.externalIds.storeImageUrl,
      gameName: schema.games.name,
    })
    .from(schema.externalIds)
    .innerJoin(schema.games, eq(schema.games.id, schema.externalIds.gameId))
    .where(eq(schema.externalIds.id, linkId));
  return link ?? null;
}

/**
 * L'anteprima di «Non è questo gioco»: non scrive niente, nemmeno il gioco
 * giusto se il catalogo non ce l'ha ancora — quello lo crea la conferma.
 */
export async function previewRepoint(linkId: string, igdbId: number) {
  const link = await findLink(linkId);
  if (!link) return { status: 'not_found' as const };

  const inCatalogo = await findGameByIgdbId(igdbId);
  const target = inCatalogo
    ? { id: inCatalogo.id, name: inCatalogo.name, inCatalog: true }
    : await findIgdbGameById(igdbId).then((hit) =>
        hit ? { id: null, name: hit.name, inCatalog: false } : null,
      );
  if (!target) return { status: 'unknown_igdb_id' as const };
  if (target.id === link.gameId) return { status: 'same_game' as const };

  // Gli altri id dello stesso negozio che puntano al gioco sbagliato: le copie
  // non sanno da quale sono nate, e si spostano tutte con il primo.
  const altriId = await db
    .select({
      id: schema.externalIds.id,
      externalId: schema.externalIds.externalId,
    })
    .from(schema.externalIds)
    .where(
      and(
        eq(schema.externalIds.gameId, link.gameId),
        eq(schema.externalIds.source, link.source),
        ne(schema.externalIds.id, link.id),
      ),
    );

  return {
    status: 'ok' as const,
    from: { id: link.gameId, name: link.gameName },
    to: target,
    link: { source: link.source, externalId: link.externalId },
    moves: (await planRepoint(link.gameId, link.source, target.id)).map(
      ({ userName, copies, wholeRow }) => ({
        userName,
        copies: copies.map((copy) => ({
          platformSlug: copy.platformSlug,
          medium: copy.medium,
          account: copy.account,
        })),
        wholeRow,
      }),
    ),
    otherIdsSameStore: altriId,
  };
}

/**
 * «Non è questo gioco»: la riga di `external_ids` punta al gioco giusto, e le
 * copie di quel negozio lo seguono, per ogni utente che le ha.
 *
 * L'ordine conta. Prima le copie, **poi** la riga: se qualcosa si rompe a
 * metà, la riga punta ancora al gioco sbagliato e ripetere il gesto riprende
 * da dove si era fermato. All'incontrario, la seconda volta direbbe «è già
 * giusto» e le copie rimaste resterebbero dove sono. Ripetuto a cose fatte non
 * cambia niente.
 */
export async function repointLink(
  adminId: string,
  linkId: string,
  igdbId: number,
) {
  const link = await findLink(linkId);
  if (!link) return { status: 'not_found' as const };

  const target = await resolveGameFromIgdb(igdbId);
  if (!target) return { status: 'unknown_igdb_id' as const };
  if (target.id === link.gameId)
    return { status: 'ok' as const, wholeRows: 0, copies: 0 };

  const piano = await planRepoint(link.gameId, link.source, target.id);
  let wholeRows = 0;
  let copies = 0;

  for (const voce of piano) {
    if (voce.wholeRow) {
      // La riga cambia gioco: tag, rifiuti, voto e note sono legati a lei e
      // la seguono da soli.
      await db
        .update(schema.backlog)
        .set({ gameId: target.id, updatedAt: new Date() })
        .where(eq(schema.backlog.id, voce.backlogId));
      wholeRows++;
      copies += voce.copies.length;
      continue;
    }

    const { byGameId } = await ensureBacklogEntries(voce.userId, [target.id]);
    const giusta = byGameId.get(target.id)!;
    const ids = voce.copies.map((copy) => copy.ownershipId);

    const daSpostare = await db
      .select()
      .from(schema.ownerships)
      .where(inArray(schema.ownerships.id, ids));
    // La stessa strada dell'import: fonde con una copia uguale che ci fosse
    // già, e rispetta i rifiuti del gioco giusto.
    await ensureOwnerships(
      daSpostare.map((copy) => ({
        backlogId: giusta,
        platformSlug: copy.platformSlug,
        store: copy.store,
        storeAccountId: copy.storeAccountId,
        playtimeMinutes: copy.playtimeMinutes,
        lastPlayedAt: copy.lastPlayedAt,
        acquiredAt: copy.acquiredAt,
        subscription: copy.subscription,
        medium: copy.medium,
        storePage: copy.storePage,
      })),
      { recordPlaytime: false },
    );
    const arrivate = await db
      .select()
      .from(schema.ownerships)
      .where(eq(schema.ownerships.backlogId, giusta));
    for (const copy of daSpostare) {
      const arrivata = arrivate.find(
        (riga) =>
          riga.platformSlug === copy.platformSlug &&
          riga.store === copy.store &&
          riga.storeAccountId === copy.storeAccountId &&
          riga.medium === copy.medium,
      );
      // L'upsert ha scritto le ore della copia spostata, se ne aveva: è il
      // suo storico a restare.
      await absorbCopyEntries(
        db,
        copy.id,
        { backlogId: giusta, ownershipId: arrivata?.id ?? null },
        copy.playtimeMinutes !== null,
      );
    }
    await db
      .delete(schema.ownerships)
      .where(inArray(schema.ownerships.id, ids));

    // I rifiuti di quel negozio seguono le copie: chi aveva tolto una copia
    // non deve ritrovarsela sul gioco giusto al prossimo import.
    const rifiuti = await db
      .select()
      .from(schema.ownershipRejections)
      .where(
        and(
          eq(schema.ownershipRejections.backlogId, voce.backlogId),
          eq(schema.ownershipRejections.store, link.source),
        ),
      );
    if (rifiuti.length > 0) {
      await db
        .insert(schema.ownershipRejections)
        .values(
          rifiuti.map((rifiuto) => ({
            backlogId: giusta,
            platformSlug: rifiuto.platformSlug,
            store: rifiuto.store,
            storeAccountId: rifiuto.storeAccountId,
            medium: rifiuto.medium,
          })),
        )
        .onConflictDoNothing();
      await db.delete(schema.ownershipRejections).where(
        inArray(
          schema.ownershipRejections.id,
          rifiuti.map((r) => r.id),
        ),
      );
    }

    await advanceAddedAt([giusta]);
    copies += voce.copies.length;
  }

  await db
    .update(schema.externalIds)
    .set({ gameId: target.id, updatedAt: new Date() })
    .where(eq(schema.externalIds.id, link.id));
  // Un id di negozio arrivato al gioco giusto è lo stesso evento di quando lo
  // porta IGDB: può riaprire HLTB e Metacritic.
  await reopenSourcesForNewExternalIds([
    { gameId: target.id, source: link.source },
  ]);

  await closeReports(link.gameId, { store: link.source }, adminId);

  return { status: 'ok' as const, wholeRows, copies };
}

async function otherIdSameStore(link: {
  id: string;
  gameId: string;
  source: Store;
}) {
  const [altro] = await db
    .select({ id: schema.externalIds.id })
    .from(schema.externalIds)
    .where(
      and(
        eq(schema.externalIds.gameId, link.gameId),
        eq(schema.externalIds.source, link.source),
        ne(schema.externalIds.id, link.id),
      ),
    )
    .limit(1);
  return altro ?? null;
}

/**
 * Cosa tocca «Scollega» sull'id unico di una demo, utente per utente: le copie
 * di quel negozio che vengono da un account. Quelle senza account le ha
 * aggiunte l'utente a mano, e uno scarto senza account non esiste: restano.
 *
 * La riga di backlog si toglie solo se senza quelle copie resta vuota e
 * l'utente non ci ha scritto niente: voto, note, tag e stato sono suoi, e uno
 * scarto non saprebbe dove tenerli.
 */
async function planUnlinkToUnresolved(gameId: string, store: Store) {
  const righe = await db
    .select({
      backlogId: schema.backlog.id,
      userId: schema.backlog.userId,
      userName: schema.user.name,
      status: schema.backlog.status,
      rating: schema.backlog.rating,
      notes: schema.backlog.notes,
      hasTags: sql<boolean>`exists (
        select 1 from ${schema.backlogTags}
         where ${schema.backlogTags.backlogId} = ${schema.backlog.id}
      )`,
      copy: schema.ownerships,
      label: schema.storeAccounts.label,
      displayName: schema.storeAccounts.displayName,
      externalAccountId: schema.storeAccounts.externalAccountId,
    })
    .from(schema.backlog)
    .innerJoin(schema.user, eq(schema.user.id, schema.backlog.userId))
    .innerJoin(
      schema.ownerships,
      eq(schema.ownerships.backlogId, schema.backlog.id),
    )
    .leftJoin(
      schema.storeAccounts,
      eq(schema.storeAccounts.id, schema.ownerships.storeAccountId),
    )
    .where(eq(schema.backlog.gameId, gameId))
    .orderBy(asc(schema.user.name));

  const perRiga = new Map<
    string,
    {
      backlogId: string;
      userId: string;
      userName: string;
      personal: boolean;
      otherCopies: boolean;
      copies: (typeof schema.ownerships.$inferSelect)[];
      accounts: (string | null)[];
    }
  >();
  for (const riga of righe) {
    const voce = perRiga.get(riga.backlogId) ?? {
      backlogId: riga.backlogId,
      userId: riga.userId,
      userName: riga.userName,
      personal:
        riga.status !== 'backlog' ||
        riga.rating !== null ||
        Boolean(riga.notes) ||
        riga.hasTags,
      otherCopies: false,
      copies: [],
      accounts: [],
    };
    if (riga.copy.store === store && riga.copy.storeAccountId !== null) {
      voce.copies.push(riga.copy);
      voce.accounts.push(
        riga.externalAccountId
          ? storeAccountName({
              label: riga.label,
              displayName: riga.displayName,
              externalAccountId: riga.externalAccountId,
            })
          : null,
      );
    } else {
      voce.otherCopies = true;
    }
    perRiga.set(riga.backlogId, voce);
  }

  return [...perRiga.values()]
    .filter((voce) => voce.copies.length > 0)
    .map(({ personal, otherCopies, ...voce }) => ({
      ...voce,
      rowStays: personal || otherCopies,
    }));
}

/**
 * L'anteprima di «Scollega»: non scrive niente, e dice quale dei tre casi è.
 *
 * - `link_only`: c'è un altro id dello stesso negozio, si toglie solo la riga;
 * - `to_unresolved`: è l'unico id ma la voce è una demo o un Prologue, le copie
 *   tornano fra gli scarti;
 * - `refused`: è l'unico id di una voce qualunque, e si ripunta.
 */
export async function previewUnlink(linkId: string) {
  const link = await findLink(linkId);
  if (!link) return { status: 'not_found' as const };

  if (await otherIdSameStore(link))
    return { status: 'ok' as const, kind: 'link_only' as const, moves: [] };
  if (!link.storeTitle || !isDemoLikeName(link.storeTitle))
    return { status: 'ok' as const, kind: 'refused' as const, moves: [] };

  const piano = await planUnlinkToUnresolved(link.gameId, link.source);
  return {
    status: 'ok' as const,
    kind: 'to_unresolved' as const,
    moves: piano.map((voce) => ({
      userName: voce.userName,
      copies: voce.copies.map((copy, index) => ({
        platformSlug: copy.platformSlug,
        medium: copy.medium,
        account: voce.accounts[index] ?? null,
      })),
      rowStays: voce.rowStays,
    })),
  };
}

/**
 * «Scollega». Tre casi, gli stessi dell'anteprima.
 *
 * **Con un altro id dello stesso negozio sul gioco** toglie la riga di
 * `external_ids` e nient'altro: le copie non sanno da quale id sono nate, e
 * restano. Al prossimo import la voce si ricerca per nome: una demo o un
 * Prologue va fra gli scarti nascosti, qualunque altra voce che ritrova lo
 * stesso gioco fra i «Possibili doppioni» (regola 2).
 *
 * **L'id unico di una demo o di un Prologue** è il caso di _Citizens: Far Lands
 * - Prologue_ su _Citizen_: «Non è questo gioco» vuole un gioco giusto, e non
 * c'è. Le copie tornano fra gli scarti di chi le ha, nascoste come `prerelease`,
 * perché è lì che l'import le avrebbe messe. Il reimport non ricollega niente:
 * vedi `isPrologueName` e `isPrereleaseName`. Se però IGDB conosce quell'id, lo
 * riporta sullo stesso gioco, come fa con ogni demo che conosce.
 *
 * **L'id unico di una voce qualunque** si rifiuta: il nome ritroverebbe lo
 * stesso gioco, senza un'altra voce accanto. Lì si ripunta.
 */
export async function unlinkExternalId(adminId: string, linkId: string) {
  const link = await findLink(linkId);
  if (!link) return { status: 'not_found' as const };

  if (await otherIdSameStore(link)) {
    await db
      .delete(schema.externalIds)
      .where(eq(schema.externalIds.id, link.id));
    return { status: 'ok' as const };
  }

  const titolo = link.storeTitle;
  if (!titolo || !isDemoLikeName(titolo))
    return { status: 'only_link' as const };

  const piano = await planUnlinkToUnresolved(link.gameId, link.source);
  const now = new Date();
  await db.transaction(async (tx) => {
    for (const voce of piano) {
      // Uno scarto per account e id: un prodotto Xbox su due console è due
      // copie e una voce sola, come all'import.
      const perAccount = new Map(
        voce.copies.map((copy) => [copy.storeAccountId!, copy] as const),
      );
      await tx
        .insert(schema.unresolvedImports)
        .values(
          [...perAccount].map(([storeAccountId, copy]) => ({
            userId: voce.userId,
            store: link.source,
            storeAccountId,
            externalId: link.externalId,
            name: titolo,
            platformSlug: copy.platformSlug,
            playtimeMinutes: copy.playtimeMinutes,
            lastPlayedAt: copy.lastPlayedAt,
            acquiredAt: copy.acquiredAt,
            imageUrl: link.storeImageUrl,
            storePage: copy.storePage,
            subscription: copy.subscription,
            medium: copy.medium,
            hiddenAt: now,
            hiddenKind: 'prerelease' as const,
          })),
        )
        .onConflictDoNothing();
      await tx.delete(schema.ownerships).where(
        inArray(
          schema.ownerships.id,
          voce.copies.map((copy) => copy.id),
        ),
      );
      if (!voce.rowStays)
        await tx
          .delete(schema.backlog)
          .where(eq(schema.backlog.id, voce.backlogId));
    }
    await tx
      .delete(schema.externalIds)
      .where(eq(schema.externalIds.id, link.id));
  });

  await closeReports(link.gameId, { store: link.source }, adminId);
  return { status: 'ok' as const };
}
