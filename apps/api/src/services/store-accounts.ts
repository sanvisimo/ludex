import {
  hasPlaytime,
  type LinkableStore,
  needsBrowserWishlist,
  oneShotStoreValues,
  PLAYED_DEFAULT_MIN_MINUTES,
  type Store,
  wishlistStoreValues,
  type XboxPlatform,
} from '@repo/contracts/vocabulary';
import { parseXboxWishlistLink } from '@repo/contracts';
import { db, schema } from '@repo/db';
import { and, eq, inArray, ne, notInArray, sql } from '@repo/db/orm';

import {
  AmazonAuthError,
  amazonLoginUrl,
  type AmazonCredentials,
  isAmazonSerial,
  newAmazonSerial,
  parseAmazonAuthCode,
  refreshAmazonTokens,
  registerAmazonDevice,
} from '../external/amazon';
import {
  EA_TOKEN_URL,
  type EaToken,
  fetchEaIdentity,
  parseEaToken,
} from '../external/ea';
import {
  EpicAuthError,
  epicLoginUrl,
  exchangeEpicCode,
  parseEpicAuthCode,
  refreshEpicTokens,
} from '../external/epic';
import {
  exchangeGogCode,
  fetchGogUsername,
  gogLoginUrl,
  GogAuthError,
  parseGogAuthCode,
  refreshGogTokens,
} from '../external/gog';
import {
  exchangeNintendoCode,
  fetchNintendoProfile,
  newNintendoState,
  NintendoAuthError,
  type NintendoCredentials,
  nintendoLoginUrl,
  parseNintendoAuthCode,
  refreshNintendoTokens,
} from '../external/nintendo';
import {
  exchangeNpssoForCode,
  exchangePsnCode,
  fetchPsnProfile,
  parseNpsso,
  PsnAuthError,
  refreshPsnTokens,
  SSO_COOKIE_URL,
} from '../external/psn';
import {
  fetchSteamLibrary,
  fetchSteamPersonaName,
  resolveSteamId,
} from '../external/steam';
import {
  hasRefreshToken,
  parseSteamWebToken,
  refreshSteamTokens,
  SteamAuthError,
  type SteamLogin,
  type SteamStoredCredentials,
} from '../external/steam-auth';
import {
  refreshXboxTokens,
  XboxAuthError,
  type XboxCredentials,
  type XboxSession,
} from '../external/xbox';
import { encryptCredentials, decryptCredentials } from '../lib/crypto';
import {
  enqueueImport,
  enqueueWishlistImport,
  importPhase,
  isImportRunning,
  isWishlistImportRunning,
} from '../queue/imports';
import { hasPersonalData } from './personal-data';
import { applyPlayedThreshold } from './played-threshold';

/**
 * Gli account di negozio collegati, e il ciclo di vita dei loro credenziali.
 *
 * Allo step 4 qui c'era solo Steam, che di credenziali non ne ha: la chiave è
 * dell'applicazione e la libreria si legge se il profilo è pubblico. Dal 9a
 * GOG, Epic e Amazon portano un **refresh token per utente**, cifrato a riposo,
 * che va rinnovato da solo e che un giorno smetterà di funzionare.
 */

/**
 * Il collegamento è morto e non si aggiusta da sé.
 *
 * Segnalato a parte perché il chiamante ci fa una cosa diversa: il job non deve
 * riprovare — nessun tentativo cambierà l'esito — e l'utente va avvisato che
 * deve rifare il gesto. Chi lo alza ha già scritto `needs_reauth` sulla riga.
 */
export class StoreReauthRequiredError extends Error {
  constructor(readonly store: Store) {
    super(`Il collegamento a ${store} è scaduto: ricollega l'account`);
    this.name = 'StoreReauthRequiredError';
  }
}

/**
 * La riga di `store_accounts`, come la leggono i servizi.
 *
 * Le funzioni che parlano con un negozio prendono **la riga** e non
 * `(userId, store)`: da quando gli account per negozio possono essere più d'uno,
 * quella coppia non individua più niente.
 */
export type StoreAccountRow = typeof schema.storeAccounts.$inferSelect;

/**
 * Si stava ricollegando un account, e il negozio ne ha reso un altro.
 *
 * Il caso vero è Amazon con due account legati fra loro: la sessione del sito
 * può essere già sull'altro, e il login finisce lì senza che l'utente se ne
 * accorga. Senza questo controllo si aggiornava **in silenzio** la riga
 * dell'altro account, e quello da ricollegare restava morto — che visto da
 * fuori sembra «si è scollegato di nuovo».
 */
export class StoreAccountMismatchError extends Error {
  constructor(readonly store: Store) {
    super(`Il login su ${store} è stato fatto con un altro account`);
    this.name = 'StoreAccountMismatchError';
  }
}

/**
 * Come si collega, oltre a ciò che l'utente ha incollato.
 *
 * - `label`: come vuole chiamarlo l'utente.
 * - `state`: il valore che `storeLoginUrl` ha reso, tornato indietro intatto.
 *   Oggi serve solo ad Amazon, che ci mette il serial del dispositivo.
 * - `relinking`: l'account che si sta ricollegando, se è un ricollegamento.
 *   Il negozio deve rendere **quello**, o il collegamento si rifiuta.
 */
export type LinkOptions = {
  label?: string | null;
  state?: string | null;
  relinking?: Pick<StoreAccountRow, 'externalAccountId'> | null;
  /**
   * La soglia «conta come giocato» (plans/soglia-giocato.md), solo per i
   * negozi che danno i tempi. Assente = resta quella che c'era.
   */
  playedMinMinutes?: number | null;
};

/** Ciò che di un account esce dall'API. Mai le credenziali. */
const accountColumns = {
  id: schema.storeAccounts.id,
  store: schema.storeAccounts.store,
  externalAccountId: schema.storeAccounts.externalAccountId,
  displayName: schema.storeAccounts.displayName,
  label: schema.storeAccounts.label,
  status: schema.storeAccounts.status,
  lastSyncAt: schema.storeAccounts.lastSyncAt,
  autoSync: schema.storeAccounts.autoSync,
  playedMinMinutes: schema.storeAccounts.playedMinMinutes,
  wishlistSyncedAt: schema.storeAccounts.wishlistSyncedAt,
  wishlistError: schema.storeAccounts.wishlistError,
  hasWishlistLink: sql<boolean>`${schema.storeAccounts.externalWishlistId} is not null`,
  // Se c'è una credenziale, **non** la credenziale: vedi `StoreAccountSchema`.
  hasLogin: sql<boolean>`${schema.storeAccounts.credentials} is not null`,
};

/**
 * Gli account collegati dall'utente, quanti ne vuole per negozio.
 *
 * Gli `unlinked` restano fuori: sono righe che sopravvivono solo per dire ai
 * possessi da dove venivano, e in `/account` un account scollegato che compare
 * fra quelli collegati sarebbe una bugia. Chi ha bisogno del loro nome — la
 * scheda di un gioco, per scrivere «Amazon (secondo account)» — se lo legge
 * dalla JOIN sul possesso, non da qui.
 *
 * `syncing` non viene dal DB ma dalla coda: durante il primo import `lastSyncAt`
 * è ancora nullo, e senza questo la pagina non avrebbe niente da mostrare per
 * mezzo minuto.
 */
