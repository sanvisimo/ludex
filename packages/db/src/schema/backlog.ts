import { backlogStatusValues } from '@repo/contracts/vocabulary';
import {
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

import { user } from './auth';
import { games, medium, store, subscription } from './games';
import { storeAccounts } from './imports';
import { platforms } from './platforms';
import { timestamps } from './timestamps';

// `excluded` ("non voglio giocarlo") è uno stato, non una tabella a parte: è un
// segnale negativo esplicito e allo step 12 vale più di molte valutazioni
// positive.
// Valori da @repo/contracts, vedi il commento su `store` in games.ts.
export const backlogStatus = pgEnum('backlog_status', backlogStatusValues);

// L'esistenza della riga È il possesso: nessun flag "posseduto". La wishlist è
// una tabella separata, così ogni query qui resta semplice.
export const backlog = pgTable(
  'backlog',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // text e non uuid: gli id di Better Auth sono stringhe.
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    gameId: uuid('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    status: backlogStatus('status').notNull().default('backlog'),

    // --- campi personali (step 5) ---
    // Stanno qui e non su `ownerships` perché sono un giudizio sul gioco, non
    // sulla copia: la stessa recensione non cambia se ce l'hai anche su GOG.
    //
    // Da 0.5 a 5 a mezze stelle: dieci valori. `real` e non un intero in mezzi
    // punti perché 0.5 è esattamente rappresentabile in virgola mobile, quindi i
    // confronti del filtraggio (step 7) restano esatti senza dover tradurre la
    // scala a ogni lettura. Nullo = non votato, che è diverso da votato male.
    rating: real('rating'),
    // Testo libero. È l'unico campo non strutturato ammesso, e proprio perché è
    // testo per l'utente non diventa un campo su cui filtrare o ragionare.
    notes: text('notes'),
    // Nascosto dalla lista. **Il possesso resta**: il gioco è tuo, e allo
    // scollegamento di un account si conta fra quelli che spariscono. Per
    // questo il campo sta qui e non su `ownerships`.
    //
    // Non è `excluded`, e fonderli sarebbe l'errore: `excluded` è un giudizio
    // sul gioco e allo step 13 pesa più di molte valutazioni positive, questo è
    // una preferenza di vista — il motore non lo propone, ma non ne impara
    // niente. Sopravvive ai reimport da solo, perché `ensureBacklogEntries` le
    // righe esistenti non le tocca.
    hiddenAt: timestamp('hidden_at'),
    // Quando il gioco è entrato nella libreria dell'utente, che non è quando
    // l'import ha scritto la riga: `createdAt` su una libreria importata è lo
    // stesso istante per mille giochi.
    //
    // La scrive l'import dove il negozio la dà (Epic, Amazon, GOG), sempre come
    // `least` fra quella che c'è e la più vecchia delle copie
    // (`ownerships.acquiredAt`): fra due negozi vince il primo acquisto, e una
    // correzione a mano più vecchia sopravvive al reimport. Dove il negozio non
    // la dà (Steam, PSN) resta quella dell'import, e si corregge dal form.
    addedAt: timestamp('added_at').defaultNow().notNull(),
    // «Giocato l'ultima volta» scritto dall'utente. Quella dei negozi sta sulle
    // copie (`ownerships.lastPlayedAt`): la scheda mostra la più recente.
    lastPlayedAt: timestamp('last_played_at'),

    ...timestamps,
  },
  (table) => [
    // Una riga per gioco/utente: stato, voto e note non si duplicano.
    unique('backlog_user_id_game_id_key').on(table.userId, table.gameId),
    // Il filtro per utente è una JOIN backlog → games, parte sempre da qui.
    index('backlog_user_id_idx').on(table.userId),
    // Il vincolo sta nel database e non solo in Zod: `rating` lo scrivono anche
    // i test e gli script, che non passano dal contratto.
    check(
      'backlog_rating_scale',
      sql`${table.rating} is null or (${table.rating} >= 0.5 and ${table.rating} <= 5 and (${table.rating} * 2) = floor(${table.rating} * 2))`,
    ),
  ],
);

// I possessi stanno a parte così stato e voto non si duplicano per piattaforma.
// Una riga per (backlog, piattaforma, store): su PC lo stesso gioco può stare su
// Steam *e* GOG. La piattaforma è il filtro hard ("stasera ho la Switch accesa"),
// lo store dice da dove lanciarlo e da quale import proviene.
export const ownerships = pgTable(
  'ownerships',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    backlogId: uuid('backlog_id')
      .notNull()
      .references(() => backlog.id, { onDelete: 'cascade' }),
    platformSlug: text('platform_slug')
      .notNull()
      .references(() => platforms.slug),
    // Vuoto sugli inserimenti manuali: si sa su che console ci giochi, non
    // necessariamente da dove viene la copia.
    store: store('store'),
    // **Da quale account** viene questa copia. Nullo sugli inserimenti manuali,
    // che un account non ce l'hanno, e nullo su tutto ciò che è stato importato
    // prima che gli account fossero più d'uno.
    //
    // È la riga che risponde a due domande insieme: scollegando un account si sa
    // esattamente quali possessi erano suoi, e avendo due account Amazon si sa
    // da quale dei due lanciare il gioco. `store` resta accanto e non diventa
    // ridondante: sugli inserimenti manuali è l'unica cosa che c'è, ed è la
    // colonna su cui filtra la ricerca dello step 7.
    //
    // `restrict` e non `cascade`: quale dei due rami dello scollegamento si sta
    // percorrendo lo decide l'utente, non la foreign key. Cancellare i possessi
    // è una scelta esplicita, e un `cascade` la farebbe di nascosto anche
    // quando l'utente ha chiesto di tenersi i giochi.
    storeAccountId: uuid('store_account_id').references(
      () => storeAccounts.id,
      {
        onDelete: 'restrict',
      },
    ),
    // Ore giocate e ultima partita, come le riporta il negozio da cui viene
    // l'import. Stanno qui e non su `backlog` perche' sono una proprieta' di
    // *questa copia*: lo stesso gioco su GOG avrebbe le sue.
    //
    // Sono dato oggettivo del negozio, non un campo personale dello step 5, e
    // restano nulli sugli inserimenti manuali. Non si usano per indovinare lo
    // stato: due ore su un GDR da sessanta non vogliono dire "giocato", e
    // `played` allo step 12 pesa.
    playtimeMinutes: integer('playtime_minutes'),
    lastPlayedAt: timestamp('last_played_at'),
    // Quando **questa copia** è entrata nella libreria del negozio: lo stesso
    // gioco su GOG nel 2019 e su Epic nel 2022 ha due date, una per riga.
    // `backlog.addedAt` è la più vecchia fra queste e la sua, vedi
    // `advanceAddedAt`.
    //
    // Nulla dove il negozio non la dà (Steam, PSN) e sugli inserimenti manuali.
    // Un reimport la porta solo indietro, come quella del gioco.
    acquiredAt: timestamp('acquired_at'),
    // **Questa copia è tua, o ce l'hai finché paghi?**
    //
    // Nullo = comprata, che è il caso normale. Valorizzato = il diritto viene da
    // un abbonamento, e il giorno che finisce quella riga dice il falso.
    //
    // Sta qui e non su `backlog` per la stessa ragione delle ore: è una
    // proprietà della copia, non un giudizio sul gioco. Lo stesso titolo
    // comprato su Steam resta comprato anche se su PS5 ce l'hai col Plus.
    //
    // Nasce col 9b perché PSN è il primo posto in cui la cosa si vede: su una
    // libreria vera sono 274 righe su 336. Cosa farne quando l'abbonamento
    // finisce lo dice lo step 14, nella colonna qui sotto.
    subscription: subscription('subscription'),
    // **Quando l'abbonamento ha smesso di coprire questa copia** (step 14).
    // Nulla = attivo, o comprata.
    //
    // La scrive `pruneSubscriptionCopies`, sull'unico caso in cui una copia
    // uscita non si cancella: è l'ultima del gioco e la riga ha dati
    // dell'utente — voto, note, tag, stato —, che non spariscono perché è
    // finito il Plus. La copia resta e dice «non più tua»; la data è quella del
    // primo import che non l'ha vista, e non si sposta ai successivi.
    //
    // Il reimport che ritrova il gioco la azzera: l'abbonamento è ripartito.
    // Una copia marcata non conta per il filtro della piattaforma — stasera
    // non la puoi avviare — ma si vede ovunque il resto: è ancora una copia,
    // e cancellarla avrebbe portato via la riga con i dati sopra.
    subscriptionEndedAt: timestamp('subscription_ended_at'),
    // **Disco o digitale?** Nullo = non dichiarato: le righe di prima che il
    // campo si potesse scrivere a mano, e chi non se ne cura.
    //
    // L'import lo dice sempre: `digital` per ogni libreria di un negozio, che
    // è fatta di diritti digitali, `physical` per i dischi PSN, che dalla
    // libreria non passano e arrivano dall'elenco dei giocati.
    //
    // **Entra nella chiave del vincolo**, ed è la cosa da capire di questa
    // colonna: non descrive com'è fatta una copia, dice *quale* copia è. Il
    // disco sullo scaffale e il diritto sul Plus sono due copie dello stesso
    // gioco sulla stessa console, esattamente come Steam e GOG sono due copie
    // sullo stesso PC, e stanno su due righe.
    //
    // Non sono simmetriche, ed è il motivo per cui la chiave è larga: a
    // sparire è sempre il digitale — l'abbonamento finisce, il gioco esce dal
    // negozio — mentre un disco che l'import non vede più non è un disco che
    // non hai, è un disco che Sony non ha modo di dichiarare. Con la chiave
    // stretta l'arrivo di un diritto digitale riscriveva la riga e il disco
    // spariva dal database: è la storia di God of War (2018), comprato su
    // disco e poi finito nel catalogo Plus.
    medium: medium('medium'),
    // Dove sta **questa copia** sul negozio: il pezzo di indirizzo che il
    // negozio dà, e non l'URL intero, che si compone al momento di mostrarlo
    // (`storePageUrl` in `@repo/contracts`). Steam `app/{appid}`, GOG l'`url`
    // del prodotto, PSN `product/{id}` per gli acquisti e `concept/{id}` per i
    // dischi, che arrivano dall'elenco dei giocati.
    //
    // Sta qui e non su `external_ids` perché il link è della copia e viene da
    // ciò da cui la copia è nata: su PSN `external_ids` tiene il `titleId`, che
    // nessuna pagina del negozio usa. Nullo sugli inserimenti manuali, su Epic
    // e Amazon, e sulle copie importate prima della colonna finché il loro
    // account non si reimporta.
    storePage: text('store_page'),
    ...timestamps,
  },
  (table) => [
    // NULLS NOT DISTINCT perché store e account sono nullable: con il
    // comportamento standard di Postgres i NULL sono tutti diversi fra loro, e
    // "PC / nessuno store" si potrebbe inserire due volte sullo stesso gioco.
    //
    // Account e supporto sono **dentro la chiave** per la stessa ragione: lo
    // stesso gioco su due account Amazon, o su disco e in digitale sulla stessa
    // console, sono due copie, e fonderle vorrebbe dire non sapere più da quale
    // delle due si parte. Il rovescio è che un possesso inserito a mano (account
    // nullo, e supporto nullo finché non lo si dichiara) e uno importato non
    // sono più la stessa riga — vedi `ensureOwnerships`, che prima di scrivere
    // adotta quello a mano invece di sdoppiarlo.
    unique('ownerships_backlog_platform_store_key')
      .on(
        table.backlogId,
        table.platformSlug,
        table.store,
        table.storeAccountId,
        table.medium,
      )
      .nullsNotDistinct(),
    index('ownerships_backlog_id_idx').on(table.backlogId),
  ],
);

