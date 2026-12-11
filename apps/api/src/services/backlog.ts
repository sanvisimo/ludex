import type { UserTag, UserTagInput } from '@repo/contracts';
import type {
  BacklogStatus,
  Medium,
  Store,
  Subscription,
} from '@repo/contracts/vocabulary';

import { chunk } from '../lib/chunk';
import { gameColumns } from './games';
import { recordPlaytimeChanges } from './play-entries';
import { ensureUserTags } from './tags';
import { dropFromWishlists } from './wishlist-sync';
import { db, schema } from '@repo/db';
import { and, eq, inArray, sql } from '@repo/db/orm';

// Forma di BacklogEntrySchema: la riga, il gioco, i possessi, i tag.
//
// Esportata perché il filtraggio dello step 7 (`backlog-search.ts`) idrata le
// righe con questa e non con una copia: due definizioni della stessa forma
// divergerebbero al primo campo aggiunto a una sola delle due.
export const entryQuery = {
  columns: {
    id: true,
    status: true,
    rating: true,
    notes: true,
    hiddenAt: true,
    addedAt: true,
    lastPlayedAt: true,
    createdAt: true,
  },
  // I totali dello storico (`play_entries`), che la scheda mostra e il
  // dialogo «Modifica» corregge. Una somma per riga, non le righe: un gioco
  // aggiornato ogni settimana da Steam ne ha decine.
  // I nomi di `play_entries` sono scritti a mano: dentro `extras` Drizzle
  // riscrive ogni colonna con l'alias di `backlog`, anche quelle di un'altra
  // tabella.
  extras: (fields: typeof schema.backlog._.columns) => ({
    playedMinutes:
      sql<number>`(select coalesce(sum(pe.minutes), 0)::int from play_entries pe where pe.backlog_id = ${fields.id})`.as(
        'played_minutes',
      ),
    playSessions:
      sql<number>`(select coalesce(sum(pe.sessions), 0)::int from play_entries pe where pe.backlog_id = ${fields.id})`.as(
        'play_sessions',
      ),
  }),
  with: {
    game: { columns: gameColumns },
    ownerships: {
      columns: {
        id: true,
        platformSlug: true,
        store: true,
        playtimeMinutes: true,
        lastPlayedAt: true,
        subscription: true,
        subscriptionEndedAt: true,
        medium: true,
        acquiredAt: true,
        storePage: true,
      },
      // Da quale account viene la copia: è ciò che permette alla scheda di
      // scrivere «Amazon — secondo account» invece di due volte «Amazon».
      // Nullo sugli inserimenti manuali, e sui possessi importati prima che gli
      // account fossero più d'uno.
      with: {
        storeAccount: {
          columns: {
            id: true,
            displayName: true,
            label: true,
            externalAccountId: true,
            status: true,
          },
        },
      },
    },
    tags: {
      columns: {},
      with: { tag: { columns: { id: true, kind: true, name: true } } },
    },
  },
} as const;

/**
 * Appiattisce la tabella di raccordo dei tag.
 *
 * La query relazionale rende `tags: [{ tag: {...} }]`, il contratto vuole
 * `tags: [{...}]`. Passa da qui **ogni** funzione che restituisce una riga di
 * backlog, così la forma è una sola e nessun chiamante deve ricordarsene.
 */
export function toEntry<T extends { tags: { tag: UserTag }[] }>(entry: T) {
  const { tags, ...rest } = entry;
  return { ...rest, tags: tags.map((row) => row.tag) };
}

// Il possesso inserito a mano dallo step 5. Nessun `storeAccountId`: l'account
// lo attacca solo un import, e un utente che dichiara «ce l'ho su Amazon» non sta
// dicendo su quale dei suoi account.
//
// Il supporto invece sì, ed è l'unica fonte che possa dirlo per un disco coperto
// da un diritto digitale: un gioco comprato su disco e poi finito nel Plus, per
// il negozio, è digitale e basta.
export type OwnershipInput = {
  platformSlug: string;
  store?: Store | null;
  medium?: Medium | null;
};

// Quante righe per INSERT. Postgres regge 65535 parametri per istruzione: con
// una libreria da qualche migliaio di giochi un colpo solo li sfonderebbe.
const WRITE_CHUNK = 500;

export async function findEntryById(userId: string, id: string) {
  const row = await db.query.backlog.findFirst({
    ...entryQuery,
    // Sempre in AND con lo userId: senza, un id indovinato leggerebbe la riga
    // di un altro utente.
    where: and(eq(schema.backlog.id, id), eq(schema.backlog.userId, userId)),
  });
  return row ? toEntry(row) : undefined;
}

export async function findEntryByGame(userId: string, gameId: string) {
  const row = await db.query.backlog.findFirst({
    ...entryQuery,
    where: and(
      eq(schema.backlog.userId, userId),
      eq(schema.backlog.gameId, gameId),
    ),
  });
  return row ? toEntry(row) : undefined;
}

/**
 * Crea la riga di backlog e i suoi possessi in transazione: una riga senza
 * piattaforma sarebbe invisibile al filtro hard, quindi o si scrive tutto o niente.
 */
