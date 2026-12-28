// Liste di valori condivise fra lo schema Drizzle e i client.
//
// Stanno qui e non in `packages/db` per un motivo di confine: `apps/mobile` non
// può importare `packages/db` (ci finirebbe dentro il driver Postgres), ma ha
// bisogno di sapere quali stati esistono per disegnare la UI. Questo file è dato
// puro, zero dipendenze, importabile da chiunque.
//
// `packages/db` le importa per costruire i pgEnum, così i valori restano scritti
// una volta sola: se si aggiunge uno stato qui, la migration lo vede.

export const backlogStatusValues = [
  'backlog',
  'playing',
  'played',
  // Il 100%, il platinato: oltre `played`, che resta «finito».
  'completed',
  'dropped',
  'excluded',
] as const;

export const storeValues = [
  'steam',
  'gog',
  'epic',
  'ea',
  'battlenet',
  // Ubisoft Connect (10): non si collega, i suoi giochi arrivano solo
  // dall'import da CSV. Vedi `plans/10-import-csv.md`.
  'ubisoft',
  'amazon',
  'psn',
  'xbox',
  'nintendo',
] as const;

// I negozi di cui si importa la wishlist (15e): Steam, GOG e PlayStation,
// Nintendo dal My Nintendo Store (`plans/nintendo-wishlist.md`) e Xbox dal
// link di condivisione (`plans/xbox-wishlist.md`). Gli altri non ne hanno una
// che si legga (o non si collegano ancora): per loro `accounts.syncWishlist`
// rende `BAD_REQUEST`.
export const wishlistStoreValues = [
  'steam',
  'gog',
  'psn',
  'nintendo',
  'xbox',
] as const;

// Le wishlist che legge il browser dell'utente, sulla pagina del negozio, e
// porta a PileCue: il server non ha niente con cui leggerle, quindi niente
// aggiornamento automatico. Nintendo: il login della 9d non apre il negozio, e
// la lista la legge un preferito col codice (`plans/nintendo-wishlist.md`).
export const browserWishlistStoreValues = ['nintendo'] as const;

export function needsBrowserWishlist(store: string) {
  return (browserWishlistStoreValues as readonly string[]).includes(store);
}

// Perché le voci portate dal browser non bastano: `missing` non ci sono,
// `too_long` la wishlist ha più di una pagina, e allinearla a metà toglierebbe
// le voci mancanti.
export const browserWishlistErrorValues = ['missing', 'too_long'] as const;

// Perché `accounts.syncWishlist` rifiuta una wishlist Xbox, nella `reason`:
// manca il link (mai incollato) o quello incollato non contiene un id.
export const xboxWishlistLinkErrorValues = [
  'missing_link',
  'invalid_link',
] as const;
export type XboxWishlistLinkError =
  (typeof xboxWishlistLinkErrorValues)[number];
export type BrowserWishlistError = (typeof browserWishlistErrorValues)[number];

// Perché l'ultimo import della wishlist di un account non è andato a buon fine,
// per dirlo sulla scheda. `not_visible`: Steam rende l'elenco vuoto e i «Dettagli
// dei giochi» vanno resi pubblici (o si accede con Steam). `reauth`: il
// collegamento è scaduto. `bad_link`: Xbox non legge la lista del link incollato
// (sbagliato, o di un altro account). `failed`: tutto il resto, di solito una
// rete che cade e che BullMQ riprova.
export const wishlistErrorValues = [
  'not_visible',
  'reauth',
  'bad_link',
  'failed',
] as const;

// I negozi che si possono collegare **oggi**, in ordine di comparsa.
//
// Sottoinsieme di `storeValues`, che è invece l'elenco dei posti da cui un gioco
// può provenire — compresi quelli che l'utente scrive a mano su un possesso e
// quelli che non si collegheranno mai (Ubisoft e Battle.net leggono un file del
// client installato, non una API: arrivano solo dall'import da CSV, step 10).
//
// Sta nel vocabolario e non solo nel router perché è la UI ad averne bisogno:
// `/account` disegna una scheda per ciascuno, e senza questa lista dovrebbe
// tenersene una sua che si scorderebbe di aggiornare.
export const linkableStoreValues = [
  'steam',
  'gog',
  'epic',
  'amazon',
  'psn',
  'nintendo',
  'ea',
  // Col device code (9e), non con un valore incollato: `accounts.xboxLogin`.
  'xbox',
] as const;