export async function listStoreAccounts(userId: string) {
  const rows = await db
    .select(accountColumns)
    .from(schema.storeAccounts)
    .where(
      and(
        eq(schema.storeAccounts.userId, userId),
        ne(schema.storeAccounts.status, 'unlinked'),
        // Gli account interni dell'import da CSV (10) non sono librerie.
        eq(schema.storeAccounts.fromFile, false),
      ),
    )
    .orderBy(schema.storeAccounts.store, schema.storeAccounts.createdAt);

  // Come è fatto il login Steam non si legge dal DB senza aprire la credenziale:
  // lo si ricava qui, per i soli account Steam che ne hanno una.
  const steamLogins = new Map(
    (
      await db
        .select({
          id: schema.storeAccounts.id,
          credentials: schema.storeAccounts.credentials,
        })
        .from(schema.storeAccounts)
        .where(
          and(
            eq(schema.storeAccounts.userId, userId),
            eq(schema.storeAccounts.store, 'steam'),
            sql`${schema.storeAccounts.credentials} is not null`,
          ),
        )
    ).map((row) => [row.id, steamLoginInfo(row.credentials)]),
  );

  // Le scelte degli account Xbox (9e) stanno nel credenziale, come il tipo di
  // login Steam: si leggono qui, e del credenziale non esce altro.
  const xboxChoices = new Map(
    (
      await db
        .select({
          id: schema.storeAccounts.id,
          credentials: schema.storeAccounts.credentials,
        })
        .from(schema.storeAccounts)
        .where(
          and(
            eq(schema.storeAccounts.userId, userId),
            eq(schema.storeAccounts.store, 'xbox'),
            sql`${schema.storeAccounts.credentials} is not null`,
          ),
        )
    ).map((row) => [row.id, xboxSettingsOf(row.credentials)]),
  );

  return Promise.all(
    rows.map(async (row) => {
      const syncing = await isImportRunning(row.id);
      return {
        ...row,
        loginKind: steamLogins.get(row.id)?.kind ?? null,
        loginExpiresAt: steamLogins.get(row.id)?.expiresAt ?? null,
        xbox: xboxChoices.get(row.id) ?? null,
        syncing,
        // Chiesto solo a chi importa: agli altri non serve, e risparmia una
        // lettura della coda per account.
        syncPhase: syncing ? await importPhase(row.id) : null,
        wishlistSyncing: await isWishlistImportRunning(row.id),
      };
    }),
  );
}

/**
 * Che tipo di login Steam è quello salvato, e quando scade se non si rinnova.
 *
 * `qr`: col refresh token, si rinnova da sé e non ha una scadenza che interessi
 * (nessuna data: la pagina non ha niente da dire finché funziona). `token`: il
 * token web incollato, che muore dopo 24 ore e va rimesso a mano — la data serve
 * alla scheda per dire «scaduto».
 */
function steamLoginInfo(credentials: Buffer | null): {
  kind: 'qr' | 'token';
  expiresAt: Date | null;
} | null {
  if (!credentials) return null;
  try {
    const parsed = decryptCredentials<SteamStoredCredentials>(credentials);
    return hasRefreshToken(parsed)
      ? { kind: 'qr', expiresAt: null }
      : { kind: 'token', expiresAt: new Date(parsed.expiresAt) };
  } catch {
    // Illeggibile: non si sa cosa sia, e `storeAccessToken` lo scoprirà al
    // prossimo import e chiederà di ricollegare.
    return null;
  }
}

/**
 * Rilancia l'import di tutti gli account collegati dall'utente.
 *
 * Gli stessi tre filtri di `accounts.sync`, ma qui nessuno è un errore: con
 * cinque account, uno da ricollegare non deve impedire agli altri quattro di
 * partire. Si salta e si conta, e la pagina dice quanti.
 *
 * Accodarli tutti insieme non li fa girare insieme: il worker degli import ne
 * esegue uno alla volta.
 */
export async function syncAllStoreAccounts(userId: string) {
  const rows = await db
    .select({
      id: schema.storeAccounts.id,
      store: schema.storeAccounts.store,
      status: schema.storeAccounts.status,
    })
    .from(schema.storeAccounts)
    .where(
      and(
        eq(schema.storeAccounts.userId, userId),
        ne(schema.storeAccounts.status, 'unlinked'),
        // EA si importa una volta sola: senza un JSON nuovo non c'è niente con
        // cui ripartire, e il job fallirebbe e basta.
        notInArray(schema.storeAccounts.store, [...oneShotStoreValues]),
        // Gli account dell'import da CSV (10): non sono librerie.
        eq(schema.storeAccounts.fromFile, false),
      ),
    );

  const result = { queued: 0, alreadyRunning: 0, needsReauth: 0 };
  for (const row of rows) {
    if (row.status === 'needs_reauth') {
      result.needsReauth++;
    } else if (await isImportRunning(row.id)) {
      result.alreadyRunning++;
    } else {
      await enqueueImport(row.store, { storeAccountId: row.id });
      result.queued++;
    }
  }
  return result;
}

/**
 * Chiede l'import della wishlist di un account (15e). Rende l'esito invece di
 * alzare: è il router a sapere come dirlo (`ORPCError`), e qui si decide solo se
 * si può.
 *
 * Come per la libreria, un credenziale morto non si sblocca riprovando. Il
 * controllo «già in corso» dice la verità invece di far finta di aver accodato,
 * anche se la coda deduplicherebbe comunque.
 *
 * Nintendo arriva con le voci (`nintendo`), lette dal browser sulla pagina del
 * negozio: il server non ha niente con cui leggerla. Il job le riceve com'è.
 *
 * Xbox legge la lista dell'id salvato sull'account; `xbox.link` lo salva prima,
 * e azzera l'errore del link vecchio.
 */
export async function requestWishlistImport(
  userId: string,
  accountId: string,
  nintendo?: {
    items: { nsuid: string; addedAt: string | null }[];
    hasNextPage: boolean;
  },
  xbox?: { link: string },
) {
  const account = await findStoreAccount(userId, accountId);
  if (!account || account.status === 'unlinked') return 'not_found' as const;
  // L'import da CSV (10) non ha un account del negozio da cui leggerla.
  if (
    account.fromFile ||
    !(wishlistStoreValues as readonly string[]).includes(account.store)
  )
    return 'unsupported' as const;
  if (account.status === 'needs_reauth') return 'needs_reauth' as const;
  if (await isWishlistImportRunning(account.id)) return 'running' as const;

  if (needsBrowserWishlist(account.store)) {
    if (!nintendo) return { reason: 'missing' as const };
    if (nintendo.hasNextPage) return { reason: 'too_long' as const };
    const seen = new Set<string>();
    await enqueueWishlistImport(account.store, {
      storeAccountId: account.id,
      nintendo: nintendo.items.flatMap((item) => {
        if (seen.has(item.nsuid)) return [];
        seen.add(item.nsuid);
        const addedAt = item.addedAt ? new Date(item.addedAt) : null;
        return [
          {
            nsuid: item.nsuid,
            addedAt:
              addedAt && !Number.isNaN(addedAt.getTime())
                ? addedAt.toISOString()
                : null,
          },
        ];
      }),
    });
    return 'queued' as const;
  }

  if (account.store === 'xbox') {
    if (xbox) {
      const wishlistId = parseXboxWishlistLink(xbox.link);
      if (!wishlistId) return { reason: 'invalid_link' as const };
      await db
        .update(schema.storeAccounts)
        .set({ externalWishlistId: wishlistId, wishlistError: null })
        .where(eq(schema.storeAccounts.id, account.id));
    } else if (!account.externalWishlistId) {
      return { reason: 'missing_link' as const };
    }
  }

  await enqueueWishlistImport(account.store, { storeAccountId: account.id });
  return 'queued' as const;
}

/**
 * Cancella la wishlist di un negozio (15e): la lista, le sue voci e le voci da
 * sistemare, e dall'account la data e l'errore dell'ultimo import, così la scheda
 * torna com'era prima del primo. L'account e la libreria non si toccano.
 *
 * Non si cancella mentre l'import gira: lo scriverebbe, e a fine corsa la lista
 * ricomparirebbe. Si reimporta dalla scheda dell'account, e l'aggiornamento
 * automatico non la ricrea: rinfresca soltanto le liste che esistono.
 *
 * Si perdono le scelte fatte sulle voci da sistemare (le nascoste): un nuovo import
 * le riporta come nuove.
 *
 * `not_found` anche per una lista a mano: quelle le cancella `deleteWishlist`.
 */