/**
 * I possessi che l'utente ha tolto, e che l'import non deve rimettere.
 *
 * Cancellare una riga di `ownerships` da sola non basta, ed è la stessa
 * lezione di `dismiss` sugli scarti: il prossimo import la ricrea, e su PSN
 * l'aggiornamento automatico gira ogni tre giorni. Misurato sulla libreria di
 * prova, 2390 possessi su 2392 vengono da un import — una rimozione senza
 * memoria sarebbe un bottone che non fa niente.
 *
 * La memoria sta **qui e non su `ownerships`**, come una colonna `removed_at`
 * su una riga che resta. Le due tengono lo stesso fatto, ma il flag andrebbe
 * escluso da ogni lettura dei possessi — la ricerca, il pannello dei filtri, i
 * conteggi dello scollegamento — e una lettura dimenticata mostrerebbe un
 * possesso che l'utente ha tolto. Così invece la riga non c'è davvero: nessuna
 * di quelle letture cambia, e se il rifiuto non mordesse il danno sarebbe un
 * possesso di troppo, che si vede e si toglie di nuovo.
 *
 * Il caso per cui esiste sono i dischi dedotti: un giocato PSN con
 * `service: other` entra come copia fisica, e un disco prestato da un amico
 * entra come fosse tuo. È il prezzo dichiarato della chiave larga, e questo è
 * il gesto che lo paga.
 */