// Le piattaforme che l'utente spunta collegando Xbox (9e): ogni gioco prende una
// copia per ciascuna di quelle spuntate su cui gira. Collections e lo storico non
// dicono su che console si gioca, e il catalogo dice «One e Series» per quasi
// tutto. Sono slug di `platforms`.
export const xboxPlatformValues = [
  'pc_windows',
  'xbox',
  'xbox360',
  'xbox_one',
  'xbox_series',
] as const;

// La soglia «conta come giocato» di un account (plans/soglia-giocato.md): un
// gioco con almeno tanti minuti su quell'account passa da `backlog` a
// `played`. La sceglie l'utente per account, e solo dove il negozio dà i tempi
// (`playtimeStoreValues`). 0 = basta un minuto.
//
// Su Xbox (9e) c'era già, e fa anche un'altra cosa: col Game Pass non attivo
// decide quali giochi del Game Pass e Gold entrano (0 = tutti quelli avviati,
// anche senza minuti). 60 è il valore tarato sulla libreria vera
// (plans/9e-xbox.md), e vale per gli account Xbox collegati prima della soglia.
export const PLAYED_DEFAULT_MIN_MINUTES = 60;
export const PLAYED_MAX_MIN_MINUTES = 240;

// I negozi che danno i minuti giocati, e su cui quindi la soglia ha senso. GOG,
// Epic e Amazon non li danno. EA li dà solo per i giochi avviati di recente
// (una riga su 44 nella misura del 9c): c'è lo stesso, e la schermata lo dice
// accanto alla soglia.
export const playtimeStoreValues = [
  'steam',
  'psn',
  'nintendo',
  'xbox',
  'ea',
] as const;
export type PlaytimeStore = (typeof playtimeStoreValues)[number];

export function hasPlaytime(store: string): store is PlaytimeStore {
  return (playtimeStoreValues as readonly string[]).includes(store);
}

// I negozi che **si importano una volta sola**, ogni volta che l'utente
// rifà il gesto: il credenziale non si rinnova, quindi niente aggiornamento
// automatico, niente «aggiorna tutti» e niente «aggiorna» sulla scheda.
//
// EA (9c): il token di `connect/auth` dura quattro ore e rinnovarlo vorrebbe i
// cookie di ea.com, che il server non ha. Reimportare è incollare di nuovo il
// JSON sulla riga che c'è.
export const oneShotStoreValues = ['ea'] as const;

// Lo stato del collegamento a un negozio (step 9).
//
// Esiste perché dal 9a il credenziale è un token che scade e si rinnova da sé,
// e il rinnovo può fallire per sempre — password cambiata, accesso revocato,
// refresh token invalidato dal negozio. Quando succede **non fallisce il job,
// fallisce l'utente**: nessun reimport lo rimette a posto, e l'unica via
// d'uscita è che rifaccia il gesto del collegamento. Senza questo campo
// `/account` mostrerebbe un account collegato che smette e basta di
// aggiornarsi, il che è il modo peggiore di rompersi.
//
// `unlinked` è l'account che l'utente ha scollegato **tenendosi i giochi**. La
// riga sopravvive senza credenziali per una ragione sola: i possessi puntano a
// lei, e cancellarla vorrebbe dire che il backlog smette di sapere da quale dei
// due account Amazon veniva un gioco — che è esattamente il buco per cui gli
// account sono diventati più d'uno. Chi sceglie di cancellare i giochi invece
// non ha più niente da ricordare, e lì la riga sparisce davvero.
//
// Steam resta sempre `ok`: non ha credenziali che scadano.
export const storeAccountStatusValues = [
  'ok',
  'needs_reauth',
  'unlinked',
] as const;