export async function addToBacklog(input: {
  userId: string;
  gameId: string;
  status: BacklogStatus;
  ownerships: OwnershipInput[];
}) {
  return db.transaction(async (tx) => {
    const [entry] = await tx
      .insert(schema.backlog)
      .values({
        userId: input.userId,
        gameId: input.gameId,
        status: input.status,
      })
      .returning({ id: schema.backlog.id });

    if (!entry) throw new Error('insert su backlog non ha restituito la riga');

    await tx.insert(schema.ownerships).values(
      input.ownerships.map((ownership) => ({
        backlogId: entry.id,
        platformSlug: ownership.platformSlug,
        store: ownership.store ?? null,
        medium: ownership.medium ?? null,
      })),
    );

    // Un gioco o è in una lista o è nel backlog (step 15b).
    await dropFromWishlists(input.userId, [input.gameId], tx);

    return entry.id;
  });
}

export async function setBacklogStatus(
  userId: string,
  id: string,
  status: BacklogStatus,
) {
  const [row] = await db
    .update(schema.backlog)
    .set({ status })
    .where(and(eq(schema.backlog.id, id), eq(schema.backlog.userId, userId)))
    .returning({ id: schema.backlog.id });
  return row;
}

/**
 * Nasconde il gioco dalla lista, o lo rimette.
 *
 * Tocca solo `hiddenAt`: né lo stato né i possessi. Nascondere non è «non ce
 * l'ho» — il possesso resta, e il prossimo import non ricrea niente perché non
 * c'è niente da ricreare — e non è `excluded`, che è un giudizio sul gioco.
 *
 * Nascondere un gioco già nascosto non ne sposta la data: la vista dei nascosti
 * è in ordine di quando, e un secondo clic non deve riportarlo in cima.
 */
export async function setBacklogHidden(
  userId: string,
  id: string,
  hidden: boolean,
) {
  const [row] = await db
    .update(schema.backlog)
    .set({
      hiddenAt: hidden
        ? sql`coalesce(${schema.backlog.hiddenAt}, now())`
        : null,
    })
    .where(and(eq(schema.backlog.id, id), eq(schema.backlog.userId, userId)))
    .returning({ id: schema.backlog.id });
  return row;
}

/**
 * I campi personali dello step 5, in una sola scrittura.
 *
 * Due proprietà da leggere insieme:
 *
 * - **assente ≠ null**. `undefined` vuol dire "non toccare", `null` vuol dire
 *   "togli". Senza la distinzione un form che manda solo il voto cancellerebbe
 *   le note, e un `set` costruito a partire dalle chiavi presenti è l'unico modo
 *   di rispettarla.
 * - **i tag si riscrivono in blocco**, come fa l'enrichment con gli attributi
 *   IGDB: si cancella il raccordo e si riscrive. È ciò che rende la mutazione
 *   idempotente e gestisce da solo i tag tolti, senza un endpoint apposta.
 *
 * Restituisce `null` se la riga non è dell'utente: la proprietà si verifica qui,
 * prima di toccare i tag, perché la scrittura sul raccordo passa dal `backlogId`
 * e non avrebbe più modo di sapere di chi è.
 */
export async function updateBacklogEntry(
  userId: string,
  input: {
    id: string;
    status?: BacklogStatus;
    rating?: number | null;
    notes?: string | null;
    tags?: UserTagInput[];
    addedAt?: Date;
    lastPlayedAt?: Date | null;
    playedMinutes?: number;
    playSessions?: number;
  },
) {
  const owned = await db.query.backlog.findFirst({
    columns: { id: true },
    where: and(
      eq(schema.backlog.id, input.id),
      eq(schema.backlog.userId, userId),
    ),
  });
  if (!owned) return null;

  // I tag si risolvono **fuori** dalla transazione e sempre partendo dallo
  // userId: è qui che si impedisce a un utente di attaccarsi il tag di un altro.
  // Un id arrivato dal client non basterebbe, perché non dice di chi è.
  const tagIds =
    input.tags === undefined
      ? null
      : (await ensureUserTags(userId, input.tags)).map((tag) => tag.id);

  await db.transaction(async (tx) => {
    await tx
      .update(schema.backlog)
      .set({
        // `updatedAt` c'è sempre, e non solo per correttezza: senza, una
        // modifica dei soli tag lascerebbe `set` vuoto e Drizzle rifiuterebbe
        // la query.
        updatedAt: new Date(),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.rating !== undefined ? { rating: input.rating } : {}),
        // Il campo svuotato dalla UI arriva come stringa vuota: vale "nessuna
        // nota", non "una nota vuota".
        ...(input.notes !== undefined ? { notes: input.notes || null } : {}),
        // Scritta com'è, anche più recente di quella del negozio: è una
        // correzione dell'utente. Il reimport la riporterà indietro solo in
        // quel caso, vedi `advanceAddedAt`.
        ...(input.addedAt !== undefined ? { addedAt: input.addedAt } : {}),
        ...(input.lastPlayedAt !== undefined
          ? { lastPlayedAt: input.lastPlayedAt }
          : {}),
      })
      .where(eq(schema.backlog.id, input.id));

    await correctPlayTotals(tx, input);

    if (tagIds === null) return;

    await tx
      .delete(schema.backlogTags)
      .where(eq(schema.backlogTags.backlogId, input.id));

    if (tagIds.length > 0) {
      await tx
        .insert(schema.backlogTags)
        .values(tagIds.map((tagId) => ({ backlogId: input.id, tagId })));
    }
  });

  return owned;
}

/**
 * I totali del dialogo «Modifica» diventano una riga `manual` dello storico:
 * la differenza fra quelli voluti e quelli che lo storico dà adesso, nel giorno
 * di «Giocato l'ultima volta» (oggi se non c'è), perché il Wrapped la conti
 * nell'anno giusto. Uguali, non scrive niente.
 */