export async function deleteStoreWishlist(userId: string, listId: string) {
  const [list] = await db
    .select({ storeAccountId: schema.playlists.storeAccountId })
    .from(schema.playlists)
    .where(
      and(
        eq(schema.playlists.id, listId),
        eq(schema.playlists.userId, userId),
        eq(sql`${schema.playlists.kind}::text`, 'store_wishlist'),
      ),
    );
  if (!list?.storeAccountId) return 'not_found' as const;
  const accountId = list.storeAccountId;

  if (await isWishlistImportRunning(accountId)) return 'running' as const;

  await db.transaction(async (tx) => {
    await tx.delete(schema.playlists).where(eq(schema.playlists.id, listId));
    await tx
      .delete(schema.wishlistUnresolved)
      .where(eq(schema.wishlistUnresolved.storeAccountId, accountId));
    await tx
      .update(schema.storeAccounts)
      .set({ wishlistSyncedAt: null, wishlistError: null })
      .where(eq(schema.storeAccounts.id, accountId));
  });
  return 'ok' as const;
}

/**
 * Un account dell'utente, per id.
 *
 * Sempre in AND con lo `userId`: senza, un id indovinato darebbe accesso
 * all'account di un altro — e qui dentro ci sono le credenziali.
 */
export function findStoreAccount(userId: string, accountId: string) {
  return db.query.storeAccounts.findFirst({
    where: and(
      eq(schema.storeAccounts.id, accountId),
      eq(schema.storeAccounts.userId, userId),
    ),
  });
}

/**
 * Scrive il collegamento.
 *
 * Ricollegare **lo stesso account** sovrascrive: è il gesto che rimette in
 * sesto un `needs_reauth`, e riporta a `ok` anche un account scollegato che
 * l'utente ripesca. Collegarne uno **diverso** ne aggiunge uno, che è la ragione
 * per cui la chiave comprende `externalAccountId`.
 *
 * Il prezzo, ed è giusto sia scritto: incollare il profilo Steam sbagliato non
 * si corregge più reincollando quello giusto — si finisce con due account e si
 * scollega quello di troppo.
 *
 * `lastSyncAt` torna nullo perché la libreria di prima non è quella di adesso.
 */
async function upsertAccount(input: {
  userId: string;
  store: Store;
  externalAccountId: string;
  displayName?: string | null;
  label?: string | null;
  credentials?: unknown;
  expiresAt?: Date | null;
  /** Chi ci si aspetta di trovare, su un ricollegamento. */
  expectedExternalAccountId?: string | null;
  /** Vedi `LinkOptions`: assente = resta quella che c'era. */
  playedMinMinutes?: number | null;
}) {
  if (
    input.expectedExternalAccountId &&
    input.expectedExternalAccountId !== input.externalAccountId
  ) {
    throw new StoreAccountMismatchError(input.store);
  }

  const credentials =
    input.credentials === undefined
      ? null
      : encryptCredentials(input.credentials);

  const [row] = await db
    .insert(schema.storeAccounts)
    .values({
      userId: input.userId,
      store: input.store,
      externalAccountId: input.externalAccountId,
      displayName: input.displayName ?? null,
      label: input.label ?? null,
      credentials,
      credentialsExpireAt: input.expiresAt ?? null,
      playedMinMinutes: input.playedMinMinutes ?? null,
      status: 'ok',
    })
    .onConflictDoUpdate({
      target: [
        schema.storeAccounts.userId,
        schema.storeAccounts.store,
        schema.storeAccounts.externalAccountId,
      ],
      set: {
        // Il nome del negozio è decorazione e a volte non si riesce a leggere:
        // un ricollegamento che non lo trova non deve cancellare quello che
        // c'era, o `/account` ripiega sull'ID nudo (il login famiglia di Steam).
        displayName: input.displayName
          ? input.displayName
          : sql`${schema.storeAccounts.displayName}`,
        // L'etichetta è dell'utente, non del negozio: ricollegare non deve
        // cancellargliela. Si sovrascrive solo se ne ha scritta una nuova.
        label: input.label ? input.label : sql`${schema.storeAccounts.label}`,
        // Senza credenziale nuova **si lascia quella che c'è**: l'unico che
        // collega senza è Steam col solo profilo, e se l'account aveva anche il
        // login (9f) un secondo «collega col profilo» non deve buttarlo via. Gli
        // altri negozi ne portano sempre una.
        ...(credentials === null
          ? {}
          : { credentials, credentialsExpireAt: input.expiresAt ?? null }),
        ...(input.playedMinMinutes === undefined
          ? {}
          : { playedMinMinutes: input.playedMinMinutes }),
        status: 'ok',
        lastSyncAt: null,
        updatedAt: new Date(),
      },
    })
    .returning(accountColumns);

  return row!;
}

/**
 * Cosa porta via lo scollegamento, **prima** di portarlo via.
 *
 * Esiste per il dialogo: cancellare i possessi di un account è irreversibile e
 * la sua portata non si vede da fuori — «84 giochi» non dice quanti spariscono
 * dal backlog, perché quelli che stanno anche su GOG restano. E fra quelli che
 * spariscono possono esserci giochi su cui l'utente ha messo un voto o dei tag,
 * che sono roba sua e non del negozio.
 */
export async function unlinkImpact(userId: string, accountId: string) {
  const account = await findStoreAccount(userId, accountId);
  if (!account) return null;

  const orfani = await orphanEntries(accountId);
  const conteggio = await db
    .select({ possessi: sql<number>`count(*)::int` })
    .from(schema.ownerships)
    .where(eq(schema.ownerships.storeAccountId, accountId));

  return {
    // Possessi che questo account ha portato.
    ownerships: conteggio[0]?.possessi ?? 0,
    // Di quelli, i giochi che uscirebbero dal backlog: quelli che stanno solo
    // qui. Gli altri hanno un altro possesso e restano.
    removedEntries: orfani.length,
    // E di questi, quelli su cui l'utente ha messo qualcosa di suo.
    withPersonalData: orfani.filter((row) => row.personale).length,
    // E quelli nascosti: se ne andrebbero senza che l'utente li veda in lista.
    hiddenEntries: orfani.filter((row) => row.nascosto).length,
  };
}

/**
 * Le righe di backlog che resterebbero **senza nessun possesso** togliendo
 * quelli di questo account.
 *
 * `is distinct from` e non `<>`: gli altri possessi possono avere l'account
 * nullo (inseriti a mano, o importati prima che gli account fossero più d'uno),
 * e con `<>` un NULL non è né uguale né diverso — quelle righe sparirebbero dal
 * conteggio e verrebbero cancellate pur avendo ancora un possesso valido.
 */
function orphanEntries(accountId: string) {
  return db
    .select({
      id: schema.backlog.id,
      nascosto: sql<boolean>`${schema.backlog.hiddenAt} is not null`,
      personale: hasPersonalData,
    })
    .from(schema.backlog)
    .where(
      and(
        sql`exists (
          select 1 from ${schema.ownerships}
           where ${schema.ownerships.backlogId} = ${schema.backlog.id}
             and ${schema.ownerships.storeAccountId} = ${accountId}
        )`,
        sql`not exists (
          select 1 from ${schema.ownerships}
           where ${schema.ownerships.backlogId} = ${schema.backlog.id}
             and ${schema.ownerships.storeAccountId} is distinct from ${accountId}
        )`,
      ),
    );
}

/**
 * Scollega un account, in uno dei due modi che l'utente ha scelto.
 *
 * **`keep`** — i giochi restano suoi, come se li avesse inseriti a mano. La riga
 * dell'account **non si cancella**: diventa `unlinked` e perde le credenziali.
 * Sopravvive perché i possessi puntano a lei, ed è l'unica cosa che ancora
 * ricordi da quale dei due account Amazon veniva un gioco. Cancellarla e mettere
 * a nullo i possessi vorrebbe dire ricreare esattamente il buco che gli account
 * multipli sono venuti a chiudere.
 *
 * **`purge`** — i possessi di questo account se ne vanno, e con loro le righe di
 * backlog che restano senza nessun possesso: voto, note e tag compresi. È roba
 * dell'utente e la butta l'utente, che l'ha chiesto sapendo quanta ce n'era —
 * gliel'ha detto `unlinkImpact`. Qui la riga dell'account si cancella davvero:
 * non è rimasto niente che debba ricordarsene.
 *
 * In entrambi i casi gli scarti se ne vanno: senza l'account collegato sono voci
 * di una libreria che non sappiamo più leggere. Nel ramo `purge` li porta via il
 * `cascade`, nel ramo `keep` vanno tolti a mano. Lo stesso vale per la **wishlist
 * del negozio** (15e), la sua lista e le sue voci non riconosciute: una lista di
 * negozio non si cancella da sé, quindi senza questo resterebbe, orfana e
 * immutabile, legata a un account che non si può più leggere.
 *
 * E in nessuno dei due casi si tocca `games`: la scheda del gioco, i suoi
 * metadata e la mappatura in `external_ids` restano nel catalogo condiviso. Il
 * prossimo utente che importa quel gioco non deve ripagarne l'enrichment perché
 * qualcun altro ha scollegato un account.
 */
