import { db, schema } from '@repo/db';
import { and, asc, eq, inArray, sql } from '@repo/db/orm';
import type { AccountExport } from '@repo/contracts';

/**
 * Tutto ciò che Ludex ha di una persona, in una forma che un altro servizio sa
 * leggere (GDPR art. 20): è il file dell'esportazione dell'account.
 *
 * **Cosa non c'è, apposta.** Né i token dei negozi (`store_accounts.credentials`
 * e `credentials_expire_at`: sono segreti e non sono dati dell'utente), né
 * l'hash della password, né le sessioni. I giochi compaiono col nome e l'id
 * IGDB per ritrovarli altrove, mai con i metadata, che sono di tutti.
 *
 * Una lettura sola per tabella, poi si ricompone in memoria: la libreria più
 * grande che abbiamo misurato sta sulle poche migliaia di righe.
 */
export async function exportAccount(userId: string): Promise<AccountExport> {
  const [profile] = await db
    .select({
      name: schema.user.name,
      email: schema.user.email,
      createdAt: schema.user.createdAt,
    })
    .from(schema.user)
    .where(eq(schema.user.id, userId));
  if (!profile) throw new Error(`utente ${userId} non trovato`);

  const [settings] = await db
    .select({
      locale: schema.userSettings.locale,
    })
    .from(schema.userSettings)
    .where(eq(schema.userSettings.userId, userId));

  const accounts = await db
    .select({
      id: schema.storeAccounts.id,
      store: schema.storeAccounts.store,
      storeName: schema.storeAccounts.displayName,
      label: schema.storeAccounts.label,
      linkedAt: schema.storeAccounts.createdAt,
      lastSyncAt: schema.storeAccounts.lastSyncAt,
    })
    .from(schema.storeAccounts)
    .where(eq(schema.storeAccounts.userId, userId))
    .orderBy(asc(schema.storeAccounts.createdAt));
  const accountName = new Map(
    accounts.map((a) => [a.id, a.label ?? a.storeName] as const),
  );

  const entries = await db
    .select({
      id: schema.backlog.id,
      name: schema.games.name,
      igdbId: schema.games.igdbId,
      status: schema.backlog.status,
      rating: schema.backlog.rating,
      notes: schema.backlog.notes,
      addedAt: schema.backlog.addedAt,
      hiddenAt: schema.backlog.hiddenAt,
      lastPlayedAt: schema.backlog.lastPlayedAt,
    })
    .from(schema.backlog)
    .innerJoin(schema.games, eq(schema.games.id, schema.backlog.gameId))
    .where(eq(schema.backlog.userId, userId))
    .orderBy(asc(schema.games.name));
  const ids = entries.map((e) => e.id);

  const ownerships = ids.length
    ? await db
        .select()
        .from(schema.ownerships)
        .where(inArray(schema.ownerships.backlogId, ids))
    : [];
  const playHistory = ids.length
    ? await db
        .select({
          backlogId: schema.playEntries.backlogId,
          day: schema.playEntries.day,
          minutes: schema.playEntries.minutes,
          sessions: schema.playEntries.sessions,
          source: schema.playEntries.source,
        })
        .from(schema.playEntries)
        .where(inArray(schema.playEntries.backlogId, ids))
        // Le ore di prima di PileCue, senza giorno, in testa.
        .orderBy(
          sql`${schema.playEntries.day} asc nulls first`,
          asc(schema.playEntries.createdAt),
        )
    : [];
  const statusHistory = ids.length
    ? await db
        .select({
          backlogId: schema.backlogStatusChanges.backlogId,
          from: schema.backlogStatusChanges.fromStatus,
          to: schema.backlogStatusChanges.toStatus,
          changedAt: schema.backlogStatusChanges.changedAt,
        })
        .from(schema.backlogStatusChanges)
        .where(inArray(schema.backlogStatusChanges.backlogId, ids))
        .orderBy(asc(schema.backlogStatusChanges.changedAt))
    : [];
  const tags = ids.length
    ? await db
        .select({
          backlogId: schema.backlogTags.backlogId,
          kind: schema.userTags.kind,
          name: schema.userTags.name,
        })
        .from(schema.backlogTags)
        .innerJoin(
          schema.userTags,
          eq(schema.userTags.id, schema.backlogTags.tagId),
        )
        .where(inArray(schema.backlogTags.backlogId, ids))
    : [];

  // Le playlist tengono i tag per id, e un id non dice niente fuori da Ludex:
  // nel file ci vanno i nomi. Un tag già cancellato non ha più un nome, e si
  // lascia fuori come fa la playlist quando gira.
  const vocabulary = await db
    .select({ id: schema.userTags.id, name: schema.userTags.name })
    .from(schema.userTags)
    .where(eq(schema.userTags.userId, userId));
  const tagName = new Map(vocabulary.map((tag) => [tag.id, tag.name] as const));
  const playlists = await db
    .select()
    .from(schema.playlists)
    .where(
      and(
        eq(schema.playlists.userId, userId),
        eq(schema.playlists.kind, 'filter'),
      ),
    )
    .orderBy(asc(schema.playlists.position), asc(schema.playlists.name));

  // Le liste a mano, con i loro giochi.
  const lists = await db
    .select({
      id: schema.playlists.id,
      name: schema.playlists.name,
    })
    .from(schema.playlists)
    .where(
      and(
        eq(schema.playlists.userId, userId),
        eq(schema.playlists.kind, 'wishlist'),
      ),
    )
    .orderBy(asc(schema.playlists.position), asc(schema.playlists.name));
  const listItems = lists.length
    ? await db
        .select({
          listId: schema.wishlistItems.listId,
          name: schema.games.name,
          igdbId: schema.games.igdbId,
          addedAt: schema.wishlistItems.addedAt,
        })
        .from(schema.wishlistItems)
        .innerJoin(
          schema.games,
          eq(schema.games.id, schema.wishlistItems.gameId),
        )
        .where(
          inArray(
            schema.wishlistItems.listId,
            lists.map((list) => list.id),
          ),
        )
        .orderBy(asc(schema.wishlistItems.addedAt), asc(schema.games.name))
    : [];

  // Le playlist aperte, coi giochi nell'ordine scelto: quello che le legge
  // `curatedPage`, posizione e poi data e gioco.
  const curatedLists = await db
    .select({
      id: schema.playlists.id,
      name: schema.playlists.name,
      shareToken: schema.playlists.shareToken,
    })
    .from(schema.playlists)
    .where(
      and(
        eq(schema.playlists.userId, userId),
        eq(schema.playlists.kind, 'curated'),
      ),
    )
    .orderBy(asc(schema.playlists.position), asc(schema.playlists.name));
  const curatedItems = curatedLists.length
    ? await db
        .select({
          listId: schema.wishlistItems.listId,
          name: schema.games.name,
          igdbId: schema.games.igdbId,
          addedAt: schema.wishlistItems.addedAt,
        })
        .from(schema.wishlistItems)
        .innerJoin(
          schema.games,
          eq(schema.games.id, schema.wishlistItems.gameId),
        )
        .where(
          inArray(
            schema.wishlistItems.listId,
            curatedLists.map((list) => list.id),
          ),
        )
        .orderBy(
          sql`${schema.wishlistItems.position} asc nulls last`,
          asc(schema.wishlistItems.addedAt),
          asc(schema.wishlistItems.gameId),
        )
    : [];

  // Le wishlist dei negozi: i giochi in lista e, accanto, le voci non riconosciute
  // (nascoste comprese) dello stesso account.
  const storeLists = await db
    .select({
      id: schema.playlists.id,
      name: schema.playlists.name,
      storeAccountId: schema.playlists.storeAccountId,
      store: schema.storeAccounts.store,
    })
    .from(schema.playlists)
    .innerJoin(
      schema.storeAccounts,
      eq(schema.storeAccounts.id, schema.playlists.storeAccountId),
    )
    .where(
      and(
        eq(schema.playlists.userId, userId),
        eq(sql`${schema.playlists.kind}::text`, 'store_wishlist'),
      ),
    )
    .orderBy(asc(schema.playlists.position), asc(schema.playlists.name));
  const storeItems = storeLists.length
    ? await db
        .select({
          listId: schema.wishlistItems.listId,
          name: schema.games.name,
          igdbId: schema.games.igdbId,
          addedAt: schema.wishlistItems.addedAt,
        })
        .from(schema.wishlistItems)
        .innerJoin(
          schema.games,
          eq(schema.games.id, schema.wishlistItems.gameId),
        )
        .where(
          inArray(
            schema.wishlistItems.listId,
            storeLists.map((list) => list.id),
          ),
        )
        .orderBy(asc(schema.wishlistItems.addedAt), asc(schema.games.name))
    : [];
  const storeUnresolved = await db
    .select()
    .from(schema.wishlistUnresolved)
    .where(eq(schema.wishlistUnresolved.userId, userId))
    .orderBy(asc(schema.wishlistUnresolved.name));

  const unresolved = await db
    .select()
    .from(schema.unresolvedImports)
    .where(eq(schema.unresolvedImports.userId, userId))
    .orderBy(asc(schema.unresolvedImports.name));

  const reports = await db
    .select({
      game: schema.games.name,
      igdbId: schema.games.igdbId,
      store: schema.gameReports.store,
      source: schema.gameReports.source,
      suggestedName: schema.gameReports.suggestedName,
      suggestedIgdbId: schema.gameReports.suggestedIgdbId,
      note: schema.gameReports.note,
      createdAt: schema.gameReports.createdAt,
      resolvedAt: schema.gameReports.resolvedAt,
    })
    .from(schema.gameReports)
    .innerJoin(schema.games, eq(schema.games.id, schema.gameReports.gameId))
    .where(eq(schema.gameReports.userId, userId))
    .orderBy(asc(schema.gameReports.createdAt));

  return {
    exportedAt: new Date(),
    profile,
    settings: {
      locale: settings?.locale ?? null,
    },
    storeAccounts: accounts.map((account) => ({
      store: account.store,
      storeName: account.storeName,
      label: account.label,
      linkedAt: account.linkedAt,
      lastSyncAt: account.lastSyncAt,
    })),
    library: entries.map((entry) => ({
      game: { name: entry.name, igdbId: entry.igdbId },
      status: entry.status,
      rating: entry.rating,
      notes: entry.notes,
      addedAt: entry.addedAt,
      hiddenAt: entry.hiddenAt,
      lastPlayedAt: entry.lastPlayedAt,
      tags: tags
        .filter((tag) => tag.backlogId === entry.id)
        .map(({ kind, name }) => ({ kind, name })),
      ownerships: ownerships
        .filter((o) => o.backlogId === entry.id)
        .map((o) => ({
          platform: o.platformSlug,
          store: o.store,
          account: o.storeAccountId
            ? (accountName.get(o.storeAccountId) ?? null)
            : null,
          medium: o.medium,
          subscription: o.subscription,
          subscriptionEndedAt: o.subscriptionEndedAt,
          playtimeMinutes: o.playtimeMinutes,
          lastPlayedAt: o.lastPlayedAt,
          acquiredAt: o.acquiredAt,
          storePage: o.storePage,
        })),
      playHistory: playHistory
        .filter((row) => row.backlogId === entry.id)
        .map(({ day, minutes, sessions, source }) => ({
          day,
          minutes,
          sessions,
          source,
        })),
      statusHistory: statusHistory
        .filter((row) => row.backlogId === entry.id)
        .map(({ from, to, changedAt }) => ({ from, to, changedAt })),
    })),
    unresolvedImports: unresolved.map((u) => ({
      store: u.store,
      name: u.name,
      externalId: u.externalId,
      platform: u.platformSlug,
      playtimeMinutes: u.playtimeMinutes,
      hiddenAt: u.hiddenAt,
      hiddenKind: u.hiddenKind,
    })),
    wishlists: lists.map((list) => ({
      name: list.name,
      games: listItems
        .filter((item) => item.listId === list.id)
        .map((item) => ({
          game: { name: item.name, igdbId: item.igdbId },
          addedAt: item.addedAt,
        })),
    })),
    curatedPlaylists: curatedLists.map((list) => ({
      name: list.name,
      shared: list.shareToken !== null,
      games: curatedItems
        .filter((item) => item.listId === list.id)
        // Le posizioni salvate possono avere buchi: nel file sono il posto, da 1.
        .map((item, index) => ({
          game: { name: item.name, igdbId: item.igdbId },
          position: index + 1,
          addedAt: item.addedAt,
        })),
    })),
    storeWishlists: storeLists.map((list) => ({
      store: list.store,
      account: list.storeAccountId
        ? (accountName.get(list.storeAccountId) ?? null)
        : null,
      name: list.name,
      games: storeItems
        .filter((item) => item.listId === list.id)
        .map((item) => ({
          game: { name: item.name, igdbId: item.igdbId },
          addedAt: item.addedAt,
        })),
      unresolved: storeUnresolved
        .filter((row) => row.storeAccountId === list.storeAccountId)
        .map((row) => ({
          name: row.name,
          externalId: row.externalId,
          addedAt: row.addedAt,
          hiddenAt: row.hiddenAt,
        })),
    })),
    playlists: playlists.flatMap((playlist) => {
      // Una playlist a filtro ha sempre la query (lo dice il vincolo); il
      // controllo serve al tipo, non a un caso che esiste.
      if (!playlist.query) return [];
      const { tags: tagIds, ...query } = playlist.query;
      const names = (tagIds ?? []).flatMap((id) => tagName.get(id) ?? []);
      return [
        {
          name: playlist.name,
          shared: playlist.shareToken !== null,
          query: { ...query, ...(names.length > 0 && { tags: names }) },
          createdAt: playlist.createdAt,
        },
      ];
    }),
    reports,
  };
}