async function correctPlayTotals(
  tx: Pick<typeof db, 'select' | 'insert'>,
  input: {
    id: string;
    lastPlayedAt?: Date | null;
    playedMinutes?: number;
    playSessions?: number;
  },
) {
  if (input.playedMinutes === undefined && input.playSessions === undefined)
    return;

  const [ora] = await tx
    .select({
      minutes: sql<number>`coalesce(sum(${schema.playEntries.minutes}), 0)::int`,
      sessions: sql<number>`coalesce(sum(${schema.playEntries.sessions}), 0)::int`,
    })
    .from(schema.playEntries)
    .where(eq(schema.playEntries.backlogId, input.id));

  const minutes =
    input.playedMinutes === undefined ? 0 : input.playedMinutes - ora!.minutes;
  const sessions =
    input.playSessions === undefined ? 0 : input.playSessions - ora!.sessions;
  if (minutes === 0 && sessions === 0) return;

  const adesso = new Date();
  const giorno =
    input.lastPlayedAt && input.lastPlayedAt <= adesso
      ? input.lastPlayedAt
      : adesso;
  await tx.insert(schema.playEntries).values({
    backlogId: input.id,
    day: giorno.toISOString().slice(0, 10),
    minutes,
    sessions,
    source: 'manual',
  });
}

/**
 * Aggiunge una piattaforma a un gioco già nel backlog.
 *
 * Non passa da `ensureOwnerships`, e non è una svista: quella scrittura è fatta
 * per righe **più** specifiche di quelle che trova — un import porta negozio e
 * account, e adotta ciò che ne ha meno. Qui è il contrario: chi scrive a mano
 * porta *meno* di ciò che c'è già, perché un account non ce l'ha e spesso
 * nemmeno un negozio, e con il vincolo largo finirebbe su una riga sua.
 *
 * Quindi la regola è la compatibilità: dire «ce l'ho su PS5, fisico» quando
 * quella copia è già lì non ne crea una seconda, perché ciò che non si dichiara
 * vale come «non lo so», non come «diverso». Al contrario dichiarare il disco
 * dove c'è solo il digitale scrive una riga nuova: sono due copie, ed è tutto il
 * punto del supporto dentro la chiave.
 */
export async function addOwnershipToEntry(
  userId: string,
  id: string,
  ownership: OwnershipInput,
) {
  const owned = await db.query.backlog.findFirst({
    columns: { id: true },
    // I possessi si raggiungono dal `backlogId`, che da solo non dice di chi è
    // la riga: la proprietà va verificata prima di scrivere.
    where: and(eq(schema.backlog.id, id), eq(schema.backlog.userId, userId)),
  });
  if (!owned) return null;

  const store = ownership.store ?? null;
  const medium = ownership.medium ?? null;

  // Dichiarare una copia cancella il rifiuto che la riguarda, ed è l'unico modo
  // di tornare indietro da una rimozione — «annulla» compreso. Si cancellano i
  // rifiuti **compatibili**, con la stessa regola con cui più sotto si cerca la
  // riga da riusare: chi non dichiara il negozio o il supporto non sta dicendo
  // «un'altra copia», sta dicendo «non lo so», e si riprende ciò che trova.
  // L'account no, non entra nel confronto: a mano non si dichiara, e il rifiuto
  // da togliere è quasi sempre quello di una riga che veniva da un import.
  const rifiuti = await db
    .select({
      id: schema.ownershipRejections.id,
      store: schema.ownershipRejections.store,
      medium: schema.ownershipRejections.medium,
    })
    .from(schema.ownershipRejections)
    .where(
      and(
        eq(schema.ownershipRejections.backlogId, id),
        eq(schema.ownershipRejections.platformSlug, ownership.platformSlug),
      ),
    );

  const daRipescare = rifiuti
    .filter(
      (riga) =>
        (store === null || riga.store === store) &&
        (medium === null || riga.medium === null || riga.medium === medium),
    )
    .map((riga) => riga.id);

  if (daRipescare.length > 0) {
    await db
      .delete(schema.ownershipRejections)
      .where(inArray(schema.ownershipRejections.id, daRipescare));
  }

  const esistenti = await db
    .select({
      id: schema.ownerships.id,
      store: schema.ownerships.store,
      medium: schema.ownerships.medium,
    })
    .from(schema.ownerships)
    .where(
      and(
        eq(schema.ownerships.backlogId, id),
        eq(schema.ownerships.platformSlug, ownership.platformSlug),
      ),
    );

  const compatibili = esistenti.filter(
    (riga) =>
      (store === null || riga.store === store) &&
      (medium === null || riga.medium === null || riga.medium === medium),
  );

  // Prima chi dice già la stessa cosa, poi chi non dice niente, poi chiunque:
  // l'ordine conta solo dichiarando un supporto — «fisico» dove ci sono una riga
  // fisica e una muta non deve andare a riscrivere quella muta. Chi non
  // dichiara niente si accontenta di qualunque copia già nota, perché non sta
  // affermando che ne esista un'altra.
  const gia =
    compatibili.find((riga) => riga.medium === medium) ??
    compatibili.find((riga) => riga.medium === null) ??
    compatibili[0];

  if (!gia) {
    await db.insert(schema.ownerships).values({
      backlogId: id,
      platformSlug: ownership.platformSlug,
      store,
      medium,
    });
    return owned;
  }

  // Una riga che non diceva il supporto e ora lo sa: è l'unico caso in cui
  // l'aggiunta **modifica** invece di aggiungere, e resta un'aggiunta di
  // informazione — nessun valore dichiarato viene riscritto.
  if (gia.medium === null && medium !== null) {
    await db
      .update(schema.ownerships)
      .set({ medium, updatedAt: new Date() })
      .where(eq(schema.ownerships.id, gia.id));
  }

  return owned;
}