// Gli abbonamenti da cui può arrivare il diritto di giocare a un gioco.
//
// Nasce col 9b, perché PSN è il primo negozio in cui la distinzione si vede: su
// una libreria vera **274 voci su 336 vengono da PS Plus** e 62 sono acquisti.
// Sony le manda nello stesso elenco e le marca, e buttare via quella marcatura
// vorrebbe dire non sapere più — fra sei mesi, o il giorno che l'abbonamento
// scade — quali di quei giochi erano davvero tuoi.
//
// Sta su `ownerships` e non su `backlog` per la stessa ragione delle ore: è una
// proprietà di **quella copia**. Lo stesso gioco comprato su Steam non diventa
// «da abbonamento» perché su PS5 ce l'hai col Plus. Nullo = comprato, che è il
// caso normale e non merita un valore.
//
// Cosa farne quando l'abbonamento finisce è lo **step 14**, non qui: questa
// colonna è ciò che rende quello step possibile, non la sua risposta.
//
// Un avvertimento misurato: il campo di Sony vale `PS_PLUS` sia per il gioco
// mensile riscattato — che resta tuo finché sei abbonato — sia per il catalogo
// Extra/Premium, che tuo non è mai stato. **Quella distinzione l'API non la
// fa**, e nessun valore qui può inventarla.
//
// `steam_family` arriva col 9f ed è un caso diverso: non è un abbonamento ma la
// libreria di un altro membro della famiglia Steam. Sta qui perché la domanda
// è la stessa — «questa copia è tua, o ce l'hai finché dura un diritto che non
// è tuo?» — e perché al reimport si riscrive, come `ps_plus`. Un gioco che esce
// dalla famiglia se ne va dal reimport; uno comprato poi torna nullo da solo.
//
// `ea_play` arriva col 9c: EA Play, anche quello preso dentro Game Pass, Steam o
// Epic. EA lo dice nei modi di possesso della voce (`VAULT`, `XGP_VAULT`,
// `STEAM_VAULT`…), e lo è solo se nessuno di quei modi è un acquisto.
//
// `game_pass` e `games_with_gold` arrivano col 9e (`plans/9e-xbox.md`).
// `games_with_gold`: le voci di Collections con `licensingRequired`, giocabili
// solo con l'abbonamento. `game_pass`: i giochi dello storico Xbox che
// Collections non ha (tolti i `Win32`, che sono di altri negozi), anche quelli
// usciti dal catalogo del Game Pass.
export const subscriptionValues = [
  'ps_plus',
  'steam_family',
  'ea_play',
  'game_pass',
  'games_with_gold',
] as const;

// **Su che supporto** sta una copia: un diritto digitale o un disco.
//
// Nasce col 9b, quando si è visto che i dischi PSN fra gli acquisti non ci sono
// e compaiono solo fra i giocati, con `service: other`. È la gemella di
// `subscriptionValues` e risponde a una domanda accanto: quella dice *a che
// titolo* hai la copia, questa *che cosa* hai in mano. Un disco non scade con
// l'abbonamento e non si avvia dal negozio, e allo step 14 è la differenza fra
// togliere un gioco e toglierne uno che sta sullo scaffale.
//
// Nullo = non dichiarato, che è il caso degli inserimenti manuali: l'import dice
// sempre cosa porta, l'utente per ora no.
export const mediumValues = ['digital', 'physical'] as const;

// **Perché** uno scarto d'import non si vuole più vedere fra i «da sistemare».
//
// Quattro tipi dicono **che cos'è** la voce, e sono un fatto: che Netflix su PSN
// sia un'app è vero per chiunque. `unwanted` invece è una **preferenza** — un
// gioco vero che non si ha voglia di sistemare. La differenza non è decorativa:
// è la risposta alla domanda «è roba di uno o di tutti?» che CLAUDE.md lasciava
// aperta. Allo step 11 l'admin potrà promuovere a regola globale un fatto, mai
// una preferenza — e senza il tipo nessuna riga saprebbe dire quale dei due era.
//
// Presi dagli scarti di una libreria vera: `app` sono Netflix, Spotify, DAZN, il
// lettore multimediale; `extra` i goodies GOG, il REDkit, l'artbook di Horizon;
// `prerelease` beta, alpha, «Friend's Pass», accessi di prova e demo (le demo
// stanno qui e non in un tipo loro: nessun gesto le tratta diversamente da una
// beta, quindi è cambiata solo l'etichetta). I DLC puri non
// c'erano, ma i negozi li restituiscono e il gesto deve saperli dire.
//
// Solo sugli scarti. Un gioco del backlog si nasconde senza tipo: lì nasconderlo
// è una preferenza di vista, e il giudizio sul gioco ha già il suo posto in
// `excluded`.
// **Che cos'è** una scheda IGDB: un gioco, o qualcosa che a un gioco è
// attaccato. Lo dichiara IGDB (`game_type`) e non l'utente: è un dato, non una
// preferenza — per quella c'è `hiddenKindValues`.
//
// L'insieme è chiuso e ricalca i tipi di IGDB, tradotti una volta sola in
// `gameTypeFromIgdb` dentro `external/igdb.ts`. Un tipo che IGDB aggiungesse
// domani non sta qui e vale **null**, che è anche il valore di un gioco non
// ancora arricchito: in entrambi i casi non sappiamo, e la UI non mostra niente.
//
// `main_game` c'è ed è esplicito, perché «è un gioco principale» e «non lo
// sappiamo ancora» sono due cose diverse.
export const gameTypeValues = [
  'main_game',
  'dlc',
  'expansion',
  'standalone_expansion',
  'bundle',
  'pack',
  'episode',
  'season',
  'remake',
  'remaster',
  'expanded_game',
  'port',
  'mod',
  'fork',
  'update',
] as const;