export async function unlinkStoreAccount(
  userId: string,
  accountId: string,
  mode: 'keep' | 'purge',
) {
  const account = await findStoreAccount(userId, accountId);
  if (!account) return null;

  if (mode === 'keep') {
    return db.transaction(async (tx) => {
      await tx
        .delete(schema.unresolvedImports)
        .where(eq(schema.unresolvedImports.storeAccountId, accountId));
      // Le voci della lista se ne vanno con lei (cascade).
      await tx
        .delete(schema.playlists)
        .where(eq(schema.playlists.storeAccountId, accountId));
      await tx
        .delete(schema.wishlistUnresolved)
        .where(eq(schema.wishlistUnresolved.storeAccountId, accountId));

      const [row] = await tx
        .update(schema.storeAccounts)
        .set({
          status: 'unlinked',
          // Le credenziali se ne vanno subito: la riga sopravvive per dire da
          // dove veniva un gioco, non per tenere un token che nessuno rinnoverà
          // più.
          credentials: null,
          credentialsExpireAt: null,
          updatedAt: new Date(),
        })
        .where(eq(schema.storeAccounts.id, accountId))
        .returning({ id: schema.storeAccounts.id });

      return row!;
    });
  }

  return db.transaction(async (tx) => {
    // Prima si guarda chi resterebbe orfano, perché subito dopo i possessi non
    // ci sono più e la domanda non si può più fare.
    const orfani = await orphanEntries(accountId);

    await tx
      .delete(schema.ownerships)
      .where(eq(schema.ownerships.storeAccountId, accountId));

    if (orfani.length > 0) {
      await tx.delete(schema.backlog).where(
        and(
          eq(schema.backlog.userId, userId),
          inArray(
            schema.backlog.id,
            orfani.map((row) => row.id),
          ),
        ),
      );
    }

    const [row] = await tx
      .delete(schema.storeAccounts)
      .where(eq(schema.storeAccounts.id, accountId))
      .returning({ id: schema.storeAccounts.id });

    return row!;
  });
}

// --- Steam: il profilo pubblico, o il login ---
//
// Due modi di collegare **la stessa riga**: chi incolla il profilo non ha una
// credenziale (la libreria si legge con la chiave dell'applicazione), chi fa il
// login col QR ne ha una e porta con sé la famiglia. La chiave è lo SteamID64, lo
// stesso nei due casi, quindi fare l'uno dopo l'altro aggiorna la riga invece di
// aggiungerne una.

/**
 * Collega Steam a partire da quello che l'utente ha incollato.
 *
 * Non tocca la credenziale se l'account ne ha una: vedi `upsertAccount`.
 *
 * Accetta l'URL del profilo, lo SteamID64 nudo o il solo nome scelto: sono le
 * tre forme che uno ha davvero sotto mano, perché lo SteamID su Steam non è in
 * vista da nessuna parte. È la stessa idea con cui il 9a accetta l'URL intero di
 * atterraggio degli altri negozi invece del codice estratto.
 */
export async function linkSteamAccount(
  userId: string,
  profile: string,
  options: LinkOptions = {},
) {
  const steamId = await resolveSteamId(profile);

  // **Si legge la libreria subito, prima di collegare.** Col solo profilo la
  // libreria si legge con la chiave dell'applicazione, e a profilo privato Steam
  // risponde vuoto: l'import fallirebbe dopo, in un job, e un import fallito non
  // arriva alla schermata — la scheda tornerebbe a «importata X fa» senza dire
  // niente. Così l'errore arriva a chi sta collegando, mentre ha ancora il
  // dialogo aperto e il bottone «Accedi con Steam» a portata di mano.
  //
  // Non serve se l'account ha già il login: la libreria si legge col token, e a
  // profilo privato va benissimo. Non vede un profilo che diventa privato
  // **dopo** il collegamento: lì il guasto resta silenzioso, ed è raro.
  const conLogin = await db.query.storeAccounts.findFirst({
    columns: { id: true },
    where: and(
      eq(schema.storeAccounts.userId, userId),
      eq(schema.storeAccounts.store, 'steam'),
      eq(schema.storeAccounts.externalAccountId, steamId),
      sql`${schema.storeAccounts.credentials} is not null`,
    ),
  });
  if (!conLogin) await fetchSteamLibrary(steamId);

  return upsertAccount({
    userId,
    store: 'steam',
    externalAccountId: steamId,
    // Il nome che si è dato: senza, `/account` mostrerebbe uno SteamID64 nudo.
    // Costa una richiesta con la nostra chiave e non fallisce mai in modo
    // rumoroso — al massimo rende null e si ripiega sull'id, come prima.
    displayName: await fetchSteamPersonaName(steamId),
    label: options.label,
    expectedExternalAccountId: options.relinking?.externalAccountId,
    playedMinMinutes: options.playedMinMinutes,
  });
}

/**
 * Collega Steam dopo il login col QR: la riga dello SteamID64 prende la
 * credenziale.
 *
 * Su un account che c'era col solo profilo è la stessa riga, con la credenziale
 * in più; su uno nuovo, una riga nuova. Su un ricollegamento si controlla che il
 * login sia stato fatto **con quell'account**: l'app Steam sul telefono può
 * essere collegata a un altro, e senza il controllo se ne aggiornerebbe in
 * silenzio uno diverso.
 */
export async function linkSteamLogin(
  userId: string,
  login: SteamLogin,
  options: LinkOptions = {},
) {
  return upsertAccount({
    userId,
    store: 'steam',
    externalAccountId: login.steamId,
    displayName: await fetchSteamPersonaName(login.steamId),
    label: options.label,
    credentials: login.credentials,
    expiresAt: new Date(login.credentials.expiresAt),
    expectedExternalAccountId: options.relinking?.externalAccountId,
    playedMinMinutes: options.playedMinMinutes,
  });
}

/**
 * Collega Steam dal token web incollato: la famiglia, **senza una sessione sul
 * nostro conto su Steam**.
 *
 * Lo SteamID64 viene dal token stesso (`sub`), quindi non serve una richiesta per
 * sapere di chi è, e un ricollegamento controlla che sia l'account atteso come
 * per il QR. Il token **sostituisce** il login che c'era: scegliere l'altro modo
 * è una scelta, e tenere un refresh token che l'utente non vuole più sarebbe una
 * sessione aperta su Steam di cui nessuno si ricorda.
 */
export async function linkSteamWebToken(
  userId: string,
  pasted: string,
  options: LinkOptions = {},
) {
  const { steamId, credentials } = parseSteamWebToken(pasted);

  return upsertAccount({
    userId,
    store: 'steam',
    externalAccountId: steamId,
    displayName: await fetchSteamPersonaName(steamId),
    label: options.label,
    credentials,
    expiresAt: new Date(credentials.expiresAt),
    expectedExternalAccountId: options.relinking?.externalAccountId,
    playedMinMinutes: options.playedMinMinutes,
  });
}

/**
 * L'access token Steam da usare adesso, o nulla se non ce n'è uno valido.
 *
 * Col QR rinnova da sé (`storeAccessToken`). Col token web **non può**: scaduto,
 * rende `null` e l'import continua dal profilo senza toccare la famiglia. Non è
 * `needs_reauth`: l'account sta benissimo, ha solo bisogno di un token nuovo
 * quando l'utente vuole la famiglia aggiornata.
 */