/**
 * Toglie una copia, e si ricorda di averlo fatto.
 *
 * La cancellazione da sola durerebbe fino al prossimo import — su PSN tre
 * giorni — quindi accanto resta un rifiuto in `ownership_rejections`, che
 * `ensureOwnerships` legge prima di scrivere. È la stessa lezione di `dismiss`
 * sugli scarti: ciò che si cancella torna, ciò che si scrive sopravvive.
 *
 * L'ultimo possesso non si toglie, e non è una cautela: la piattaforma è il
 * filtro hard di «stasera ho la Switch accesa», e una riga che non ne ha più
 * nessuna resterebbe nel backlog invisibile a chiunque la cerchi. Chi vuole
 * togliere tutto rimuove il gioco, che è un gesto suo e lo dice.
 */
export async function removeOwnershipFromEntry(
  userId: string,
  id: string,
  ownershipId: string,
): Promise<'ok' | 'not-found' | 'last'> {
  const owned = await db.query.backlog.findFirst({
    columns: { id: true },
    // Come in `addOwnershipToEntry`: dal possesso si risale al backlog, che da
    // solo non dice di chi sia la riga.
    where: and(eq(schema.backlog.id, id), eq(schema.backlog.userId, userId)),
  });
  if (!owned) return 'not-found';

  const possessi = await db
    .select({
      id: schema.ownerships.id,
      platformSlug: schema.ownerships.platformSlug,
      store: schema.ownerships.store,
      storeAccountId: schema.ownerships.storeAccountId,
      medium: schema.ownerships.medium,
    })
    .from(schema.ownerships)
    .where(eq(schema.ownerships.backlogId, id));

  const daTogliere = possessi.find((riga) => riga.id === ownershipId);
  if (!daTogliere) return 'not-found';
  if (possessi.length === 1) return 'last';

  // Prima il rifiuto, poi la cancellazione: al contrario, un errore in mezzo
  // lascerebbe il possesso tolto e l'import libero di rimetterlo, che è
  // esattamente ciò che questa funzione esiste per impedire.
  await db
    .insert(schema.ownershipRejections)
    .values({
      backlogId: id,
      platformSlug: daTogliere.platformSlug,
      store: daTogliere.store,
      storeAccountId: daTogliere.storeAccountId,
      medium: daTogliere.medium,
    })
    .onConflictDoNothing();

  await db
    .delete(schema.ownerships)
    .where(eq(schema.ownerships.id, ownershipId));

  return 'ok';
}

export async function removeFromBacklog(userId: string, id: string) {
  const [row] = await db
    .delete(schema.backlog)
    .where(and(eq(schema.backlog.id, id), eq(schema.backlog.userId, userId)))
    .returning({ id: schema.backlog.id });
  return row;
}

/**
 * Crea le righe di backlog che mancano, in un colpo solo.
 *
 * **Non tocca lo stato di quelle che ci sono già.** È la regola che rende un
 * import innocuo su una libreria curata a mano: se hai messo Hollow Knight su
 * Switch come `playing`, l'import di Steam aggiunge il possesso e ti lascia lo
 * stato dov'era.
 *
 * Restituisce la mappa gameId → backlogId per *tutte* le righe chieste, e
 * l'insieme di quelle appena create — che al chiamante serve per il resoconto.
 *
 * `statusAtBirth` è lo stato con cui nasce una riga, e vale **solo alla
 * nascita**, per la stessa regola: lo porta l'import da CSV (10), dove lo
 * stato è un dato dell'utente. Senza, la riga nasce `backlog`.
 */
export async function ensureBacklogEntries(
  userId: string,
  gameIds: string[],
  statusAtBirth?: Map<string, BacklogStatus>,
): Promise<{ byGameId: Map<string, string>; created: Set<string> }> {
  const byGameId = new Map<string, string>();
  const created = new Set<string>();
  if (gameIds.length === 0) return { byGameId, created };

  // Lo stesso gioco può arrivare due volte dalla stessa libreria: su Steam due
  // appid diversi possono puntare allo stesso gioco IGDB. Senza questa riga
  // l'INSERT proporrebbe due volte la stessa coppia (utente, gioco).
  const unique = [...new Set(gameIds)];

  for (const page of chunk(unique, WRITE_CHUNK)) {
    const inserted = await db
      .insert(schema.backlog)
      .values(
        page.map((gameId) => ({
          userId,
          gameId,
          status: statusAtBirth?.get(gameId),
        })),
      )
      .onConflictDoNothing({
        target: [schema.backlog.userId, schema.backlog.gameId],
      })
      .returning({ id: schema.backlog.id, gameId: schema.backlog.gameId });

    for (const row of inserted) {
      byGameId.set(row.gameId, row.id);
      created.add(row.gameId);
    }

    // Le righe che c'erano già non tornano dal RETURNING: si rileggono.
    const mancanti = page.filter((gameId) => !byGameId.has(gameId));
    if (mancanti.length === 0) continue;

    const esistenti = await db
      .select({ id: schema.backlog.id, gameId: schema.backlog.gameId })
      .from(schema.backlog)
      .where(
        and(
          eq(schema.backlog.userId, userId),
          inArray(schema.backlog.gameId, mancanti),
        ),
      );

    for (const row of esistenti) byGameId.set(row.gameId, row.id);
  }

  // I giochi appena entrati nel backlog escono dalle liste (step 15b).
  await dropFromWishlists(userId, [...created]);

  return { byGameId, created };
}

