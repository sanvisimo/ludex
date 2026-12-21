import {
  type GameWebsiteType,
  gameTypeValues,
  genreLabelValues,
  mediumValues,
  storeValues,
  subscriptionValues,
} from '@repo/contracts/vocabulary';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { scoreSource } from './data-source';
import { timestamps } from './timestamps';

// Negozi da cui un gioco può provenire. Serve a due cose che oggi hanno la stessa
// lista: da dove si lancia il gioco (`ownerships.store`) e in che namespace vive
// un id esterno (`external_ids.source`). Quando arriveranno sorgenti che non sono
// negozi — HLTB e OpenCritic, step 6 e 8 — `external_ids.source` vorrà un enum
// suo e le due cose si separeranno.
//
// I valori arrivano da @repo/contracts perché servono anche a web e mobile, che
// non possono importare questo package.
export const store = pgEnum('store', storeValues);

// Da quale abbonamento viene il diritto di giocare a una copia. Valori da
// @repo/contracts, vedi il commento su `store`. Sta qui e non in backlog.ts,
// dove lo usa `ownerships`, perché lo usa anche `unresolved_imports`
// (imports.ts), che backlog.ts importa: definito là sarebbe un import circolare.
export const subscription = pgEnum('subscription', subscriptionValues);

// Disco o digitale. Valori da @repo/contracts; qui per la stessa ragione.
export const medium = pgEnum('medium', mediumValues);

// Che cos'è la scheda: un gioco, un DLC, un bundle… Lo dice IGDB, i valori
// stanno in @repo/contracts come gli altri enum.
export const gameType = pgEnum('game_type', gameTypeValues);

export const genreLabel = pgEnum('genre_label', genreLabelValues);