export async function steamAccessToken(
  account: StoreAccountRow,
): Promise<{ accessToken: string | null; renewable: boolean }> {
  if (!account.credentials) {
    throw new Error('Nessun account steam collegato');
  }

  let credentials: SteamStoredCredentials;
  try {
    credentials = decryptCredentials<SteamStoredCredentials>(
      account.credentials,
    );
  } catch {
    return requireReauth(account);
  }

  if (hasRefreshToken(credentials)) {
    return { accessToken: await storeAccessToken(account), renewable: true };
  }
  return {
    accessToken:
      credentials.expiresAt > Date.now() ? credentials.accessToken : null,
    renewable: false,
  };
}

// --- GOG: refresh token cifrato ---

export class GogCodeError extends Error {
  constructor() {
    super(
      "Non trovo il codice: incolla l'indirizzo intero della pagina su cui sei atterrato",
    );
    this.name = 'GogCodeError';
  }
}

/**
 * Collega GOG dal codice di autorizzazione.
 *
 * `pasted` è quello che l'utente ha copiato dalla barra degli indirizzi dopo il
 * login — l'URL intero o il solo codice. Non può essere un redirect verso di
 * noi: GOG accetta solo i propri, e questo l'abbiamo verificato, non supposto
 * (vedi `external/gog.ts`).
 */
export async function linkGogAccount(
  userId: string,
  pasted: string,
  options: LinkOptions = {},
) {
  const code = parseGogAuthCode(pasted);
  if (!code) throw new GogCodeError();

  const credentials = await exchangeGogCode(code);

  return upsertAccount({
    userId,
    store: 'gog',
    externalAccountId: credentials.userId,
    // Lo scambio del token dà solo l'id, che a un umano non dice niente: il nome
    // sta su `userData.json` e costa una richiesta in più. L'id resta quello del
    // token — vedi l'avvertenza su `fetchGogUsername`.
    displayName: await fetchGogUsername(credentials.accessToken),
    credentials,
    expiresAt: new Date(credentials.expiresAt),
    label: options.label,
    expectedExternalAccountId: options.relinking?.externalAccountId,
  });
}

// --- Epic: stesso modello di GOG ---

export class EpicCodeError extends Error {
  constructor() {
    super(
      'Non trovo il codice: incolla il JSON che vedi a schermo, o il solo valore di authorizationCode',
    );
    this.name = 'EpicCodeError';
  }
}

/**
 * Collega Epic dal codice di autorizzazione.
 *
 * Epic, al contrario di GOG, dà un nome leggibile insieme al token: è quello
 * che `/account` mostra, invece dell'id dell'account che non dice niente.
 */
export async function linkEpicAccount(
  userId: string,
  pasted: string,
  options: LinkOptions = {},
) {
  const code = parseEpicAuthCode(pasted);
  if (!code) throw new EpicCodeError();

  const credentials = await exchangeEpicCode(code);

  return upsertAccount({
    userId,
    store: 'epic',
    externalAccountId: credentials.accountId,
    displayName: credentials.displayName,
    credentials,
    expiresAt: new Date(credentials.expiresAt),
    label: options.label,
    expectedExternalAccountId: options.relinking?.externalAccountId,
  });
}

// --- Amazon: registrazione di un dispositivo ---

export class AmazonCodeError extends Error {
  constructor() {
    super(
      "Non trovo il codice: incolla l'indirizzo intero della pagina Amazon su cui sei atterrato",
    );
    this.name = 'AmazonCodeError';
  }
}

/**
 * Collega Amazon.
 *
 * È il negozio per cui l'etichetta esiste: `customer_info` rende il **nome di
 * battesimo**, quindi due account della stessa persona arrivano con lo stesso
 * `displayName` e nessun dato dell'API li separa. Misurato su due account veri.
 */
export async function linkAmazonAccount(
  userId: string,
  pasted: string,
  options: LinkOptions = {},
) {
  const code = parseAmazonAuthCode(pasted);
  if (!code) throw new AmazonCodeError();

  // Il serial con cui è stato composto il link di login: senza lo stesso, il
  // verifier non combacia e Amazon rifiuta il codice. Mancarlo è un errore del
  // client, non dell'utente.
  const serial = options.state;
  if (!serial || !isAmazonSerial(serial)) {
    throw new Error('Amazon: manca il serial reso da loginUrl');
  }

  const credentials = await registerAmazonDevice(userId, serial, code);

  return upsertAccount({
    userId,
    store: 'amazon',
    externalAccountId: credentials.accountId,
    displayName: credentials.displayName,
    credentials,
    expiresAt: null,
    label: options.label,
    expectedExternalAccountId: options.relinking?.externalAccountId,
  });
}

// --- PSN: l'npsso, che è un cookie e non un codice ---

export class PsnNpssoError extends Error {
  constructor() {
    super(
      "Non trovo l'npsso: incolla la risposta della pagina ssocookie, o il solo valore",
    );
    this.name = 'PsnNpssoError';
  }
}

/**
 * Collega PSN.
 *
 * È l'unico negozio in cui quello che l'utente incolla **non è un codice di
 * autorizzazione**: il `redirect_uri` di Sony è uno schema custom Android, e da
 * uno schema custom non si atterra su nessuna pagina da cui copiare qualcosa.
 * Si incolla invece l'npsso, cioè il cookie di sessione del sito, che sta in
 * chiaro su una pagina normale — ed è esattamente il gesto che Playnite chiede,
 * fino ad accettare tanto il JSON intero quanto il solo valore.
 *
 * Il giro dal codice al token lo fa poi il server, in due passi invisibili
 * all'utente. Da qui in avanti è un OAuth come gli altri, con una differenza
 * che si sentirà: il refresh token dura **dieci giorni**, non due mesi.
 *
 * Il nome leggibile arriva insieme al token, dentro l'`id_token`: nessuna
 * richiesta in più, e il profilo si interroga solo se quella claim mancasse.
 */
export async function linkPsnAccount(
  userId: string,
  pasted: string,
  options: LinkOptions = {},
) {
  const npsso = parseNpsso(pasted);
  if (!npsso) throw new PsnNpssoError();

  const credentials = await exchangePsnCode(await exchangeNpssoForCode(npsso));

  return upsertAccount({
    userId,
    store: 'psn',
    // L'`accountId` numerico e non l'`onlineId`: il PSN ID si può cambiare, e
    // un utente che si rinomina si ritroverebbe due account collegati con i
    // possessi appesi a quello vecchio. Verificato che la claim sia davvero
    // l'account: il profilo chiesto con quell'id rende lo stesso PSN ID.
    externalAccountId: credentials.accountId,
    displayName:
      credentials.onlineId ??
      (await fetchPsnProfile(credentials.accessToken, credentials.accountId))
        ?.onlineId ??
      null,
    credentials,
    expiresAt: new Date(credentials.expiresAt),
    label: options.label,
    expectedExternalAccountId: options.relinking?.externalAccountId,
    playedMinMinutes: options.playedMinMinutes,
  });
}

// --- Nintendo: il codice sta nell'indirizzo di un pulsante che non si apre ---

export class NintendoCodeError extends Error {
  constructor() {
    super(
      "Non trovo il codice: sulla pagina «Link an account» fai clic destro su «Select this account», scegli «Copia indirizzo del link» e incolla qui l'indirizzo intero",
    );
    this.name = 'NintendoCodeError';
  }
}

/**
 * Collega Nintendo.
 *
 * Il login lo fa l'utente nel suo browser; il pulsante finale punta a uno
 * schema `npf…://` che nessun browser apre, e **cliccarlo non fa niente**. Si
 * incolla quindi l'indirizzo del link, intero, come per GOG e Amazon.
 *
 * Il verifier PKCE si ricalcola da `userId` e dallo `state` che sta
 * nell'indirizzo incollato: nessun `options.state` da riportare dal client, e
 * la mutazione non sa chi le ha portato il codice — il mobile potrà prenderlo
 * da una `WebView` senza toccare questo.
 *
 * L'account è l'id numerico (`sub` dell'`id_token`) e non il nickname, che
 * Nintendo lascia cambiare: il nickname è solo la decorazione, e viene dal
 * profilo se risponde.
 */