// I link di un gioco che IGDB conosce (`websites`) e che la pagina del gioco
// mostra: il sito ufficiale, Wikipedia e i negozi. I nomi sono nostri e non
// quelli di IGDB, che traduce `external/igdb.ts`; i negozi che sono anche
// nostri hanno lo stesso nome di `storeValues`, così un link IGDB riempie il
// negozio a cui manca. Social, Twitch, Discord, Reddit e le wiki della
// community non ci sono: non aiutano a decidere cosa giocare
// (plans/link-pagina-gioco.md).
export const gameWebsiteTypeValues = [
  'official',
  'wikipedia',
  'steam',
  'gog',
  'epic',
  'psn',
  'xbox',
  'nintendo',
  'itch',
  'app_store',
  'google_play',
] as const;

export const hiddenKindValues = [
  'app',
  'dlc',
  'extra',
  'prerelease',
  'unwanted',
] as const;

// Le fonti di un voto della critica. Sottoinsieme delle fonti di dati: HLTB e
// SteamGridDB non danno voti.
//
// L'ordine qui è quello del tipo Postgres e **non** è una precedenza: cambiarlo
// vorrebbe dire ricreare l'enum nel database. Quale voto vince quando ce n'è
// più d'uno lo decide `CRITIC_PRECEDENCE` in
// `apps/api/src/services/scores.ts`, che è una lista sua proprio per non legare
// una scelta di prodotto alla forma di un tipo SQL.
export const scoreSourceValues = ['igdb', 'opencritic', 'metacritic'] as const;

// Le fonti che l'enrichment interroga, una riga di `game_sources` ciascuna.
// SteamGridDB è fra le fonti di dati ma non ha un enrichment. `nintendo_eshop`
// non porta dati: aggancia l'nsuid, che serve al prezzo (prezzi console).
export const enrichmentSourceValues = [
  'igdb',
  'hltb',
  'opencritic',
  'metacritic',
  'nintendo_eshop',
] as const;

// Le fonti esterne di cui contiamo le chiamate, al giorno (sezione Uso
// dell'admin, plans/admin-uso.md). Steam è diviso in due perché ha due limiti:
// la Web API (`api.steampowered.com`) ne dichiara uno per chiave, lo store
// (`store.steampowered.com`) nessuno ma risponde 429. I negozi collegati per
// utente (GOG, PSN, Xbox…) non ci sono: poche chiamate, e nessun limite noto.
// Ci sono invece i loro cataloghi pubblici, da cui vengono i prezzi console
// (plans/prezzi-console.md): li chiede l'apertura delle pagine.
export const apiCallSourceValues = [
  'igdb',
  'hltb',
  'metacritic',
  'opencritic',
  'wikidata',
  'itad',
  'steam_api',
  'steam_store',
  'xbox_catalog',
  'psn_store',
  'nintendo_eshop',
] as const;

// Perché una fonte è `not_found` (11a): il significato di ciascuno è sul tipo
// Postgres, in `packages/db/src/schema/sources.ts`. Come `scoreSourceValues`,
// l'ordine è quello del tipo e non si cambia.
export const sourceReasonValues = [
  'too_old',
  'no_results',
  'ambiguous',
  'year_mismatch',
  'taken',
  'gone',
  'absent',
] as const;