// Condivisa fra tutti gli utenti: se l'utente 2 importa un gioco già presente
// riusa questa riga e l'enrichment si paga una volta sola. Per questo qui NON
// c'è userId — il possesso sta su `backlog`.
export const games = pgTable(
  'games',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Chiave esterna canonica, ma nullable: un gioco inserito a mano e non
    // ancora risolto su IGDB è legittimo. Nessuna query può quindi dare per
    // scontato che i metadata siano popolati.
    igdbId: integer('igdb_id').unique(),
    // Lo slug IGDB ("hollow-knight"). È l'indirizzo con cui Wikidata riconosce
    // un gioco, e da lì arriva l'id OpenCritic senza spendere una ricerca — la
    // risorsa scarsa dello step 8. Vale per ogni negozio, al contrario
    // dell'appid Steam: un gioco comprato su Epic si aggancia allo stesso modo.
    //
    // **Non è unique**, al contrario di `igdbId`: IGDB riscrive lo slug quando
    // rinomina un gioco, e il vecchio può finire a un altro. Un vincolo qui
    // trasformerebbe quel giorno in un enrichment che fallisce per sempre su un
    // gioco valido. L'identità resta l'id numerico; questo è solo un indirizzo.
    igdbSlug: text('igdb_slug'),
    name: text('name').notNull(),
    // Il nostro slug, quello dei link (`/games/hollow-knight`). Si calcola dal
    // nome quando la riga nasce e **non cambia più**, nemmeno se l'enrichment
    // corregge il nome: un link non deve rompersi (12f). Ai doppioni l'anno di
    // uscita, poi l'id IGDB: la regola sta in `apps/api/src/services/game-slug.ts`.
    //
    // Unique al contrario di `igdbSlug`, perché questo lo scriviamo solo noi.
    slug: text('slug').notNull().unique(),

    // --- metadati, popolati dall'enrichment dello step 3 ---
    // Tutti nullable: un gioco esiste prima di essere arricchito, e le fonti
    // arrivano in momenti diversi. Che cosa sia gia stato preso lo dice
    // `game_sources`, non il fatto che una colonna sia piena.
    summary: text('summary'),
    firstReleaseDate: timestamp('first_release_date'),
    // Che cos'è questa scheda, secondo IGDB. Null = non ancora arricchito, o un
    // tipo che IGDB ha aggiunto dopo di noi: in entrambi i casi «non lo so».
    //
    // Sta qui e non è una scelta dell'utente: un DLC finito nel backlog perché
    // l'import ha agganciato la sua scheda è un dato sbagliato, non una
    // preferenza — per quella c'è `backlog.hidden_at`.
    gameType: gameType('game_type'),
    // Il gioco a cui questa scheda è attaccata, per DLC ed espansioni: l'id
    // IGDB, non il nostro UUID, perché il gioco padre può non essere ancora in
    // `games` — e una FK verso una riga che non c'è impedirebbe di scrivere il
    // figlio. Arriva con la stessa richiesta dell'enrichment, quindi non costa
    // niente; a usarlo sarà chi vorrà mostrare «DLC di The Witcher 3».
    parentIgdbId: integer('parent_igdb_id'),
    // Le piattaforme su cui IGDB dice che il gioco è uscito, come id IGDB e non
    // come nostri slug: la traduzione la fa chi confronta, con la tabella
    // `platforms` (vedi `copy-platforms.ts` in apps/api). Servono a una
    // domanda sola (9b PSN): una copia su una console dove il gioco non è mai
    // uscito è un collegamento sbagliato — l'Harry Potter del 2001 su PS5.
    //
    // Null vuol dire «non ancora chiesto a IGDB», la lista vuota «IGDB non ne
    // ha»: la stessa distinzione dei media qui sotto, e su questi due stati
    // lavora l'arnese che li riempie sui giochi arricchiti prima della colonna.
    platformIgdbIds: integer('platform_igdb_ids').array(),
    // IGDB restituisce un `image_id`: l'URL si compone al momento di mostrarlo,
    // scegliendo la dimensione. Salvare l'URL gia fatto vincolerebbe al formato.
    coverImageId: text('cover_image_id'),
    coverWidth: integer('cover_width'),
    coverHeight: integer('cover_height'),

    // --- media e autori, per la pagina del gioco (12d) ---
    //
    // Array e non tabelle: si mostrano e basta, nessuno ci filtra o ci
    // ordina. Generi e temi hanno una tabella perché alimentano i filtri;
    // questi no.
    //
    // Null vuol dire «non ancora chiesto a IGDB», la lista vuota «IGDB non ne
    // ha»: è la stessa distinzione degli altri metadati, e su questi due stati
    // lavora l'arnese che li riempie sui giochi arricchiti prima delle colonne.
    //
    // Gli `image_id` come per la copertina: l'URL si compone al momento di
    // mostrarlo, scegliendo la dimensione.
    artworkImageIds: text('artwork_image_ids').array(),
    screenshotImageIds: text('screenshot_image_ids').array(),
    // I video sono di YouTube: l'id è quello del video, il nome è come IGDB
    // lo chiama («Trailer», «Gameplay»…), e può mancare.
    videos: jsonb('videos').$type<{ videoId: string; name: string | null }[]>(),
    developers: text('developers').array(),
    publishers: text('publishers').array(),
    // I link del gioco secondo IGDB (`websites`), solo i tipi che la pagina
    // mostra e coi nomi nostri (`gameWebsiteTypeValues`), uno per tipo. Per un
    // negozio vince il link che abbiamo noi (`storeGameUrl`): questo riempie
    // dove manca. Null e lista vuota come sopra; l'arnese è `igdb:websites`.
    websites:
      jsonb('websites').$type<{ type: GameWebsiteType; url: string }[]>(),

    // --- voto della critica: il numero su cui si filtra e si ordina ---
    //
    // I voti veri stanno in `game_scores`, una riga per fonte e per
    // piattaforma. Questi due sono la **denormalizzazione** di quella tabella:
    // il miglior voto complessivo che abbiamo per questo gioco, con la fonte da
    // cui viene, ricalcolati in coda a ogni enrichment secondo una precedenza
    // scritta in un punto solo (Metacritic → IGDB). OpenCritic non entra: è
    // il numero che mostrano le card, e il suo voto vorrebbe accanto nome e
    // link, che su una card non stanno (12e, migration 0028).
    //
    // Esistono per lo step 7: il filtro "sopra 80" e l'ordinamento per voto
    // critica leggono una colonna indicizzabile invece di infilare tre
    // sottoquery correlate nella query di ricerca, che è già la più complessa
    // del progetto. Il prezzo è che vanno ricalcolati a ogni scrittura di
    // `game_scores` — e per questo il ricalcolo sta nella stessa transazione,
    // non in un passo che si può dimenticare.
    //
    // `criticScoreSource` non è decorazione: senza, la scheda mostrerebbe un
    // numero senza poter dire di chi è, e Metacritic e IGDB non stanno sulla
    // stessa scala.
    criticScore: real('critic_score'),
    criticScoreSource: scoreSource('critic_score_source'),

    // --- durate HowLongToBeat, popolate dall'enrichment dello step 6 ---
    //
    // In minuti e non in secondi, che è come li dà HLTB: la precisione al
    // secondo su una media di migliaia di segnalazioni è finta, e
    // `ownerships.playtimeMinutes` è già in minuti — allo step 7 il filtro
    // "stasera ho due ore" confronta le stesse unità senza conversioni.
    hltbMainMinutes: integer('hltb_main_minutes'),
    hltbPlusMinutes: integer('hltb_plus_minutes'),
    hltbCompletionistMinutes: integer('hltb_completionist_minutes'),
    hltbAllStylesMinutes: integer('hltb_all_styles_minutes'),

    // Quante segnalazioni stanno dietro ciascuna media. Non è statistica per la
    // statistica: una durata con tre segnalazioni è rumore e una con tremila no,
    // e allo step 12 le due cose non possono pesare uguale. I quattro conteggi
    // divergono parecchio sullo stesso gioco (Hollow Knight: 2739 sulla storia
    // principale, 9418 sul totale), quindi non se ne può tenere uno solo.
    hltbMainCount: integer('hltb_main_count'),
    hltbPlusCount: integer('hltb_plus_count'),
    hltbCompletionistCount: integer('hltb_completionist_count'),
    hltbAllStylesCount: integer('hltb_all_styles_count'),

    // Che tipo di tempi ha senso leggere su questo gioco. Servono a distinguere
    // "non ha una fine" da "durata non ancora presa", che senza sarebbero la
    // stessa colonna vuota — e soprattutto a non leggere come durata un numero
    // che durata non è: Counter-Strike 2 riporta 143 ore di "storia
    // principale", che sono tempo investito. Come trattarli l'ha deciso lo
    // step 7: il filtro sulla durata lascia fuori chi una fine non ce l'ha. Qui
    // si salva il dato grezzo e ciò che serve a interpretarlo.
    hltbHasSolo: boolean('hltb_has_solo'),
    hltbHasCoop: boolean('hltb_has_coop'),
    hltbHasVersus: boolean('hltb_has_versus'),

    // Le etichette di genere, dal nostro elenco chiuso: dai tag di Steam se ne
    // accendono, altrimenti da keyword, generi e temi IGDB
    // (`services/genre-labels.ts`). Null vuol dire «non ancora calcolate», la
    // lista vuota «nessuna fonte ne accende»: su questi due stati lavora
    // l'arnese `igdb:genres`.
    genreLabels: genreLabel('genre_labels').array(),

    ...timestamps,
  },
  (table) => [
    // Ordinamento del catalogo pubblico: ultimi giochi conosciuti da Ludex.
    index('games_created_at_idx').on(table.createdAt),
    // Il filtro «tutte queste etichette» è un `@>` sull'array.
    index('games_genre_labels_idx').using('gin', table.genreLabels),
  ],
);