/**
 * Porta `addedAt` **indietro** alla copia più vecchia, mai avanti.
 *
 * La data d'acquisto sta sulle copie (`ownerships.acquiredAt`), una per
 * negozio; quella del gioco è la più vecchia fra loro e la sua. Il `least` è
 * tutta la regola: fra due negozi vince il primo acquisto, un reimport non
 * sposta niente, e una data corretta a mano più vecchia di quella del negozio
 * sopravvive. Il rovescio è voluto: una correzione a mano *più recente* il
 * reimport la riporta alla data del negozio, che sa quando l'hai preso.
 *
 * Va chiamata dopo `ensureOwnerships`, che le date delle copie le scrive.
 *
 * SQL a mano e non il query builder, quindi `updatedAt` si scrive qui: il suo
 * `$onUpdate` lo applicherebbe solo Drizzle.
 */
export async function advanceAddedAt(backlogIds: string[]) {
  for (const page of chunk([...new Set(backlogIds)], WRITE_CHUNK)) {
    const ids = sql.join(
      page.map((id) => sql`${id}::uuid`),
      sql`, `,
    );

    await db.execute(sql`
      update ${schema.backlog}
         set added_at = o.acquired_at, updated_at = now()
        from (
          select backlog_id, min(acquired_at) as acquired_at
            from ${schema.ownerships}
           where backlog_id in (${ids})
           group by backlog_id
        ) as o
       where ${schema.backlog.id} = o.backlog_id
         and o.acquired_at < ${schema.backlog.addedAt}
    `);
  }
}

/**
 * Fonde le righe che finirebbero sullo stesso possesso.
 *
 * Non è prudenza: su Steam due appid diversi possono puntare allo stesso gioco
 * IGDB (445 giochi distinti per 447 appid su una libreria vera), e allora la
 * chiave `(backlog, piattaforma, store)` è la stessa per entrambe. Postgres
 * rifiuta una ON CONFLICT DO UPDATE che tocchi la stessa riga due volte nello
 * stesso comando, quindi vanno fuse **prima** di scrivere.
 *
 * Le ore si sommano: sono due voci di libreria dello stesso gioco, e il tempo
 * speso è la somma dei due. L'ultima partita è la più recente delle due.
 *
 * Sul supporto non c'è niente da decidere, e prima che entrasse nella chiave
 * c'era: due voci che finiscono qui insieme lo hanno per forza uguale. Il disco
 * PSN con un codice diverso dalla copia comprata sulla stessa console — due
 * voci, un gioco, una console — non cade più sulla stessa chiave, e resta
 * quello che è: due copie.
 */
function fondiDoppioni(rows: OwnershipUpsert[]) {
  const perChiave = new Map<string, OwnershipUpsert>();

  for (const row of rows) {
    const chiave = chiavePossesso(row);
    const gia = perChiave.get(chiave);

    if (!gia) {
      perChiave.set(chiave, row);
      continue;
    }

    perChiave.set(chiave, {
      ...gia,
      playtimeMinutes:
        gia.playtimeMinutes == null && row.playtimeMinutes == null
          ? null
          : (gia.playtimeMinutes ?? 0) + (row.playtimeMinutes ?? 0),
      lastPlayedAt:
        [gia.lastPlayedAt, row.lastPlayedAt]
          .filter((date): date is Date => date instanceof Date)
          .sort((a, b) => b.getTime() - a.getTime())[0] ?? null,
      // La più vecchia, come fa il database fra un import e l'altro.
      acquiredAt:
        [gia.acquiredAt, row.acquiredAt]
          .filter((date): date is Date => date instanceof Date)
          .sort((a, b) => a.getTime() - b.getTime())[0] ?? null,
      storePage: gia.storePage ?? row.storePage ?? null,
    });
  }

  return [...perChiave.values()];
}

/** La chiave del vincolo unique, scritta una volta sola. */
function chiavePossesso(row: {
  backlogId: string;
  platformSlug: string;
  store?: Store | null;
  storeAccountId?: string | null;
  medium?: Medium | null;
}) {
  return [
    row.backlogId,
    row.platformSlug,
    row.store ?? '',
    row.storeAccountId ?? '',
    row.medium ?? '',
  ].join('|');
}

export type OwnershipUpsert = {
  backlogId: string;
  platformSlug: string;
  store?: Store | null;
  storeAccountId?: string | null;
  playtimeMinutes?: number | null;
  lastPlayedAt?: Date | null;
  /** Nulla = il negozio non la dà. Vedi la colonna omonima su `ownerships`. */
  acquiredAt?: Date | null;
  /** Nullo = comprato. Vedi la colonna omonima su `ownerships`. */
  subscription?: Subscription | null;
  /** Nullo = non dichiarato. Vedi la colonna omonima su `ownerships`. */
  medium?: Medium | null;
  /** Nullo = il negozio non lo dà. Vedi la colonna omonima su `ownerships`. */
  storePage?: string | null;
  /**
   * La copia viene dall'import da CSV (10, `store_accounts.from_file`):
   * non si scrive se la stessa copia c'è già da un altro account, e cede il
   * posto a quella di un collegamento vero. Vedi `togliGiaPossedute`.
   */
  fromFile?: boolean;
};