export const ownershipRejections = pgTable(
  'ownership_rejections',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    backlogId: uuid('backlog_id')
      .notNull()
      .references(() => backlog.id, { onDelete: 'cascade' }),
    platformSlug: text('platform_slug')
      .notNull()
      .references(() => platforms.slug),
    store: store('store'),
    // `cascade` e non `restrict` come sul possesso, ed è la differenza fra
    // ricordare una copia e ricordare di non volerla: i possessi sopravvivono
    // allo scollegamento «tieni i giochi» perché sono roba dell'utente, e per
    // quello la riga dell'account non si cancella. Quando invece si cancella
    // davvero — lo scollegamento «cancella i giochi» — di quell'account non
    // resta niente da importare, e un rifiuto che lo nomina non ha più nessuno
    // da fermare.
    storeAccountId: uuid('store_account_id').references(
      () => storeAccounts.id,
      { onDelete: 'cascade' },
    ),
    medium: medium('medium'),
    ...timestamps,
  },
  (table) => [
    // **La stessa chiave del vincolo sui possessi**, `NULLS NOT DISTINCT`
    // compreso: un rifiuto che non combacia riga per riga non ferma niente, e
    // la riga che deve fermare è quella che `ensureOwnerships` sta per
    // scrivere.
    unique('ownership_rejections_key')
      .on(
        table.backlogId,
        table.platformSlug,
        table.store,
        table.storeAccountId,
        table.medium,
      )
      .nullsNotDistinct(),
  ],
);