export async function linkNintendoAccount(
  userId: string,
  pasted: string,
  options: LinkOptions = {},
) {
  const parsed = parseNintendoAuthCode(pasted);
  if (!parsed) throw new NintendoCodeError();

  const exchanged = await exchangeNintendoCode(
    userId,
    parsed.code,
    parsed.state,
  );

  // Il profilo dà il paese (che il GraphQL vuole) e il nickname. È un tentativo:
  // se non risponde si collega lo stesso, e l'import salta le Virtual Game Cards
  // dicendolo. La claim dell'`id_token`, se c'era, vince.
  const profile = await fetchNintendoProfile(exchanged.accessToken);
  const credentials: NintendoCredentials = {
    ...exchanged,
    country: exchanged.country ?? profile?.country ?? null,
  };

  return upsertAccount({
    userId,
    store: 'nintendo',
    externalAccountId: credentials.accountId,
    displayName: profile?.nickname ?? null,
    credentials,
    expiresAt: new Date(credentials.expiresAt),
    label: options.label,
    expectedExternalAccountId: options.relinking?.externalAccountId,
    playedMinMinutes: options.playedMinMinutes,
  });
}

// --- EA: un token da quattro ore, per un import solo ---

export class EaTokenError extends Error {
  constructor(readonly notLoggedIn = false) {
    super(
      notLoggedIn
        ? 'EA dice che non sei entrato: entra su ea.com nel browser, poi riapri la pagina del token e incolla di nuovo'
        : 'Non trovo il token: incolla il JSON intero che vedi a schermo, quello con access_token',
    );
    this.name = 'EaTokenError';
  }
}

/**
 * Collega EA dal JSON di `connect/auth`, e con quello lo importa.
 *
 * Non è un collegamento come gli altri: il token dura quattro ore e non si
 * rinnova (vedi `external/ea.ts`). Si salva cifrato solo perché il job che parte
 * subito dopo lo trovi, **senza passare da Redis**, e l'import lo cancella appena
 * ha finito. Reimportare è rifare questo, sulla stessa riga: l'account resta,
 * `pd` lo riconosce, e il ricollegamento controlla che sia lo stesso.
 */
export async function linkEaAccount(
  userId: string,
  pasted: string,
  options: LinkOptions = {},
) {
  const token = parseEaToken(pasted);
  if (token === 'not_logged_in') throw new EaTokenError(true);
  if (!token) throw new EaTokenError();

  const identity = await fetchEaIdentity(token.accessToken);
  const credentials: EaToken = token;

  return upsertAccount({
    userId,
    store: 'ea',
    externalAccountId: identity.accountId,
    displayName: identity.displayName,
    credentials,
    expiresAt: new Date(token.expiresAt),
    label: options.label,
    expectedExternalAccountId: options.relinking?.externalAccountId,
    playedMinMinutes: options.playedMinMinutes,
  });
}

/**
 * Un access token Amazon valido, più il serial che serve agli entitlement.
 *
 * Non passa da `storeAccessToken` perché Amazon rinnova in modo suo: rende solo
 * l'access token, e refresh token e serial vanno riportati dentro dal
 * credenziale salvato. Fondere i due casi avrebbe voluto dire un ramo dentro la
 * funzione condivisa, che è il modo in cui le funzioni condivise smettono di
 * esserlo.
 */
export async function amazonAccess(account: StoreAccountRow) {
  if (!account.credentials) throw new Error('Nessun account amazon collegato');
  if (account.status !== 'ok') {
    throw new StoreReauthRequiredError('amazon');
  }

  let credentials: AmazonCredentials;
  try {
    credentials = decryptCredentials<AmazonCredentials>(account.credentials);
  } catch {
    return requireReauth(account);
  }

  if (credentials.expiresAt > Date.now()) {
    return { accessToken: credentials.accessToken, serial: credentials.serial };
  }

  let rinnovato;
  try {
    rinnovato = await refreshAmazonTokens(credentials.refreshToken);
  } catch (error) {
    if (error instanceof AmazonAuthError) return requireReauth(account);
    throw error;
  }

  const aggiornato: AmazonCredentials = {
    ...credentials,
    accessToken: rinnovato.accessToken,
    expiresAt: rinnovato.expiresAt,
  };

  await db
    .update(schema.storeAccounts)
    .set({
      credentials: encryptCredentials(aggiornato),
      credentialsExpireAt: new Date(aggiornato.expiresAt),
      updatedAt: new Date(),
    })
    .where(eq(schema.storeAccounts.id, account.id));

  return { accessToken: aggiornato.accessToken, serial: aggiornato.serial };
}

/**
 * Dove mandare l'utente a fare il login, per i negozi che ne hanno uno, e il
 * valore che deve tornare indietro con `link`.
 *
 * Lo `state` esiste per Amazon, che deve decidere il serial del dispositivo
 * **prima** del login e ritrovarlo dopo (vedi `external/amazon.ts`). Gli altri
 * rendono null. Steam non passa da un indirizzo: il login col QR è una sessione che
 * il server tiene aperta (`steam-login.ts`), e col solo profilo si incolla il
 * proprio, che è pubblico.
 *
 * Su un ricollegamento si passa l'account, e Amazon riusa il suo serial: senza,
 * ogni ricollegamento lascerebbe un «AGSLauncher» in più fra i dispositivi
 * dell'account Amazon.
 */
export function storeLoginUrl(
  userId: string,
  store: LinkableStore,
  relinking?: StoreAccountRow | null,
): { url: string | null; state: string | null } {
  switch (store) {
    case 'gog':
      return { url: gogLoginUrl(), state: null };
    case 'epic':
      return { url: epicLoginUrl(), state: null };
    case 'amazon': {
      const serial =
        (relinking && storedAmazonSerial(relinking)) ?? newAmazonSerial();
      return { url: amazonLoginUrl(userId, serial), state: serial };
    }
    case 'psn':
      // Non un login ma la pagina che rende l'npsso: se l'utente non è ancora
      // entrato su playstation.com la trova vuota, e a dirglielo è il testo del
      // modulo. Un login vero non c'è da aprire — è già suo, nel browser.
      return { url: SSO_COOKIE_URL, state: null };
    case 'nintendo':
      // Lo `state` è dentro l'indirizzo, e torna dentro quello incollato: il
      // client non deve riportarlo (vedi `linkNintendoAccount`).
      return { url: nintendoLoginUrl(userId, newNintendoState()), state: null };
    case 'ea':
      // Non un login: la pagina che, col browser già entrato su ea.com, mostra
      // il token. Che bisogna entrare prima lo dice il testo del modulo.
      return { url: EA_TOKEN_URL, state: null };
    default:
      return { url: null, state: null };
  }
}

/**
 * Il serial del dispositivo di un account Amazon già collegato.
 *
 * Null se non c'è più niente da leggere — un account scollegato ha perso le
 * credenziali, uno con la chiave ruotata non le sa più aprire — e allora il
 * ricollegamento registra un dispositivo nuovo, che è l'unica cosa possibile.
 */
function storedAmazonSerial(account: StoreAccountRow): string | null {
  if (account.store !== 'amazon' || !account.credentials) return null;
  try {
    const { serial } = decryptCredentials<AmazonCredentials>(
      account.credentials,
    );
    return isAmazonSerial(serial) ? serial : null;
  } catch {
    return null;
  }
}

/**
 * Collega un negozio da quello che l'utente ha incollato.
 *
 * L'unico punto in cui un negozio diventa una funzione, come `enrichers` nel
 * worker: il router non sa quali negozi esistano, sa che ce n'è uno da
 * collegare. Aggiungere Epic sarà aggiungere una riga qui.
 */