/**
 * Fa proprie le righe **meno specifiche** di quelle in arrivo.
 *
 * Serve perché account e supporto stanno nella chiave del vincolo. Un possesso
 * scritto a mano non ha un account, spesso non ha nemmeno un negozio, e finché
 * non lo si dichiara non ha un supporto: senza questo passo, il primo import
 * sdoppierebbe in silenzio ogni riga che l'utente si era scritto da sé — la
 * scheda del gioco mostrerebbe «PS5» e «PS5 · PlayStation Store» come se
 * fossero due copie.
 *
 * Cosa può essere adottato, e cosa no:
 *
 * - **mai una riga di un altro account**: due account Amazon sono due copie,
 *   ed è il caso per cui l'account sta nella chiave. Una riga senza account
 *   si adotta, e anche una dello **stesso** account: è lo scarto risolto a
 *   mano, che sa da quale account viene ma non il supporto, e senza questo
 *   il reimport di quell'account gli metteva accanto la copia `digital`.
 * - **mai una riga di un altro negozio**: «PC · GOG» scritto a mano non è la
 *   copia che sta arrivando da Steam.
 * - **mai una riga di un altro supporto**: è tutto il punto del disco dentro la
 *   chiave. Il disco che dichiari resta tuo anche il giorno che il gioco entra
 *   nel catalogo dell'abbonamento, e quella è una riga nuova, non un aggiornamento
 *   della tua.
 *
 * Ciò che non dichiara niente invece si adotta: una riga senza supporto dice
 * «non lo so», non «un altro».
 *
 * **Una copia della famiglia Steam non adotta niente.** Il possesso a mano dice
 * «ce l'ho su PC», e una copia della famiglia dice l'opposto — è di un altro, e
 * ce l'hai finché c'è la famiglia. Adottarlo vorrebbe dire che il giorno che il
 * parente toglie il gioco la potatura butta una riga che l'utente aveva scritto
 * da sé. Restano due righe, come per ogni copia di un altro negozio. Se poi il
 * gioco lo compri, la tua copia ha la stessa chiave di quella della famiglia e
 * lì l'adozione riprende: la riga a mano si fonde con l'acquisto, come sempre.
 *
 * Quando la riga di destinazione **esiste già** — l'import era passato, e la
 * riga a mano è rimasta lì accanto — adottare vorrebbe dire violare il vincolo:
 * lì la riga meno specifica si cancella, perché le due sono la stessa copia e
 * quella più specifica sa tutto ciò che sapeva l'altra.
 *
 * Una SELECT per pagina, e quasi sempre nessuna scrittura: su una libreria
 * importata una seconda volta non c'è più niente di meno specifico da adottare.
 */
async function adottaPossessiMenoSpecifici(rows: OwnershipUpsert[]) {
  const backlogIds = [...new Set(rows.map((row) => row.backlogId))];
  if (backlogIds.length === 0) return;

  const esistenti = await db
    .select({
      id: schema.ownerships.id,
      backlogId: schema.ownerships.backlogId,
      platformSlug: schema.ownerships.platformSlug,
      store: schema.ownerships.store,
      storeAccountId: schema.ownerships.storeAccountId,
      medium: schema.ownerships.medium,
    })
    .from(schema.ownerships)
    .where(inArray(schema.ownerships.backlogId, backlogIds));

  if (esistenti.length === 0) return;

  // Le copie dell'import da CSV (10) si adottano come quelle senza account,
  // ma solo da un collegamento vero: il file dice «ce l'ho su Ubisoft», e il
  // collegamento dice lo stesso sapendo anche da quale account.
  const daFile = await fileAccountIds(
    esistenti.flatMap((riga) =>
      riga.storeAccountId ? [riga.storeAccountId] : [],
    ),
  );

  const occupate = new Set(esistenti.map(chiavePossesso));
  // Una riga meno specifica si adotta una volta sola, e una destinazione la
  // sistema una riga sola: senza questi due insiemi la seconda passata
  // riprenderebbe ciò che ha già fatto la prima.
  const prese = new Set<string>();
  const servite = new Set<string>();

  // Da adottare, raggruppate per la destinazione: dentro un import negozio,
  // account e supporto sono quasi sempre gli stessi, quindi quattrocento giochi
  // restano una UPDATE invece di quattrocento andate e ritorni.
  const daAdottare = new Map<string, { row: OwnershipUpsert; ids: string[] }>();
  const daCancellare: string[] = [];

  // Due passate: prima chi dichiara già lo stesso supporto, poi chi non lo
  // dichiara affatto. Senza, con una riga «fisico» e una senza supporto sulla
  // stessa piattaforma, a farsi adottare sarebbe quella che càpita per prima.
  for (const esatto of [true, false]) {
    for (const row of rows) {
      if (row.subscription === 'steam_family') continue;

      const destinazione = chiavePossesso(row);
      if (servite.has(destinazione)) continue;

      const candidata = esistenti.find(
        (riga) =>
          !prese.has(riga.id) &&
          riga.backlogId === row.backlogId &&
          riga.platformSlug === row.platformSlug &&
          (riga.storeAccountId === null ||
            riga.storeAccountId === (row.storeAccountId ?? null) ||
            (!row.fromFile && daFile.has(riga.storeAccountId))) &&
          (riga.store === null || riga.store === (row.store ?? null)) &&
          (esatto
            ? riga.medium !== null && riga.medium === (row.medium ?? null)
            : riga.medium === null) &&
          chiavePossesso(riga) !== destinazione,
      );
      if (!candidata) continue;

      prese.add(candidata.id);
      servite.add(destinazione);

      // La destinazione esiste già: adottare violerebbe il vincolo, e non
      // c'è niente da salvare — la riga più specifica sa già tutto.
      if (occupate.has(destinazione)) {
        daCancellare.push(candidata.id);
        continue;
      }

      occupate.add(destinazione);
      const gruppo = `${row.platformSlug}|${row.store ?? ''}|${row.storeAccountId ?? ''}|${row.medium ?? ''}`;
      const gia = daAdottare.get(gruppo);
      if (gia) gia.ids.push(candidata.id);
      else daAdottare.set(gruppo, { row, ids: [candidata.id] });
    }
  }

  for (const { row, ids } of daAdottare.values()) {
    await db
      .update(schema.ownerships)
      .set({
        store: row.store ?? null,
        storeAccountId: row.storeAccountId ?? null,
        medium: row.medium ?? null,
        updatedAt: new Date(),
      })
      .where(inArray(schema.ownerships.id, ids));
  }

  if (daCancellare.length > 0) {
    await db
      .delete(schema.ownerships)
      .where(inArray(schema.ownerships.id, daCancellare));
  }
}