// Le fonti dove l'admin scrive l'id a mano (11a). IGDB no: lì l'id sta su
// `games`, e si cambia collegando il gioco.
export const manualSourceValues = [
  'hltb',
  'opencritic',
  'metacritic',
  'nintendo_eshop',
] as const;

// Le colonne della tabellina «Dati mancanti» dell'admin (11a). Il significato
// di ciascuna è in `apps/api/src/services/admin-sources.ts`.
export const missingBucketValues = [
  'pending',
  'fixable',
  'fine',
  'empty',
  'failed',
] as const;

// Tipi di attributo IGDB: generi, temi, modalita di gioco, prospettive, serie.
export const attributeKindValues = [
  'genre',
  'theme',
  'game_mode',
  'player_perspective',
  'series',
] as const;

// Le etichette di genere: un elenco chiuso nostro, non di IGDB, perché i
// generi IGDB sono larghi (Platform, Adventure) e metroidvania o soulslike non
// li hanno. Ogni gioco ne ha quante ne accendono keyword e generi IGDB e tag
// di Steam: la mappa sta nell'api (`services/genre-labels.ts`).
export const genreLabelValues = [
  'metroidvania',
  'soulslike',
  'roguelike',
  'deckbuilder',
  'survival_horror',
  'horror',
  'survival',
  'sandbox',
  'life_sim',
  'immersive_sim',
  'stealth',
  'open_world',
  'jrpg',
  'action_rpg',
  'dungeon_crawler',
  'rpg',
  'fps',
  'tps',
  'top_down_shooter',
  'shmup',
  'action_adventure',
  'platformer',
  'hack_and_slash',
  'fighting',
  'puzzle',
  'narrative_adventure',
  'visual_novel',
  'turn_based_strategy',
  'real_time_strategy',
  'tactics',
  'management',
  'simulation',
  'racing',
  'sports',
  'rhythm',
  'card_board',
  'party',
  'mmo',
  'battle_royale',
  'moba',
] as const;

// Come un altro gioco è legato a questo, secondo IGDB: il gioco da cui discende
// (`parent`), i suoi remake, i suoi remaster, le sue edizioni estese, i giochi
// simili. L'ordine conta, perché la pagina ordina seguendo l'enum: il padre
// esce per primo e i simili restano in fondo.
export const relatedKindValues = [
  'parent',
  'remake',
  'remaster',
  'expanded',
  'similar',
] as const;

// Tag e categorie personali dell'utente. Sono due tipi della stessa cosa — una
// parola che l'utente attacca a un gioco suo — e per questo stanno in una
// tabella sola distinta da `kind`, come `igdb_attributes` fa con generi e temi.
//
// La distinzione è d'uso, non di forma: la categoria raggruppa ("GDR lunghi"),
// il tag qualifica ("quando sono stanco"). Tenerle separate serve allo step 7,
// dove filtrare per categoria e filtrare per tag sono due gesti diversi.
export const userTagKindValues = ['tag', 'category'] as const;

// Che cosa è una riga di `playlists` (step 15a, 15b): una query salvata sul
// backlog (`filter`) o una lista di giochi scelti a mano, che non sono nel
// backlog (`wishlist`), o la wishlist di un negozio (`store_wishlist`, step 15e):
// una lista di sola lettura legata a un account, che l'import allinea al negozio.
// O una playlist aperta (`curated`, step 15f): giochi scelti a mano, nell'ordine
// voluto, che possono stare anche nel backlog («i 100 RPG più belli di sempre»).
// Sta nel vocabolario perché l'enum del database e il client devono conoscerlo
// senza poter importare `@repo/db`.
export const playlistKindValues = [
  'filter',
  'wishlist',
  'store_wishlist',
  'curated',
] as const;

// Come si ordina una lista (step 15b). Sono i dati del gioco, più la data in cui
// è entrato nella lista: una lista non ha stato, voto personale né possessi.
export const wishlistSortValues = [
  'addedAt',
  'name',
  'released',
  'duration',
  'criticRating',
] as const;

// Le chiavi di ordinamento del backlog (step 7). Stanno nel vocabolario e non
// solo nello schema Zod perché il client deve poterle enumerare per costruire la
// tendina, e perché i parser dell'URL vogliono la lista, non il tipo.
export const backlogSortValues = [
  'addedAt',
  'name',
  'released',
  'duration',
  'rating',
  'criticRating',
  'lastPlayed',
  'playtime',
  'status',
] as const;