// Mappa Steam appid, GOG, PSN, Xbox… tutti sulla stessa riga `games`. Ogni nuova
// libreria importabile aggiunge righe qui, non colonne a `games`.
export const externalIds = pgTable(
  'external_ids',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    gameId: uuid('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    source: store('source').notNull(),
    externalId: text('external_id').notNull(),
    // Il nome che il negozio dà a questo id, come l'ha visto l'ultimo import.
    //
    // Serve all'admin: due id Epic sullo stesso gioco — il gioco e un DLC
    // agganciato male — sono due codici di 32 caratteri, e su Epic e Amazon
    // non c'è nemmeno una pagina del negozio da aprire per capire quale sia
    // quale. Nullo dove l'id l'ha portato IGDB e nessuno l'ha ancora importato.
    storeTitle: text('store_title'),
    // La copertina che il negozio dà a questo id, dallo stesso import.
    //
    // Il titolo da solo non basta: Epic chiama *Aiko's Choice* col nome del
    // gioco base, ma la copertina la manda giusta. Nulla su Steam, dove la si
    // compone dall'appid (`storeCoverUrl`), e dove il negozio non la manda.
    storeImageUrl: text('store_image_url'),
    // L'anno d'uscita che il negozio dà a questo id, dallo stesso import. Lo
    // danno GOG ed EA, gli altri nella libreria no. Distingue l'originale dal
    // remake che IGDB chiama allo stesso modo: _State of Mind_ del 2018 e del
    // 2022. Vedi `plans/segnala-dettagli-copia.md`.
    storeReleaseYear: integer('store_release_year'),
    ...timestamps,
  },
  (table) => [
    // Lo stesso id su Steam non può puntare a due giochi diversi.
    uniqueIndex('external_ids_source_external_id_idx').on(
      table.source,
      table.externalId,
    ),
    index('external_ids_game_id_idx').on(table.gameId),
  ],
);