/** Le ore che le copie di questi giochi avevano prima della scrittura. */
async function playtimeOfCopies(rows: OwnershipUpsert[]) {
  const copie = await db
    .select({
      id: schema.ownerships.id,
      playtimeMinutes: schema.ownerships.playtimeMinutes,
      lastPlayedAt: schema.ownerships.lastPlayedAt,
    })
    .from(schema.ownerships)
    .where(
      inArray(schema.ownerships.backlogId, [
        ...new Set(rows.map((row) => row.backlogId)),
      ]),
    );
  return new Map(copie.map((copia) => [copia.id, copia]));
}

/** Fra questi account, quelli interni dell'import da CSV (10). */
async function fileAccountIds(storeAccountIds: string[]) {
  const ids = [...new Set(storeAccountIds)];
  if (ids.length === 0) return new Set<string>();
  const rows = await db
    .select({ id: schema.storeAccounts.id })
    .from(schema.storeAccounts)
    .where(
      and(
        inArray(schema.storeAccounts.id, ids),
        eq(schema.storeAccounts.fromFile, true),
      ),
    );
  return new Set(rows.map((row) => row.id));
}

/**
 * Toglie dalle copie in arrivo da un file (10) quelle che l'utente ha già
 * **da un altro account**: stesso gioco, piattaforma, negozio e supporto. È il
 * «salta i doppioni» del file: chi ha Steam collegato e carica l'export di
 * Playnite con dentro anche Steam non si ritrova due copie Steam per gioco.
 *
 * Una copia senza account (scritta a mano) non conta: quella l'adozione la fa
 * propria, come per ogni import.
 */
async function togliGiaPossedute(rows: OwnershipUpsert[]) {
  const daFile = rows.filter((row) => row.fromFile);
  if (daFile.length === 0) return rows;

  const esistenti = await db
    .select({
      backlogId: schema.ownerships.backlogId,
      platformSlug: schema.ownerships.platformSlug,
      store: schema.ownerships.store,
      storeAccountId: schema.ownerships.storeAccountId,
      medium: schema.ownerships.medium,
    })
    .from(schema.ownerships)
    .where(
      inArray(schema.ownerships.backlogId, [
        ...new Set(daFile.map((row) => row.backlogId)),
      ]),
    );

  const copia = (row: {
    backlogId: string;
    platformSlug: string;
    store?: Store | null;
    medium?: Medium | null;
  }) =>
    [row.backlogId, row.platformSlug, row.store ?? '', row.medium ?? ''].join(
      '|',
    );

  return rows.filter(
    (row) =>
      !row.fromFile ||
      !esistenti.some(
        (riga) =>
          riga.storeAccountId !== null &&
          riga.storeAccountId !== (row.storeAccountId ?? null) &&
          copia(riga) === copia(row),
      ),
  );
}

/**
 * Toglie dalle righe in arrivo quelle che l'utente ha già rifiutato.
 *
 * È l'unico punto in cui i rifiuti mordono, ed è voluto che sia uno solo: la
 * riga rifiutata è stata cancellata davvero, quindi nessuna lettura dei
 * possessi deve sapere che questa tabella esiste. Qui invece sì — è l'import,
 * cioè ciò che la rimetterebbe.
 *
 * Il confronto è sulla chiave del vincolo, la stessa che decide se due copie
 * sono la stessa: un rifiuto sul disco PS5 non ferma il diritto digitale sulla
 * stessa console, perché sono due copie e l'utente ne ha tolta una.
 */