export const sortDirectionValues = ['asc', 'desc'] as const;

// Quale tempo di HLTB misura il filtro della durata: le quattro colonne di
// `games`, con la storia principale come default.
export const durationBasisValues = [
  'main',
  'plus',
  'completionist',
  'allStyles',
] as const;

/**
 * Ogni quanti giorni un account si aggiorna da solo, per negozio.
 *
 * PSN è l'unico dove la soglia non è una questione di freschezza: il refresh
 * token dura **dieci giorni** che ripartono a ogni rinnovo, e senza un import
 * che rinnovi l'account muore da solo. Tre giorni lasciano spazio a due giri
 * andati male prima della scadenza.
 *
 * Gli altri a una settimana. **Non è la freschezza**: chi compra un gioco
 * spesso lo vuole giocare subito, e il gioco comprato stamattina deve essere
 * nel backlog stasera. Quella la dà l'apertura dell'app, che reimporta gli
 * account più vecchi di un'ora (`enqueueImportsOnOpen` in `apps/api`). Questa
 * soglia serve a chi non apre l'app: tiene vivi i collegamenti — GOG in
 * pratica non scade e Amazon non ruota — e le librerie di chi non c'è. Epic **non è misurato**: la durata
 * del suo refresh token la dichiara la risposta, e da ora la si tiene nel
 * credenziale (`refreshExpiresAt`) — se venisse fuori sotto la settimana, è
 * questa la riga da cambiare.
 *
 * Sta qui e non in `apps/api` perché la UI la mostra: «PSN ogni tre giorni»
 * scritto a mano nelle traduzioni sarebbe il secondo posto da tenere allineato.
 */
export const AUTO_SYNC_EVERY_DAYS: Record<
  Exclude<
    (typeof linkableStoreValues)[number],
    (typeof oneShotStoreValues)[number]
  >,
  number
> = {
  steam: 7,
  gog: 7,
  epic: 7,
  amazon: 7,
  psn: 3,
  nintendo: 7,
  xbox: 7,
};

/**
 * Da dove viene una riga dello storico del tempo di gioco: la differenza fra
 * due import di un negozio, o una partita segnata a mano.
 */
export const playEntrySourceValues = ['store', 'manual'] as const;

export type BacklogStatus = (typeof backlogStatusValues)[number];
export type PlayEntrySource = (typeof playEntrySourceValues)[number];
export type UserTagKind = (typeof userTagKindValues)[number];
export type WishlistSort = (typeof wishlistSortValues)[number];
export type AttributeKind = (typeof attributeKindValues)[number];
export type GenreLabel = (typeof genreLabelValues)[number];
export type RelatedKind = (typeof relatedKindValues)[number];
export type Store = (typeof storeValues)[number];
export type WishlistStore = (typeof wishlistStoreValues)[number];
export type WishlistError = (typeof wishlistErrorValues)[number];
export type LinkableStore = (typeof linkableStoreValues)[number];
export type OneShotStore = (typeof oneShotStoreValues)[number];
export type XboxPlatform = (typeof xboxPlatformValues)[number];

/** Un negozio che si importa una volta sola: vedi `oneShotStoreValues`. */
export const isOneShotStore = (store: Store): store is OneShotStore =>
  (oneShotStoreValues as readonly string[]).includes(store);
export type StoreAccountStatus = (typeof storeAccountStatusValues)[number];
export type ScoreSource = (typeof scoreSourceValues)[number];
export type DurationBasis = (typeof durationBasisValues)[number];
export type EnrichmentSource = (typeof enrichmentSourceValues)[number];
export type ApiCallSource = (typeof apiCallSourceValues)[number];
export type SourceReason = (typeof sourceReasonValues)[number];
export type ManualSource = (typeof manualSourceValues)[number];
export type MissingBucket = (typeof missingBucketValues)[number];
export type Subscription = (typeof subscriptionValues)[number];
export type Medium = (typeof mediumValues)[number];
export type HiddenKind = (typeof hiddenKindValues)[number];
export type GameType = (typeof gameTypeValues)[number];
export type GameWebsiteType = (typeof gameWebsiteTypeValues)[number];