export function linkStore(
  userId: string,
  store: LinkableStore,
  value: string,
  options: LinkOptions = {},
) {
  switch (store) {
    case 'steam':
      return linkSteamAccount(userId, value, options);
    case 'gog':
      return linkGogAccount(userId, value, options);
    case 'epic':
      return linkEpicAccount(userId, value, options);
    case 'amazon':
      return linkAmazonAccount(userId, value, options);
    case 'psn':
      return linkPsnAccount(userId, value, options);
    case 'nintendo':
      return linkNintendoAccount(userId, value, options);
    case 'ea':
      return linkEaAccount(userId, value, options);
    case 'xbox':
      // Col codice da confermare, non con un valore: `xbox-login.ts`. Il
      // router lo dice prima di arrivare qui.
      throw new Error('Xbox si collega col device code');
  }
}

/**
 * Rinomina un account.
 *
 * Serve **anche** per gli account già collegati: se l'etichetta si potesse
 * scrivere solo al collegamento, chi ha già due Amazon in tabella dovrebbe
 * scollegarne uno e rifarlo da capo per poterli distinguere — cioè rifare il
 * giro dal browser per un campo di testo.
 *
 * Stringa vuota o soli spazi la tolgono: cancellare l'etichetta è un gesto
 * legittimo, e non merita una mutazione sua.
 */
export async function renameStoreAccount(
  userId: string,
  accountId: string,
  label: string | null,
) {
  const pulita = label?.trim();

  const [row] = await db
    .update(schema.storeAccounts)
    .set({ label: pulita ? pulita : null, updatedAt: new Date() })
    .where(
      and(
        eq(schema.storeAccounts.id, accountId),
        eq(schema.storeAccounts.userId, userId),
      ),
    )
    .returning(accountColumns);

  return row;
}

/**
 * Accende o spegne l'aggiornamento automatico di un account.
 *
 * Non tocca l'import manuale: «Aggiorna» resta lì. E non tocca lo stato: un
 * account spento non è scollegato, i suoi giochi e il suo credenziale restano
 * dove sono.
 */
export async function setStoreAccountAutoSync(
  userId: string,
  accountId: string,
  autoSync: boolean,
) {
  const [row] = await db
    .update(schema.storeAccounts)
    .set({ autoSync, updatedAt: new Date() })
    .where(
      and(
        eq(schema.storeAccounts.id, accountId),
        eq(schema.storeAccounts.userId, userId),
      ),
    )
    .returning(accountColumns);

  return row;
}

/**
 * Accende o spegne l'aggiornamento automatico di tutti gli account dell'utente:
 * l'interruttore generale di Librerie. Dopo, ognuno si cambia per conto suo.
 */
export async function setAllStoreAccountsAutoSync(
  userId: string,
  autoSync: boolean,
) {
  await db
    .update(schema.storeAccounts)
    .set({ autoSync, updatedAt: new Date() })
    .where(eq(schema.storeAccounts.userId, userId));
}

/**
 * Marca il collegamento come da rifare, e lo dice a chi ha chiamato.
 *
 * Esportata perché il credenziale può morire in due momenti diversi: al rinnovo,
 * qui sotto, ma anche **a metà import**, se il negozio revoca un token che un
 * istante prima era valido. Se quel secondo caso alzasse senza passare da qui,
 * l'utente vedrebbe un account «ok» che ha semplicemente smesso di aggiornarsi.
 */
export async function requireReauth(
  account: Pick<StoreAccountRow, 'id' | 'store'>,
): Promise<never> {
  await db
    .update(schema.storeAccounts)
    .set({ status: 'needs_reauth', updatedAt: new Date() })
    .where(eq(schema.storeAccounts.id, account.id));
  throw new StoreReauthRequiredError(account.store);
}

/**
 * Come si rinnova il credenziale, per i negozi che ne hanno uno.
 *
 * Estratta quando i negozi OAuth sono diventati due, non prima: con GOG da solo
 * sarebbe stata un'astrazione disegnata su un caso e mezzo. Ciò che varia è
 * esattamente questo — chi chiede il rinnovo, e come si riconosce un rifiuto
 * definitivo da una rete che cade.
 *
 * Steam c'è solo per chi ha fatto il login (9f): chi ha incollato il profilo non
 * ha credenziale, e il suo import non passa da qui.
 */
const OAUTH_STORES = {
  gog: { refresh: refreshGogTokens, AuthError: GogAuthError },
  epic: { refresh: refreshEpicTokens, AuthError: EpicAuthError },
  psn: { refresh: refreshPsnTokens, AuthError: PsnAuthError },
  // Il «refresh token» è il session token, che non ruota: il rinnovo rende un
  // access token nuovo e lo stesso session token.
  nintendo: { refresh: refreshNintendoTokens, AuthError: NintendoAuthError },
  steam: { refresh: refreshSteamTokens, AuthError: SteamAuthError },
  // Il refresh token **ruota** (misurato il 19/10/2026), come GOG ed Epic.
  xbox: { refresh: refreshXboxTokens, AuthError: XboxAuthError },
} as const;

// Amazon **non è qui** e non è una dimenticanza: il suo rinnovo non ruota il
// refresh token e non rende un credenziale completo — rende un solo access
// token, e il resto (refresh token e serial del dispositivo) va riportato
// dentro da chi chiama. Ha il suo `amazonAccess` qui sotto.

type OAuthStore = keyof typeof OAUTH_STORES;

const isOAuthStore = (store: Store): store is OAuthStore =>
  store in OAUTH_STORES;

/** La forma minima che ogni credenziale OAuth condivide. */
type OAuthCredentials = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
};

/**
 * Un access token valido per un negozio, rinnovandolo se serve.
 *
 * È il pezzo che rende il copia-incolla **un gesto solo**: l'access token dura
 * poco — un'ora su GOG e su PSN, otto ore su Epic — il refresh token no, e
 * l'utente non deve accorgersi di niente.
 *
 * Su PSN «no» dura però **dieci giorni**, misurati: passati quelli il rinnovo
 * fallisce, l'account va in `needs_reauth` e l'utente deve tornare a prendersi
 * un npsso. `credentialsExpireAt` non lo dice — quella colonna è la scadenza
 * dell'access token, la stessa cosa per tutti i negozi — quindi oggi la brutta
 * notizia arriva quando arriva, e non prima.
 *
 * Il token nuovo si riscrive **subito, prima di usarlo**: entrambi i negozi
 * rendono un refresh token diverso a ogni rinnovo e quello vecchio smette di
 * valere. Tenerlo in memoria e salvarlo a fine import vorrebbe dire che un
 * import fallito a metà lascia in tabella un credenziale già morto, e l'utente
 * dovrebbe ricollegare per colpa di una rete andata giù.
 */
export async function storeAccessToken(
  account: StoreAccountRow,
): Promise<string> {
  const store = account.store;
  if (!isOAuthStore(store)) {
    throw new Error(`Il negozio ${store} non ha un credenziale da rinnovare`);
  }
  if (!account.credentials) {
    throw new Error(`Nessun account ${store} collegato`);
  }
  if (account.status !== 'ok') {
    throw new StoreReauthRequiredError(store);
  }

  let credentials: OAuthCredentials;
  try {
    credentials = decryptCredentials<OAuthCredentials>(account.credentials);
  } catch {
    // Chiave ruotata, o byte corrotti: il credenziale non è recuperabile e
    // l'unica uscita onesta è chiedere di ricollegare.
    return requireReauth(account);
  }

  if (credentials.expiresAt > Date.now()) return credentials.accessToken;

  const { refresh, AuthError } = OAUTH_STORES[store];

  let rinnovato: OAuthCredentials;
  try {
    rinnovato = await refresh(credentials.refreshToken);
  } catch (error) {
    // Solo un rifiuto del negozio è definitivo. Una rete che cade o un 500 sono
    // temporanei, e lì il job deve riprovare invece di mandare l'utente a
    // ricollegare un account che sta benissimo.
    if (error instanceof AuthError) return requireReauth(account);
    throw error;
  }

  await db
    .update(schema.storeAccounts)
    .set({
      // Il rinnovo **si sovrappone** al credenziale, non lo sostituisce: ciò che
      // il negozio non rende resta com'era. Per i negozi di prima non cambia
      // niente (rendono tutto). Per Nintendo è il punto: il paese si prende al
      // collegamento, dal profilo, e il rinnovo non lo conosce.
      credentials: encryptCredentials({ ...credentials, ...rinnovato }),
      credentialsExpireAt: new Date(rinnovato.expiresAt),
      updatedAt: new Date(),
    })
    .where(eq(schema.storeAccounts.id, account.id));

  return rinnovato.accessToken;
}