async function togliRifiutati(rows: OwnershipUpsert[]) {
  const backlogIds = [...new Set(rows.map((row) => row.backlogId))];
  if (backlogIds.length === 0) return rows;

  const rifiuti = await db
    .select({
      backlogId: schema.ownershipRejections.backlogId,
      platformSlug: schema.ownershipRejections.platformSlug,
      store: schema.ownershipRejections.store,
      storeAccountId: schema.ownershipRejections.storeAccountId,
      medium: schema.ownershipRejections.medium,
    })
    .from(schema.ownershipRejections)
    .where(inArray(schema.ownershipRejections.backlogId, backlogIds));

  if (rifiuti.length === 0) return rows;

  const rifiutate = new Set(rifiuti.map(chiavePossesso));
  return rows.filter((row) => !rifiutate.has(chiavePossesso(row)));
}

/**
 * Scrive i possessi che mancano e aggiorna il tempo di gioco di quelli che ci sono.
 *
 * Idempotente per costruzione: la chiave è `(backlog, piattaforma, store,
 * account, supporto)`, e il vincolo è `NULLS NOT DISTINCT` — senza, "PC /
 * nessuno store" si potrebbe inserire due volte perché in Postgres i NULL sono
 * tutti diversi fra loro.
 *
 * Sul conflitto aggiorna **solo** le ore, l'abbonamento (e ne azzera la fine),
 * la data d'acquisto e la pagina del negozio: il supporto sta nella chiave, quindi una riga non lo
 * cambia mai — cambiarlo vorrebbe dire che è un'altra copia, e un'altra copia
 * è un'altra riga.
 */
export async function ensureOwnerships(
  rows: OwnershipUpsert[],
  // Spento da chi sposta copie che hanno già il loro storico: lo portano loro,
  // con `absorbCopyEntries`, invece di farlo ripartire come un totale nuovo.
  { recordPlaytime = true }: { recordPlaytime?: boolean } = {},
) {
  if (rows.length === 0) return { created: 0 };

  let created = 0;

  for (const page of chunk(fondiDoppioni(rows), WRITE_CHUNK)) {
    const scritte = await togliGiaPossedute(await togliRifiutati(page));
    if (scritte.length === 0) continue;

    await adottaPossessiMenoSpecifici(scritte);
    const orePrima = recordPlaytime ? await playtimeOfCopies(scritte) : null;

    const inserted = await db
      .insert(schema.ownerships)
      .values(
        scritte.map((row) => ({
          backlogId: row.backlogId,
          platformSlug: row.platformSlug,
          store: row.store ?? null,
          storeAccountId: row.storeAccountId ?? null,
          playtimeMinutes: row.playtimeMinutes ?? null,
          lastPlayedAt: row.lastPlayedAt ?? null,
          acquiredAt: row.acquiredAt ?? null,
          subscription: row.subscription ?? null,
          medium: row.medium ?? null,
          storePage: row.storePage ?? null,
        })),
      )
      .onConflictDoUpdate({
        target: [
          schema.ownerships.backlogId,
          schema.ownerships.platformSlug,
          schema.ownerships.store,
          schema.ownerships.storeAccountId,
          schema.ownerships.medium,
        ],
        set: {
          // COALESCE e non assegnazione secca: se questa scrittura non porta le
          // ore, restano quelle che c'erano.
          playtimeMinutes: sql`coalesce(excluded.playtime_minutes, ${schema.ownerships.playtimeMinutes})`,
          lastPlayedAt: sql`coalesce(excluded.last_played_at, ${schema.ownerships.lastPlayedAt})`,
          // Solo indietro: `least` in Postgres ignora i NULL, quindi un import
          // che la data non la porta non cancella quella che c'era.
          acquiredAt: sql`least(excluded.acquired_at, ${schema.ownerships.acquiredAt})`,
          // **Non** in COALESCE, al contrario delle ore, ed è una differenza
          // voluta: il negozio è l'unica autorità su come possiedi quella copia,
          // e il caso che conta è quello in cui il valore **sparisce** — compri
          // un gioco che avevi col Plus, e il possesso deve smettere di dire che
          // dipende dall'abbonamento. Con COALESCE resterebbe marcato per
          // sempre. Le ore sono il caso opposto: un import che non le porta non
          // deve cancellare quelle che un altro aveva scritto.
          subscription: sql`excluded.subscription`,
          // Una copia che torna è di nuovo tua: l'abbonamento è ripartito, o
          // l'hai comprata. Vedi `pruneSubscriptionCopies`.
          subscriptionEndedAt: null,
          // In COALESCE come le ore: il reimport lo riscrive, ed è così che le
          // copie importate prima della colonna prendono il link; una
          // scrittura che non lo porta non cancella quello che c'era.
          storePage: sql`coalesce(excluded.store_page, ${schema.ownerships.storePage})`,
          // Il supporto **non c'è**, e prima c'era: è entrato nella chiave, e su
          // una riga trovata per conflitto è uguale per definizione. Il giorno
          // che il disco lo compri anche in digitale non cambia questa riga,
          // ne nasce un'altra — il disco resta sullo scaffale.
          updatedAt: new Date(),
        },
      })
      .returning({
        id: schema.ownerships.id,
        backlogId: schema.ownerships.backlogId,
        playtimeMinutes: schema.ownerships.playtimeMinutes,
        lastPlayedAt: schema.ownerships.lastPlayedAt,
      });

    if (orePrima) await recordPlaytimeChanges(orePrima, inserted);
    created += inserted.length;
  }

  // Con DO UPDATE il RETURNING rende anche le righe aggiornate, quindi questo
  // conta le scritture, non le creazioni. Chi vuole il numero esatto dei nuovi
  // possessi lo ricava dai backlog creati, che è l'unico dato che serve nel
  // resoconto.
  return { created };
}