/**
 * Il credenziale Nintendo **già rinnovato**: access token, `id_token` e paese.
 *
 * `storeAccessToken` rende solo l'access token, e l'import delle Virtual Game
 * Cards vuole l'`id_token` che lo accompagna. Dopo il rinnovo si rilegge la riga,
 * perché `account.credentials` è quella di prima. Se l'access token era ancora
 * valido il credenziale in tabella è già buono, e `idToken` ha la stessa scadenza.
 */
export async function nintendoCredentials(
  account: StoreAccountRow,
): Promise<NintendoCredentials> {
  await storeAccessToken(account);

  const row = await db.query.storeAccounts.findFirst({
    where: eq(schema.storeAccounts.id, account.id),
    columns: { credentials: true },
  });
  if (!row?.credentials) throw new Error('Nessun account nintendo collegato');

  try {
    return decryptCredentials<NintendoCredentials>(row.credentials);
  } catch {
    return requireReauth(account);
  }
}

// --- Xbox: il device code, e le scelte dell'utente nel credenziale ---

/**
 * Le scelte fatte collegando Xbox (9e): su quali piattaforme gioca, se il Game
 * Pass è attivo, e da quanti minuti un gioco del Game Pass conta. Stanno **nel
 * credenziale**, come il paese di Nintendo: le legge solo l'import, e il rinnovo
 * si sovrappone senza toccarle (vedi `storeAccessToken`). Si cambiano con
 * `updateXboxSettings`.
 */
export type XboxSettings = {
  platforms: XboxPlatform[];
  /** No → i giochi del Game Pass e i Gold nascono `played` (punto 5 del piano). */
  gamePassActive: boolean;
  /**
   * Col Game Pass non attivo, un gioco del Game Pass o un Gold entra solo con
   * almeno tanti minuti. 0 = tutti quelli avviati, anche senza minuti. Ed è
   * la soglia «conta come giocato» di tutti i giochi dell'account
   * (plans/soglia-giocato.md), che su Xbox non sta nella colonna.
   */
  minMinutes: number;
};

/**
 * `minMinutes` manca sui credenziali scritti prima della soglia
 * (21/10/2026): lì vale `PLAYED_DEFAULT_MIN_MINUTES`, vedi `readXboxSettings`.
 */
export type XboxStoredCredentials = XboxCredentials &
  Omit<XboxSettings, 'minMinutes'> & { minMinutes?: number };

/** Le scelte di un credenziale Xbox, con la soglia di chi non ce l'ha. */
export function readXboxSettings(stored: XboxStoredCredentials): XboxSettings {
  return {
    platforms: stored.platforms,
    gamePassActive: stored.gamePassActive,
    minMinutes: stored.minMinutes ?? PLAYED_DEFAULT_MIN_MINUTES,
  };
}

/**
 * Collega Xbox dopo il device code. L'account è lo xuid, stabile; il gamertag,
 * che si può cambiare, è solo il nome leggibile. Su un ricollegamento il login
 * dev'essere dello stesso account, come per il QR di Steam.
 */
export function linkXboxLogin(
  userId: string,
  login: { credentials: XboxCredentials; session: XboxSession },
  settings: XboxSettings,
  options: LinkOptions = {},
) {
  const credentials: XboxStoredCredentials = {
    ...login.credentials,
    ...settings,
  };
  return upsertAccount({
    userId,
    store: 'xbox',
    externalAccountId: login.session.xuid,
    displayName: login.session.gamertag,
    label: options.label,
    credentials,
    expiresAt: new Date(credentials.expiresAt),
    expectedExternalAccountId: options.relinking?.externalAccountId,
  });
}

/**
 * Il credenziale Xbox **già rinnovato**, con le scelte dell'utente: come
 * `nintendoCredentials`, si rilegge la riga dopo il rinnovo.
 */
export async function xboxCredentials(
  account: StoreAccountRow,
): Promise<XboxStoredCredentials> {
  await storeAccessToken(account);

  const row = await db.query.storeAccounts.findFirst({
    where: eq(schema.storeAccounts.id, account.id),
    columns: { credentials: true },
  });
  if (!row?.credentials) throw new Error('Nessun account xbox collegato');

  try {
    return decryptCredentials<XboxStoredCredentials>(row.credentials);
  } catch {
    return requireReauth(account);
  }
}

/** Le sole scelte di un credenziale Xbox, o null se non si legge. */
function xboxSettingsOf(credentials: Buffer | null): XboxSettings | null {
  if (!credentials) return null;
  try {
    return readXboxSettings(
      decryptCredentials<XboxStoredCredentials>(credentials),
    );
  } catch {
    return null;
  }
}

/**
 * Riscrive le scelte di un account Xbox nel credenziale, senza toccare il
 * token: cambiare una spunta non è un login (decisione del 20/10/2026).
 *
 * Rende l'esito invece di alzare, come `requestWishlistImport`: è il router a
 * sapere come dirlo. Con un import in corso non si scrive niente — l'import
 * sta usando le scelte di prima, e a fine corsa la libreria non direbbe quali.
 */
export async function updateXboxSettings(
  userId: string,
  accountId: string,
  settings: XboxSettings,
) {
  const account = await findStoreAccount(userId, accountId);
  if (
    !account ||
    account.store !== 'xbox' ||
    account.status === 'unlinked' ||
    !account.credentials
  ) {
    return 'not_found' as const;
  }
  if (account.status === 'needs_reauth') return 'needs_reauth' as const;
  if (await isImportRunning(account.id)) return 'running' as const;

  let credentials: XboxStoredCredentials;
  try {
    credentials = decryptCredentials<XboxStoredCredentials>(
      account.credentials,
    );
  } catch {
    return 'needs_reauth' as const;
  }

  await db
    .update(schema.storeAccounts)
    .set({
      credentials: encryptCredentials({ ...credentials, ...settings }),
      updatedAt: new Date(),
    })
    .where(eq(schema.storeAccounts.id, account.id));
  // La soglia vale subito su ciò che c'è, come per gli altri negozi
  // (`setPlayedThreshold`); l'import serve alle piattaforme e al Game Pass.
  await applyPlayedThreshold(account.id, settings.minMinutes);

  await enqueueImport('xbox', { storeAccountId: account.id });
  return 'queued' as const;
}

/**
 * Cambia la soglia «conta come giocato» di un account Steam, PSN, Nintendo o
 * EA (plans/soglia-giocato.md); Xbox ha la sua in `updateXboxSettings`.
 *
 * Accesa, **vale subito** su ciò che l'account ha già: è il gesto di chi la
 * sceglie, e non serve un import per applicarla. Da lì in poi la applica
 * l'import, ai soli giochi che la passano (`promoteCrossed`). Spenta, non
 * rimette niente in `backlog`: si promuove soltanto.
 *
 * Rende quanti giochi sono passati a `played`, o `null` se l'account non c'è.
 */
export async function setPlayedThreshold(
  userId: string,
  accountId: string,
  minMinutes: number | null,
) {
  const account = await findStoreAccount(userId, accountId);
  if (
    !account ||
    account.status === 'unlinked' ||
    account.store === 'xbox' ||
    !hasPlaytime(account.store)
  ) {
    return null;
  }

  await db
    .update(schema.storeAccounts)
    .set({ playedMinMinutes: minMinutes, updatedAt: new Date() })
    .where(eq(schema.storeAccounts.id, account.id));

  return minMinutes === null ? 0 : applyPlayedThreshold(account.id, minMinutes);
}
