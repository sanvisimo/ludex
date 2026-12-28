import { z } from 'zod';

import {
  apiCallSourceValues,
  attributeKindValues,
  backlogSortValues,
  backlogStatusValues,
  durationBasisValues,
  enrichmentSourceValues,
  linkableStoreValues,
  gameTypeValues,
  gameWebsiteTypeValues,
  genreLabelValues,
  hiddenKindValues,
  manualSourceValues,
  mediumValues,
  missingBucketValues,
  playEntrySourceValues,
  relatedKindValues,
  scoreSourceValues,
  sortDirectionValues,
  sourceReasonValues,
  storeAccountStatusValues,
  wishlistErrorValues,
  storeValues,
  subscriptionValues,
  userTagKindValues,
  wishlistSortValues,
  xboxPlatformValues,
  PLAYED_MAX_MIN_MINUTES,
} from './vocabulary';

export const BacklogStatusSchema = z.enum(backlogStatusValues);
export const AttributeKindSchema = z.enum(attributeKindValues);
export const PlayEntrySourceSchema = z.enum(playEntrySourceValues);
export const RelatedKindSchema = z.enum(relatedKindValues);
export const StoreSchema = z.enum(storeValues);
export const LinkableStoreSchema = z.enum(linkableStoreValues);
export const StoreAccountStatusSchema = z.enum(storeAccountStatusValues);
export const WishlistErrorSchema = z.enum(wishlistErrorValues);
export const SubscriptionSchema = z.enum(subscriptionValues);
export const MediumSchema = z.enum(mediumValues);
export const XboxPlatformSchema = z.enum(xboxPlatformValues);
export const PlayedMinMinutesSchema = z
  .number()
  .int()
  .min(0)
  .max(PLAYED_MAX_MIN_MINUTES);
export const HiddenKindSchema = z.enum(hiddenKindValues);
export const GameTypeSchema = z.enum(gameTypeValues);
export const GenreLabelSchema = z.enum(genreLabelValues);
export const ScoreSourceSchema = z.enum(scoreSourceValues);
export const DurationBasisSchema = z.enum(durationBasisValues);
export const UserTagKindSchema = z.enum(userTagKindValues);

// Cinque stelle a mezze stelle: dieci valori da 0.5 a 5. Il `multipleOf` è la
// parte che conta — senza, un client potrebbe mandare 3.7 e il CHECK del
// database risponderebbe con un errore Postgres invece che con un messaggio.
export const RatingSchema = z.number().min(0.5).max(5).multipleOf(0.5);

// Le note sono l'unico campo di testo libero. Il tetto non è arbitrario: serve a
// impedire che una riga di backlog diventi un posto dove archiviare megabyte.
export const NotesSchema = z.string().trim().max(2000);

// Tag e categoria personali. Il `kind` viaggia insieme al nome perché lo stesso
// nome può esistere come tag e come categoria: sono due vocabolari distinti.
export const UserTagSchema = z.object({
  id: z.uuid(),
  kind: UserTagKindSchema,
  name: z.string(),
});

// In scrittura si mandano nome e tipo, non l'id: l'utente scrive una parola e
// non sa (né deve sapere) se quel tag esiste già. È il server a risolverla nel
// suo vocabolario, creandola se serve.
export const UserTagInputSchema = z.object({
  kind: UserTagKindSchema,
  name: z.string().trim().min(1).max(50),
});

export const PlatformSchema = z.object({
  slug: z.string(),
  name: z.string(),
  // Nullable: 17 piattaforme non hanno un id IGDB in Playnite. Vedi il commento
  // sulla tabella `platforms` in packages/db.
  igdbId: z.number().int().nullable(),
});

export const GameSchema = z.object({
  id: z.uuid(),
  // Il nostro slug, quello dei link (`/games/hollow-knight`). Nasce col gioco
  // e non cambia più.
  slug: z.string(),
  // Un gioco non ancora risolto su IGDB è legittimo: nessun consumatore può dare
  // per scontato che i metadata siano popolati.
  igdbId: z.number().int().nullable(),
  name: z.string(),
  // Identificativo dell'immagine su IGDB, non un URL: la dimensione si sceglie
  // al momento di mostrarla. Nullo finché l'enrichment non è passato.
  coverImageId: z.string().nullable(),
  firstReleaseDate: z.date().nullable(),
  // La durata della storia principale, in minuti. È l'unico campo HLTB che sta
  // anche nelle liste: è la domanda a cui serve rispondere a colpo d'occhio
  // ("quanto mi ci vuole"), il resto è roba da scheda.
  hltbMainMinutes: z.number().int().nullable(),
  // Viaggia insieme alla durata perché senza si mostrerebbe una bugia: un gioco
  // senza campagna ha comunque un `hltbMainMinutes` — le 143 ore di
  // Counter-Strike 2 — che però è tempo investito, non una durata.
  hltbHasSolo: z.boolean().nullable(),
  // Senza campagna ma con la co-op (Blanc) una fine c'è: serve a distinguerlo
  // da Counter-Strike, che non ne ha nessuna.
  hltbHasCoop: z.boolean().nullable(),
  // Che cos'è la scheda secondo IGDB: serve a dire «DLC» o «Bundle» accanto al
  // titolo, dove altrimenti sembrerebbe un gioco come gli altri. Null finché
  // l'enrichment non è passato.
  gameType: GameTypeSchema.nullable(),
  // Il voto scelto per precedenza (Metacritic, poi IGDB, mai OpenCritic), con
  // la fonte da cui viene. È quello su cui filtra e ordina lo step 7, e sta
  // anche nelle liste perché la card lo mostra quando l'utente non ha votato:
  // lo stesso numero nei tre posti. La precedenza la decide il server: se la
  // rifacesse il client, due punti del sistema potrebbero rispondere in modo
  // diverso alla stessa domanda. La fonte viaggia col numero perché Metacritic
  // e IGDB non stanno sulla stessa scala.
  criticScore: z.number().nullable(),
  criticScoreSource: ScoreSourceSchema.nullable(),
  createdAt: z.date(),
});

export const GameAttributeSchema = z.object({
  // L'id di `igdb_attributes`: è ciò che il filtro `attributes` di `/backlog`
  // vuole, e serve ai badge della pagina del gioco che ci portano.
  id: z.number().int().positive(),
  kind: AttributeKindSchema,
  igdbId: z.number().int(),
  name: z.string(),
});

// Le durate di HowLongToBeat, in minuti. Sono la ragione dello step 6 e la
// materia prima del filtro "stasera ho due ore" dello step 7.
//
// I conteggi viaggiano insieme alle durate perché una media su tre segnalazioni
// e una su tremila non valgono uguale, e chi legge deve poterlo sapere. I flag
// dicono che tipo di tempi quel gioco abbia: senza, "non ha una fine" e "durata
// non ancora presa" sarebbero lo stesso campo vuoto.
export const HltbTimesSchema = z.object({
  hltbMainMinutes: z.number().int().nullable(),
  hltbPlusMinutes: z.number().int().nullable(),
  hltbCompletionistMinutes: z.number().int().nullable(),
  hltbAllStylesMinutes: z.number().int().nullable(),
  hltbMainCount: z.number().int().nullable(),
  hltbPlusCount: z.number().int().nullable(),
  hltbCompletionistCount: z.number().int().nullable(),
  hltbAllStylesCount: z.number().int().nullable(),
  hltbHasSolo: z.boolean().nullable(),
  hltbHasCoop: z.boolean().nullable(),
  hltbHasVersus: z.boolean().nullable(),
});

// Un voto della critica. `platformSlug` nullo è il voto complessivo del gioco:
// è l'unico che IGDB e OpenCritic danno, mentre Metacritic ne dà uno per
// piattaforma — e le due cose divergono parecchio (Mafia vale 88 su PC e 66 sul
// port Xbox, che è quello che loro pubblicano come voto del gioco).
//
// I campi dopo `reviewCount` valgono per una fonte sola e sono nulli sulle
// altre: sono l'unione di quello che le tre danno, non l'intersezione.
export const GameScoreSchema = z.object({
  source: ScoreSourceSchema,
  platformSlug: z.string().nullable(),
  score: z.number(),
  reviewCount: z.number().int().nullable(),
  medianScore: z.number().nullable(),
  percentRecommended: z.number().nullable(),
  tier: z.string().nullable(),
  positiveCount: z.number().int().nullable(),
  neutralCount: z.number().int().nullable(),
  negativeCount: z.number().int().nullable(),
  sentiment: z.string().nullable(),
});

export type GameScore = z.infer<typeof GameScoreSchema>;

// Un gioco legato a questo — padre, remake, remaster, simile — come lo mostra la
// pagina del gioco. Può non essere in `games`: allora `gameId` è nullo, e di
// lui ci sono solo nome e copertina.
export const RelatedGameSchema = z.object({
  kind: RelatedKindSchema,
  igdbId: z.number().int(),
  name: z.string(),
  coverImageId: z.string().nullable(),
  // Il nostro id e il nostro slug, se il gioco è in `games`.
  gameId: z.uuid().nullable(),
  slug: z.string().nullable(),
  // Se chi guarda ce l'ha nel backlog: è ciò che lo attenua sulla pagina. Non
  // decide più se si apre (12f): si apre se è in catalogo, e da loggati anche
  // se non c'è ancora, come un risultato IGDB della ricerca.
  owned: z.boolean(),
  // Lo stato che ha nel tuo backlog, se ce l'ha: è ciò che dice l'etichetta
  // sulla copertina.
  status: BacklogStatusSchema.nullable(),
});

export type RelatedGame = z.infer<typeof RelatedGameSchema>;

// Un altro gioco della stessa serie: si mostra come un gioco legato.
export const SeriesGameSchema = RelatedGameSchema.omit({ kind: true }).extend({
  // Distingue le schede con lo stesso nome: IGDB ha quattro «BioShock».
  releaseYear: z.number().int().nullable(),
});
export type SeriesGame = z.infer<typeof SeriesGameSchema>;

// Scheda completa: quello che la lista non porta perché sarebbe peso inutile.
/**
 * Il prezzo di un gioco su IsThereAnyDeal (`plans/itad-prezzo.md`). `current`
 * nullo: nessuna offerta adesso, o ITAD non ha risposto. Il link c'è comunque.
 */
export const GamePriceSchema = z.object({
  url: z.string(),
  current: z
    .object({
      amount: z.number(),
      currency: z.string(),
      shop: z.string(),
      historicalLow: z.boolean(),
    })
    .nullable(),
});
export type GamePrice = z.infer<typeof GamePriceSchema>;

/**
 * Il prezzo di adesso su un negozio console, nel mercato italiano
 * (`plans/prezzi-console.md`). `regular` è il prezzo pieno: più alto di
 * `amount` se c'è uno sconto. `endsAt` è la fine dello sconto, nulla dove il
 * negozio non la dice (PSN).
 */
export const StorePriceSchema = z.object({
  store: z.enum(['psn', 'xbox', 'nintendo']),
  url: z.string(),
  amount: z.number(),
  regular: z.number(),
  currency: z.string(),
  endsAt: z.string().nullable(),
});
export type StorePrice = z.infer<typeof StorePriceSchema>;

/** Le righe dei prezzi di un gioco: IsThereAnyDeal per il PC, e le console. */
export const GamePricesSchema = z.object({
  itad: GamePriceSchema.nullable(),
  stores: z.array(StorePriceSchema),
});
export type GamePrices = z.infer<typeof GamePricesSchema>;

export const GameDetailSchema = GameSchema.extend({
  summary: z.string().nullable(),
  coverWidth: z.number().int().nullable(),
  coverHeight: z.number().int().nullable(),
  // Tutti i voti, fonte per fonte: quello scelto per precedenza sta già su
  // `GameSchema` (`criticScore`).
  scores: z.array(GameScoreSchema),
  attributes: z.array(GameAttributeSchema),
  genreLabels: z.array(GenreLabelSchema),
  ...HltbTimesSchema.shape,
  // Quando ciascuna fonte è stata sincronizzata con successo. Nullo = mai, e la
  // scheda può dirlo invece di mostrare campi vuoti senza spiegazione. Sono due
  // campi e non uno perché le fonti arrivano in momenti diversi: un gioco può
  // avere i metadati IGDB e non ancora le durate.
  igdbSyncedAt: z.date().nullable(),
  hltbSyncedAt: z.date().nullable(),
  // Media e autori per la pagina del gioco. Nulli = IGDB non è ancora passato
  // coi campi del 12d, liste vuote = IGDB non ne ha.
  artworkImageIds: z.array(z.string()).nullable(),
  screenshotImageIds: z.array(z.string()).nullable(),
  videos: z
    .array(z.object({ videoId: z.string(), name: z.string().nullable() }))
    .nullable(),
  developers: z.array(z.string()).nullable(),
  publishers: z.array(z.string()).nullable(),
  // Il padre, poi remake, remaster ed edizioni estese, poi i simili, ciascuno
  // nell'ordine di IGDB.
  related: z.array(RelatedGameSchema),
  // Gli altri giochi delle sue serie, in ordine di uscita, senza quelli che
  // `related` mostra già come padre o altra versione.
  seriesGames: z.array(SeriesGameSchema),
  // Se OpenCritic si mostra (`SHOW_OPENCRITIC`). Spento, voti e link di
  // OpenCritic qui non arrivano; serve al web per non offrirlo nemmeno fra le
  // fonti da segnalare.
  showOpenCritic: z.boolean(),
  // La pagina del gioco su ciascuna fonte, per il link accanto al suo dato.
  // Nulla dove la fonte non ha agganciato il gioco.
  links: z.object({
    igdb: z.string().nullable(),
    hltb: z.string().nullable(),
    opencritic: z.string().nullable(),
    metacritic: z.string().nullable(),
  }),
  // Dove si compra, un link per negozio: dagli id di `external_ids` e dalla
  // pagina che un import ha dato, e dove mancano dal link di IGDB. Solo i
  // negozi con un link.
  storeLinks: z.array(z.object({ store: StoreSchema, url: z.string() })),
  // Gli altri link di IGDB: sito ufficiale, Wikipedia, itch, App Store, Google
  // Play. I negozi nostri non ci sono, stanno in `storeLinks`.
  websites: z.array(
    z.object({ type: z.enum(gameWebsiteTypeValues), url: z.string() }),
  ),
  // Dove IGDB dice che il gioco è uscito. `slug` è nullo per le piattaforme
  // che la tabella `platforms` non ha (Android, iOS…). Nullo = IGDB non è
  // ancora passato, lista vuota = IGDB non ne ha.
  // In quanti backlog sta il gioco.
  owners: z.number().int(),
  releasePlatforms: z
    .array(z.object({ slug: z.string().nullable(), name: z.string() }))
    .nullable(),
});

// Risultato di ricerca su IGDB: NON è una riga `games`, è un candidato da cui
// scegliere. Anno, sviluppatore e tipo servono solo a disambiguare nella lista
// (fra tre "Resident Evil 4" il titolo da solo non basta) e non vengono salvati:
// i metadata sono lo step 3.
export const IgdbSearchHitSchema = z.object({
  igdbId: z.number().int(),
  name: z.string(),
  releaseYear: z.number().int().nullable(),
  developer: z.string().nullable(),
  cover: z.string().nullable(),
  // Che cos'è la scheda. Un valore e non un'etichetta: il nome da mostrare lo
  // sceglie il client, che è l'unico che sa in che lingua parlare.
  gameType: GameTypeSchema.nullable(),
  // Quante recensioni aggregate ha la scheda IGDB. Viaggia fino al client
  // perché la lista di scelta manuale ha lo stesso problema dell'import: fra
  // tre schede intitolate «Inside» quella vera è quella vissuta.
  totalRatingCount: z.number().int().nullable(),
  // Su cosa è uscita la scheda, coi nostri nomi: fra _Final Fantasy IX_ del
  // 2000 e i suoi port l'anno non basta, la console sì.
  platforms: z.array(z.string()),
});

// L'account di negozio visto da un possesso: quel tanto che basta a dire *quale*
// dei due account Amazon, senza rifare la query degli account.
export const OwnershipAccountSchema = z.object({
  id: z.uuid(),
  displayName: z.string().nullable(),
  label: z.string().nullable(),
  externalAccountId: z.string(),
  status: StoreAccountStatusSchema,
});

export const OwnershipSchema = z.object({
  id: z.uuid(),
  platformSlug: z.string(),
  // Vuoto sugli inserimenti manuali: la piattaforma si sa sempre, il negozio no.
  store: StoreSchema.nullable(),
  // Da quale account viene questa copia. Nullo sugli inserimenti manuali e su
  // tutto ciò che è stato importato prima che gli account fossero più d'uno.
  // `status` può essere `unlinked`: l'account non c'è più, il gioco sì, e la
  // scheda lo dice invece di far finta di niente.
  storeAccount: OwnershipAccountSchema.nullable(),
  // Come le riporta il negozio da cui viene l'import; nulle sugli inserimenti
  // manuali. Non dicono lo stato: sono un'informazione a sé.
  playtimeMinutes: z.number().int().nullable(),
  lastPlayedAt: z.date().nullable(),
  // Nullo = comprato. Valorizzato vuol dire che quella copia dipende da un
  // abbonamento, e viaggia fino al client perché è una cosa che l'utente deve
  // poter vedere sul possesso: «ce l'hai finché paghi» non è un dettaglio da
  // tenere solo nel database.
  subscription: SubscriptionSchema.nullable(),
  // Quando l'abbonamento ha smesso di coprire la copia (step 14): nulla finché
  // dura. Una copia con la data è «non più tua», e resta solo perché la riga
  // ha dati dell'utente sopra.
  subscriptionEndedAt: z.date().nullable(),
  // Disco o digitale; nullo sugli inserimenti manuali. Va al client per la
  // stessa ragione dell'abbonamento: un disco si avvia inserendolo, e il badge
  // del possesso deve poterlo dire.
  medium: MediumSchema.nullable(),
  // Quando questa copia è entrata nella libreria del negozio. Nulla dove il
  // negozio non lo dice e sugli inserimenti manuali.
  acquiredAt: z.date().nullable(),
  // Il pezzo di indirizzo della pagina del gioco sul negozio, da cui
  // `storePageUrl` compone il link. Nullo dove il negozio non lo dà o la copia
  // è stata scritta a mano.
  storePage: z.string().nullable(),
});

export const OwnershipInputSchema = z.object({
  platformSlug: z.string().min(1),
  store: StoreSchema.nullish(),
  // Disco o digitale, e nullo vuol dire «non lo dico»: non è un valore in
  // mezzo, è l'assenza di una dichiarazione. Chi lo lascia vuoto si fa adottare
  // dal primo import che passa; chi scrive «fisico» dove l'import vede solo un
  // diritto digitale sta dichiarando una **seconda copia**, ed è l'unico modo
  // di non perdere un disco coperto da un abbonamento.
  medium: MediumSchema.nullish(),
});

export const BacklogEntrySchema = z.object({
  id: z.uuid(),
  status: BacklogStatusSchema,
  // Nullo = non votato, che non è la stessa cosa di votato male.
  rating: z.number().nullable(),
  notes: z.string().nullable(),
  tags: z.array(UserTagSchema),
  game: GameSchema,
  ownerships: z.array(OwnershipSchema),
  // Nascosto dalla lista: il gioco resta tuo, solo non lo vuoi vedere. Non è
  // `excluded`, che è un giudizio sul gioco.
  hiddenAt: z.date().nullable(),
  // Quando il gioco è entrato in libreria: la data del negozio dove c'è, quella
  // dell'import altrimenti, e l'utente la corregge. `createdAt` resta quando è
  // nata la riga, che su un import è lo stesso istante per mille giochi.
  addedAt: z.date(),
  // «Giocato l'ultima volta» scritto dall'utente; quella dei negozi sta sulle
  // copie, e la scheda mostra la più recente.
  lastPlayedAt: z.date().nullable(),
  // I totali dello storico del tempo di gioco: negozi più correzioni a mano.
  playedMinutes: z.number().int(),
  playSessions: z.number().int(),
  createdAt: z.date(),
});

// --- Import di librerie (step 4) ---

export const StoreAccountSchema = z.object({
  // Gli account per negozio possono essere più d'uno: è l'id, non il negozio, a
  // dire di quale si sta parlando. Ogni mutazione su un account parte da qui.
  id: z.uuid(),
  store: StoreSchema,
  // Lo SteamID64 per Steam, il `user_id` per GOG. Si mostra all'utente quando
  // non c'è di meglio: su Steam è la prova che ha collegato il profilo giusto,
  // su GOG è un numero che non dice niente — per quello c'è `displayName`.
  externalAccountId: z.string(),
  // Come lo chiama il negozio: `personaname` su Steam, `username` su GOG, il
  // display name su Epic, il nome di battesimo su Amazon. Nullo dove non c'è.
  displayName: z.string().nullable(),
  // Come lo chiama l'utente, e vince su tutto il resto. Nullo finché non lo
  // scrive lui — su Amazon è l'unica cosa che distingue due suoi account,
  // perché il negozio rende lo stesso nome per entrambi.
  label: z.string().nullable(),
  // `needs_reauth`: il credenziale è scaduto o è stato revocato e nessun
  // reimport lo rimette a posto. La UI deve chiedere di ricollegare, non
  // mostrare un account che ha semplicemente smesso di aggiornarsi.
  status: StoreAccountStatusSchema,
  // Null = collegato ma mai importato.
  lastSyncAt: z.date().nullable(),
  // Se si aggiorna da solo.
  autoSync: z.boolean(),
  // Ha una credenziale salvata. Mai la credenziale in sé: solo il fatto che c'è.
  // Per Steam è ciò che distingue il **login** (con la famiglia, e col profilo
  // anche privato) dal solo profilo pubblico, che di credenziale non ne ha. Per
  // gli altri negozi è sempre vero finché sono collegati.
  hasLogin: z.boolean(),
  // Solo Steam, e solo con un login: `qr` si rinnova da sé, `token` è il token
  // web incollato e dura 24 ore. Nullo altrove. La UI dice «scaduto» da qui.
  loginKind: z.enum(['qr', 'token']).nullish(),
  // Quando scade il token web. Nullo per il QR, che non ha una scadenza da dire.
  loginExpiresAt: z.date().nullish(),
  // Solo Xbox (9e): le piattaforme spuntate, se il Game Pass è attivo e la
  // soglia dei minuti, lette dal credenziale (mai il token). Nullo altrove.
  xbox: z
    .object({
      platforms: z.array(XboxPlatformSchema),
      gamePassActive: z.boolean(),
      minMinutes: PlayedMinMinutesSchema,
    })
    .nullish(),
  // La soglia «conta come giocato» (plans/soglia-giocato.md): da quanti minuti
  // un gioco di questo account passa a `played`. Nulla = spenta. Su Xbox è
  // sempre nulla: la sua sta in `xbox.minMinutes`.
  playedMinMinutes: PlayedMinMinutesSchema.nullable(),
  // Import in corso adesso. Letto dalla coda e non dal DB: durante il primo
  // import `lastSyncAt` è ancora nullo e la pagina non avrebbe niente da dire.
  syncing: z.boolean(),
  // A che punto è, se è in corso: in lavorazione o ancora in coda (anche un
  // tentativo fallito che BullMQ riproverà). Nullo se non importa.
  syncPhase: z.enum(['queued', 'running']).nullable(),
  // La wishlist del negozio (15e), a parte dalla libreria. Import in corso adesso
  // (dalla coda, come `syncing`), l'ultimo riuscito (nullo = mai importata) e, se
  // l'ultimo tentativo è fallito, perché.
  wishlistSyncing: z.boolean(),
  wishlistSyncedAt: z.date().nullable(),
  wishlistError: WishlistErrorSchema.nullable(),
  // Xbox: c'è un id di wishlist salvato, cioè il link è stato incollato. Gli
  // altri negozi non ne hanno bisogno, ed è falso.
  hasWishlistLink: z.boolean(),
});

// Il login Steam col QR (9f). A differenza degli altri negozi non si collega con
// un valore incollato: il server tiene aperta una sessione finché l'utente non
// inquadra il QR con l'app Steam e conferma, e la schermata chiede a che punto è.
export const SteamLoginStartSchema = z.object({
  // Identifica la sessione: si rende a `steamLogin.status`.
  loginId: z.uuid(),
  // L'indirizzo dentro il QR.
  qrUrl: z.string(),
  // Il QR già disegnato, come immagine in data URL: web e mobile lo mostrano
  // senza una libreria di QR nel bundle.
  qrImage: z.string(),
});

// Il login Steam con la password, per il telefono: il QR lì non si inquadra.
// `guard` dice cosa chiede Steam: un'approvazione che arriva da sola (nell'app o
// dal link nell'email), o un codice da scrivere con `steamLogin.code`.
export const SteamPasswordStartSchema = z.object({
  loginId: z.uuid(),
  guard: z.object({
    confirm: z.enum(['app', 'email']).nullable(),
    code: z.enum(['app', 'email']).nullable(),
  }),
});

export const SteamLoginStatusSchema = z.object({
  // `expired` vale anche per una sessione che non c'è o che non è tua: la
  // risposta non dice quali esistono.
  status: z.enum(['waiting', 'scanned', 'done', 'expired', 'failed']),
  // L'account scritto, a login confermato.
  accountId: z.uuid().nullable(),
  // Solo quando la schermata deve dire una cosa specifica: il login è stato fatto
  // con un altro account Steam da quello che si stava ricollegando.
  reason: z.enum(['wrong_account']).nullable(),
});

// Il login Xbox col device code (9e). Come il QR di Steam è una sessione che il
// server tiene aperta: rende un codice da confermare su `verificationUri`, anche
// dal telefono, e la schermata chiede a che punto è.
export const XboxLoginStartSchema = z.object({
  loginId: z.uuid(),
  // Il codice da scrivere sulla pagina di Microsoft.
  userCode: z.string(),
  verificationUri: z.string(),
  // Dopo, il codice non vale più: la schermata ne chiede uno nuovo.
  expiresAt: z.date(),
});

export const XboxLoginStatusSchema = z.object({
  // `expired` vale anche per una sessione che non c'è o che non è tua.
  status: z.enum(['waiting', 'done', 'expired', 'failed']),
  accountId: z.uuid().nullable(),
  // Perché è fallito, quando la schermata deve dirlo: un altro account su un
  // ricollegamento, «Nega» premuto, o un account che Xbox non fa entrare (senza
  // profilo, paese, minore).
  reason: z
    .enum(['wrong_account', 'declined', 'no_profile', 'country', 'child'])
    .nullable(),
});

// Cosa ha portato via la rimozione del solo login: le copie della famiglia.
export const SteamLoginRemovedSchema = z.object({
  // Le copie `steam_family` tolte.
  removed: z.number().int(),
  // E quelle rimaste perché la riga ha dati dell'utente sopra.
  kept: z.number().int(),
});

// Cosa porta via lo scollegamento di un account, prima di portarlo via: sono i
// numeri che il dialogo mostra all'utente, perché «cancella i possessi» è
// irreversibile e la sua portata non si vede da fuori.
export const UnlinkImpactSchema = z.object({
  // Quanti possessi ha portato questo account.
  ownerships: z.number().int(),
  // Quanti giochi uscirebbero dal backlog: quelli che stanno **solo** qui. Chi
  // ha anche un'altra copia resta.
  removedEntries: z.number().int(),
  // E di quelli, quanti hanno un voto, delle note, dei tag o uno stato che
  // l'utente ha messo a mano. È la riga che fa esitare, ed è per questo che c'è.
  withPersonalData: z.number().int(),
  // E quanti di quelli sono nascosti: cancellare roba che non vedi da mesi è
  // esattamente il caso in cui conviene dirlo.
  hiddenEntries: z.number().int(),
});

// L'esito di «aggiorna tutti gli account»: un numero per ogni motivo, perché
// un account da ricollegare non è un errore dell'intera richiesta — gli altri
// partono lo stesso, e l'utente va avvisato solo di quello.
export const SyncAllResultSchema = z.object({
  // Import accodati adesso.
  queued: z.number().int(),
  // Già in coda o in lavorazione: non si accodano due volte.
  alreadyRunning: z.number().int(),
  // Collegamento scaduto: riprovare non lo sblocca, va ricollegato a mano.
  needsReauth: z.number().int(),
});

// Ciò che il server spinge al browser quando il worker cambia i dati. Non
// porta i dati, dice **quali query sono vecchie**: rileggerle resta compito del
// client, con le stesse procedure di sempre.
export const LiveEventSchema = z.discriminatedUnion('type', [
  // Un tentativo d'import è partito o finito. `finished` vale anche per un
  // tentativo fallito che BullMQ riproverà: l'account resta `syncing`, e
  // rileggerlo lo dice.
  z.object({
    type: z.literal('import'),
    phase: z.enum(['started', 'finished']),
    storeAccountId: z.uuid(),
  }),
  // Un import della wishlist di un negozio è partito o finito (15e). Evento a
  // parte da `import`: non tocca la libreria, quindi non rilegge backlog e
  // scarti, ma le liste e i loro giochi.
  z.object({
    type: z.literal('wishlist'),
    phase: z.enum(['started', 'finished']),
    storeAccountId: z.uuid(),
  }),
  // L'enrichment ha scritto questi giochi: copertina, durata, voti.
  z.object({
    type: z.literal('games'),
    gameIds: z.array(z.uuid()),
  }),
  // Un enrichment è finito, con qualunque esito: lo stato di una fonte è
  // cambiato, e «Dati mancanti» dell'admin lo legge.
  z.object({ type: z.literal('sources') }),
]);

// Le preferenze dell'utente. Complete in uscita anche per chi non ha mai
// cambiato niente: i default li mette il server, il client non li conosce.
export const UserSettingsSchema = z.object({
  // La lingua scelta, per le email che partono senza una sua richiesta. Nulla
  // finché non si è mai saputa.
  locale: z.enum(['it', 'en']).nullable(),
});

// Una voce di libreria che l'import non ha saputo legare a un gioco. Il nome è
// quello del negozio: è tutto ciò che si può mostrare per farla riconoscere.
export const UnresolvedImportSchema = z.object({
  id: z.uuid(),
  store: StoreSchema,
  storeName: z.string(),
  externalId: z.string(),
  name: z.string(),
  playtimeMinutes: z.number().int().nullable(),
  lastPlayedAt: z.date().nullable(),
  // Quando la voce è comparsa fra gli scarti: la prima volta che un import l'ha
  // vista. Il reimport non la tocca, quindi è la data di «aggiunta».
  createdAt: z.date(),
  // La copertina che il negozio manda, già pronta da mostrare, o nulla. Su
  // Steam la scrive l'import dopo, dallo store, solo dove l'indirizzo che
  // `storeCoverUrl` compone dall'appid non basta: vedi `fetchSteamAppCovers`.
  imageUrl: z.string().nullable(),
  // Dove sta la voce sul negozio, nella forma di `ownerships.store_page`: il
  // link lo compone `storePageUrl`.
  storePage: z.string().nullable(),
  // Nascosta, e perché: vedi `hiddenKindValues`. Tutti e due nulli, o tutti e
  // due valorizzati. La lista le rende tutte, e la pagina le separa.
  hiddenAt: z.date().nullable(),
  hiddenKind: HiddenKindSchema.nullable(),
  // Solo per una voce in più di un prodotto (9a, Epic): la voce che l'import ha
  // preso come gioco dallo stesso prodotto. Il suo gioco in ludex se è
  // collegata (`gameSlug`), o nulla se è anche lei fra gli scarti. Nullo per
  // tutte le altre voci. Vedi `unresolved_imports.same_product_as`.
  sameProduct: z
    .object({
      externalId: z.string(),
      name: z.string(),
      imageUrl: z.string().nullable(),
      gameSlug: z.string().nullable(),
    })
    .nullable(),
});

export const AccountListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  store: StoreSchema.optional(),
  page: z.number().int().min(1).default(1),
  limit: z.number().int().min(1).max(100).default(10),
});
export const ReviewCountsSchema = z.object({
  unrecognised: z.number().int(),
  duplicates: z.number().int(),
});
export const ReviewPageSchema = z.object({
  entries: z.array(UnresolvedImportSchema),
  counts: ReviewCountsSchema,
  total: z.number().int(),
  page: z.number().int(),
  tab: z.enum(['unrecognised', 'duplicates']),
});
export const HiddenItemSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('import'), entry: UnresolvedImportSchema }),
  z.object({ type: z.literal('game'), entry: BacklogEntrySchema }),
]);
export const HiddenPageSchema = z.object({
  items: z.array(HiddenItemSchema),
  counts: z.record(HiddenKindSchema, z.number().int()),
  total: z.number().int(),
  page: z.number().int(),
  kind: HiddenKindSchema,
});
export type AccountListQuery = z.infer<typeof AccountListQuerySchema>;
export type HiddenItem = z.infer<typeof HiddenItemSchema>;

// --- Filtraggio (step 7) ---

/**
 * I criteri con cui si interroga il proprio backlog.
 *
 * Tre regole valgono per tutto lo schema e spiegano quasi ogni scelta qui sotto:
 *
 * - **assente = non filtrare**. Nessun criterio ha un default che restringe: una
 *   richiesta vuota rende il backlog intero. I default che l'utente vede
 *   (nascondere `excluded`) li mette il client, che è l'unico posto dove può
 *   anche mostrarli spuntati.
 * - **i criteri sono in AND fra loro, i valori dentro un criterio dipendono da
 *   cosa descrivono**. Generi, temi e tag dicono com'è il gioco, e sono in AND:
 *   «carte» e «azione» li vuole tutti e due. Piattaforma, negozio, abbonamento
 *   e supporto dicono quale copia hai, e sono in OR: «PS5» o «Xbox». Si
 *   chiedono anche **alla stessa copia**: «PS5» + «Fisico» è un disco per PS5.
 *   Stato e tipo sono in OR perché una riga ne ha uno solo.
 * - **un criterio attivo esclude i NULL**. Un gioco senza durata non è un gioco
 *   corto, e un gioco non votato non è un gioco votato male. Il client deve
 *   dirlo, o l'utente crede di aver perso metà libreria.
 */
export const BacklogFilterSchema = z.object({
  // Solo il nome del gioco. Le note sono testo libero per scelta, e per la
  // stessa scelta non sono un campo su cui si cerca.
  q: z.string().trim().min(1).max(100).optional(),
  // In OR fra loro: una riga ha uno stato solo. Vedi sopra.
  status: z.array(BacklogStatusSchema).max(10).optional(),
  platforms: z.array(z.string().min(1)).max(20).optional(),
  stores: z.array(StoreSchema).max(20).optional(),
  // A che titolo si ha la copia: la famiglia Steam, il PS Plus. In OR come
  // `stores`, ma sta su una colonna a parte (`ownerships.subscription`), che è
  // il motivo per cui è un criterio suo e non un valore di `stores`.
  subscriptions: z.array(SubscriptionSchema).max(5).optional(),
  // Tieni i giochi con **almeno una copia che non è fra queste**: `subscription`
  // nullo (comprata, o inserita a mano) oppure un altro valore. Non toglie un
  // gioco perché ha *anche* una copia da famiglia o abbonamento (comprato su
  // Steam e nel PS Plus resta): toglie quelli che hai **solo** così, che sono i
  // giochi che stasera puoi avviare e domani no. Con tutti i valori è «solo
  // copie tue». Un gioco senza possessi non c'è, quindi non è un caso.
  excludeSubscriptions: z.array(SubscriptionSchema).max(5).optional(),
  // Digitale o fisico, cioè che cosa hai in mano: `ownerships.medium`. In OR
  // come `stores`, quindi tutti e due non filtrano niente, se non le copie
  // senza supporto (inserite a mano senza dirlo): non sono né l'una né l'altra,
  // e un criterio attivo le lascia fuori.
  media: z.array(MediumSchema).max(2).optional(),
  // Gli id di `igdb_attributes`, non le coppie (kind, igdbId): sono la chiave
  // che `game_attributes` referenzia davvero, e il client li riceve da
  // `backlog.filterOptions` senza doverli comporre.
  attributes: z.array(z.number().int().positive()).max(20).optional(),
  // Le etichette di genere (`games.genre_labels`), tutte presenti come gli
  // attributi: «metroidvania e soulslike» vuole tutte e due.
  genres: z.array(GenreLabelSchema).max(10).optional(),
  // Che cos'è la scheda: gioco, DLC, bundle… **In OR fra loro**, come lo
  // stato: una riga ha esattamente un tipo, quindi
  // l'AND darebbe sempre zero risultati. Un gioco senza tipo — non ancora
  // arricchito — non corrisponde a nessuna spunta: null vuol dire «non lo so»,
  // e «non lo so» non è «è un gioco».
  gameTypes: z.array(GameTypeSchema).max(15).optional(),
  // Per id e non per nome, al contrario della scrittura: là l'utente scrive una
  // parola e non deve sapere se esiste, qui la spunta da una lista che esiste.
  tags: z.array(z.uuid()).max(20).optional(),
  // Minuti, come la colonna: "stasera ho due ore" senza conversioni. Confronta
  // il tempo di `durationBasis`, ed è vincolato ai giochi che una fine ce
  // l'hanno — le 143 ore di Counter-Strike 2 sono tempo investito, non una
  // durata.
  durationMin: z.number().int().min(0).max(600_000).optional(),
  durationMax: z.number().int().min(0).max(600_000).optional(),
  // Solo i giochi che non hanno una durata da mostrare: nessun dato HLTB, o
  // nessuna fine. **Esclusivo**: se c'è, `durationMin` e `durationMax` si
  // ignorano, perché in AND non troverebbero mai niente.
  noDuration: z.boolean().optional(),
  // Quale tempo di HLTB misurano i tre campi qui sopra. Assente è la storia
  // principale, quella che mostrano le card.
  durationBasis: DurationBasisSchema.optional(),
  ratingMin: RatingSchema.optional(),
  ratingMax: RatingSchema.optional(),
  criticMin: z.number().min(0).max(100).optional(),
  criticMax: z.number().min(0).max(100).optional(),
  // Assente, il voto è `criticScore`, lo stesso delle card. Con una fonte, il
  // voto complessivo di quella fonte: per Metacritic il numero di testa, non
  // quello di una piattaforma. Fonti con scale diverse non si mettono in OR.
  // OpenCritic con `SHOW_OPENCRITIC` spento vale come assente.
  criticSource: ScoreSourceSchema.optional(),
  // Anni interi, non date: nessuno filtra la propria libreria per giorno.
  releasedFrom: z.number().int().min(1950).max(2100).optional(),
  releasedTo: z.number().int().min(1950).max(2100).optional(),
  // Nessun possesso con ore giocate. Attenzione a cosa vuol dire: sugli
  // inserimenti manuali `playtimeMinutes` è NULL — "non lo so", non "zero" —
  // e quei giochi rientrano qui, perché nessuno ha mai detto il contrario.
  neverPlayed: z.boolean().optional(),
  // La vista dei nascosti: `true` rende **solo** quelli. Assente, la lista è
  // quella di sempre, senza. Un filtro e non una pagina a parte, così ricerca,
  // ordinamento e paginazione valgono anche lì.
  hidden: z.boolean().optional(),
});

// I NULL vanno in fondo su ogni chiave: ordinando per durata, senza, la prima
// schermata sarebbe tutta di giochi non ancora arricchiti.
export const BacklogSortSchema = z.enum(backlogSortValues);

export const SortDirectionSchema = z.enum(sortDirectionValues);

export const BacklogQuerySchema = BacklogFilterSchema.extend({
  sort: BacklogSortSchema.default('addedAt'),
  direction: SortDirectionSchema.default('desc'),
  limit: z.number().int().min(1).max(200).default(50),
  offset: z.number().int().min(0).default(0),
});

// `total` è il conteggio **prima** di limit/offset: serve a dire "128 giochi" e
// a sapere se c'è dell'altro da caricare, e non si ricava contando `entries`.
export const BacklogListSchema = z.object({
  entries: z.array(BacklogEntrySchema),
  total: z.number().int(),
});

// --- Playlist (step 15a) ---

/**
 * Ciò che una playlist ricorda: i criteri e l'ordinamento di `BacklogQuery`.
 *
 * Non `limit` e `offset`, che sono la pagina in cui si sta guardando, e non
 * `hidden`, che è una vista e non un filtro: una playlist dei nascosti
 * sarebbe una playlist che si apre vuota. Zod scarta i campi che non conosce,
 * quindi una playlist salvata con un campo poi tolto non si rompe: mostra solo
 * più giochi. Per questo togliere o rinominare un campo vuole una migration
 * (vedi `playlists`, nello schema).
 */
export const PlaylistQuerySchema = BacklogFilterSchema.omit({
  hidden: true,
}).extend({
  sort: BacklogSortSchema.default('addedAt'),
  direction: SortDirectionSchema.default('desc'),
});

/**
 * Il gioco a caso (15c): il filtro da cui pesca il dado. I criteri di
 * `/backlog` e nient'altro: l'ordine e la pagina non c'entrano con un tiro, e
 * `hidden` è una vista, dove il dado non c'è.
 */
export const RandomFilterSchema = BacklogFilterSchema.omit({ hidden: true });

/**
 * Il seme del mescolamento: lo inventa il client al primo tiro e lo porta
 * nell'URL della scheda. Corto e senza caratteri da codificare.
 */
export const RandomSeedSchema = z.string().regex(/^[a-z0-9]{1,16}$/);

export const PlaylistNameSchema = z.string().trim().min(1).max(80);

/**
 * Lo spostamento di una playlist o di una lista nel suo elenco: di un posto
 * (`direction`, il menu) o a un posto (`position`, da 0, il trascinamento),
 * dentro il suo gruppo. Uno dei due, non tutti e due.
 */
export const ListMoveSchema = z
  .object({
    id: z.uuid(),
    direction: z.enum(['up', 'down']).optional(),
    position: z.number().int().min(0).optional(),
  })
  .refine(
    (move) => (move.direction === undefined) !== (move.position === undefined),
    {
      message: 'direction o position, uno dei due',
    },
  );

export const PlaylistSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  query: PlaylistQuerySchema,
  // Il link pubblico, se la playlist è condivisa. Lo vede solo chi l'ha scritta.
  shareToken: z.string().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

/**
 * Una playlist aperta: la sua query eseguita, più quello che l'utente deve
 * sapere sul modo in cui è stata eseguita.
 *
 * `missingTags` sono i tag salvati nella query che non esistono più. Si
 * ignorano, non svuotano la playlist: ma la lista mostra più giochi del
 * previsto, e senza questo numero nessuno sa perché.
 */
export const PlaylistDetailSchema = PlaylistSchema.extend({
  entries: z.array(BacklogEntrySchema),
  total: z.number().int(),
  missingTags: z.number().int(),
});

// Sta dopo le playlist, che contiene, e non vicino alle altre preferenze:
// `const` non si legge prima della sua riga.
// L'esportazione dell'account (step 16, GDPR art. 20): tutto ciò che Ludex ha
// della persona, in una forma che un altro servizio sa leggere. **Senza token
// dei negozi, senza hash della password, senza sessioni**: non sono dati suoi.
// I giochi ci stanno col nome e l'id IGDB, per ritrovarli altrove.
export const AccountExportSchema = z.object({
  exportedAt: z.date(),
  profile: z.object({
    name: z.string(),
    email: z.string(),
    createdAt: z.date(),
  }),
  settings: UserSettingsSchema,
  storeAccounts: z.array(
    z.object({
      store: StoreSchema,
      storeName: z.string().nullable(),
      label: z.string().nullable(),
      linkedAt: z.date(),
      lastSyncAt: z.date().nullable(),
    }),
  ),
  library: z.array(
    z.object({
      game: z.object({ name: z.string(), igdbId: z.number().nullable() }),
      status: BacklogStatusSchema,
      rating: z.number().nullable(),
      notes: z.string().nullable(),
      addedAt: z.date(),
      hiddenAt: z.date().nullable(),
      lastPlayedAt: z.date().nullable(),
      tags: z.array(z.object({ kind: UserTagKindSchema, name: z.string() })),
      ownerships: z.array(
        z.object({
          platform: z.string(),
          store: StoreSchema.nullable(),
          account: z.string().nullable(),
          medium: MediumSchema.nullable(),
          subscription: SubscriptionSchema.nullable(),
          subscriptionEndedAt: z.date().nullable(),
          playtimeMinutes: z.number().nullable(),
          lastPlayedAt: z.date().nullable(),
          acquiredAt: z.date().nullable(),
          storePage: z.string().nullable(),
        }),
      ),
      playHistory: z.array(
        z.object({
          day: z.string().nullable(),
          minutes: z.number(),
          sessions: z.number(),
          source: PlayEntrySourceSchema,
        }),
      ),
      statusHistory: z.array(
        z.object({
          from: BacklogStatusSchema.nullable(),
          to: BacklogStatusSchema,
          changedAt: z.date(),
        }),
      ),
    }),
  ),
  unresolvedImports: z.array(
    z.object({
      store: StoreSchema,
      name: z.string(),
      externalId: z.string(),
      platform: z.string().nullable(),
      playtimeMinutes: z.number().nullable(),
      hiddenAt: z.date().nullable(),
      hiddenKind: HiddenKindSchema.nullable(),
    }),
  ),
  playlists: z.array(
    z.object({
      name: z.string(),
      // Se è condivisa. Il link no: è una chiave di accesso, non un dato che si
      // porta altrove.
      shared: z.boolean(),
      // I criteri come stanno salvati, ma i tag per **nome**: un id non vuol
      // dire niente fuori da Ludex, e la libreria li dà già per nome.
      query: PlaylistQuerySchema.omit({ tags: true }).extend({
        tags: z.array(z.string()).optional(),
      }),
      createdAt: z.date(),
    }),
  ),
  // Le liste a mano e i loro giochi, col nome e l'id IGDB per ritrovarli altrove.
  wishlists: z.array(
    z.object({
      name: z.string(),
      games: z.array(
        z.object({
          game: z.object({ name: z.string(), igdbId: z.number().nullable() }),
          addedAt: z.date(),
        }),
      ),
    }),
  ),
  // Le playlist aperte (15f), coi giochi nell'ordine scelto: `position` parte da
  // 1, come la leggerebbe chi apre il file.
  curatedPlaylists: z.array(
    z.object({
      name: z.string(),
      shared: z.boolean(),
      games: z.array(
        z.object({
          game: z.object({ name: z.string(), igdbId: z.number().nullable() }),
          position: z.number().int(),
          addedAt: z.date(),
        }),
      ),
    }),
  ),
  // Le wishlist dei negozi (15e): una per account collegato, coi giochi in lista e
  // le voci che l'import non ha saputo legare a un gioco. `account` è come l'utente
  // chiama l'account, come per i possessi.
  storeWishlists: z.array(
    z.object({
      store: StoreSchema,
      account: z.string().nullable(),
      name: z.string(),
      games: z.array(
        z.object({
          game: z.object({ name: z.string(), igdbId: z.number().nullable() }),
          addedAt: z.date(),
        }),
      ),
      unresolved: z.array(
        z.object({
          name: z.string(),
          externalId: z.string(),
          addedAt: z.date().nullable(),
          hiddenAt: z.date().nullable(),
        }),
      ),
    }),
  ),
  reports: z.array(
    z.object({
      game: z.string(),
      igdbId: z.number().nullable(),
      store: StoreSchema.nullable(),
      source: z.string().nullable(),
      suggestedName: z.string().nullable(),
      suggestedIgdbId: z.number().nullable(),
      note: z.string().nullable(),
      createdAt: z.date(),
      resolvedAt: z.date().nullable(),
    }),
  ),
});
export type AccountExport = z.infer<typeof AccountExportSchema>;

/**
 * Di che cosa si compone il pannello dei filtri per *questo* utente.
 *
 * Solo i valori presenti nel suo backlog, non gli elenchi completi: una tendina
 * con 96 piattaforme di cui ne possiedi tre, o con 23 generi di cui ne usi otto,
 * è rumore che nasconde le voci che contano. I tag personali non sono qui perché
 * `tags.list` li dà già, ed è giusto che li dia tutti: il vocabolario è chiuso e
 * corto per costruzione.
 */
export const FilterAttributeSchema = z.object({
  id: z.number().int(),
  kind: AttributeKindSchema,
  name: z.string(),
  // Quanti giochi visibili ce l'hanno: una serie si offre da due in su. Conta
  // ogni stato, «non mi interessa» compreso, quindi non è il numero dei
  // risultati del filtro e non va mostrato.
  games: z.number().int(),
});

export const BacklogFilterOptionsSchema = z.object({
  platforms: z.array(PlatformSchema),
  stores: z.array(StoreSchema),
  subscriptions: z.array(SubscriptionSchema),
  media: z.array(MediumSchema),
  gameTypes: z.array(GameTypeSchema),
  attributes: z.array(FilterAttributeSchema),
  genreLabels: z.array(GenreLabelSchema),
  // Se OpenCritic si offre fra le fonti del voto critica (`SHOW_OPENCRITIC`).
  showOpenCritic: z.boolean(),
});

// --- La home (12e) ---

// Le fasce della home, nell'ordine in cui si mostrano. `genre` è una fascia
// per genere IGDB, tre al giorno: quale genere lo dice `genre` sulla fascia.
export const homeBandKindValues = [
  'newest',
  'mostOwned',
  'topRated',
  'short',
  'medium',
  'long',
  'genre',
] as const;

// Un gioco su una card della home. La home è uguale per tutti: l'unica cosa
// di chi guarda è lo stato, nullo da anonimo o se il gioco non è suo.
export const HomeGameSchema = GameSchema.extend({
  status: BacklogStatusSchema.nullable(),
  // Sta in almeno una delle liste di chi guarda (il cuore pieno sulla card). Mai
  // vero per un gioco che ha nel backlog, e sempre falso da anonimo.
  wishlisted: z.boolean(),
});

// --- Wishlist (step 15b) ---

export const WishlistSortSchema = z.enum(wishlistSortValues);

/**
 * Una lista: a mano, o (step 15e) la wishlist di un account di un negozio.
 * `count` esclude i giochi che nel frattempo hai nel backlog.
 *
 * `store` e `storeAccountId` ci sono **solo** per le liste di negozio, e sono ciò
 * che le distingue: una lista di negozio si allinea al negozio, quindi non se ne
 * aggiungono né se ne tolgono giochi a mano.
 */
export const WishlistSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  count: z.number().int(),
  store: StoreSchema.optional(),
  storeAccountId: z.uuid().optional(),
  // Solo per una lista di negozio: le voci che l'import non ha saputo legare a un
  // gioco e che l'utente non ha nascosto. Il resto sta in `wishlists.unresolved`.
  unresolved: z.number().int().optional(),
});

/**
 * Una lista aperta: i giochi come li mostra il catalogo. `status` è sempre
 * `null`: i giochi che hai nel backlog non stanno in una lista, e qui non si
 * leggono.
 */
export const WishlistGamesSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  total: z.number().int(),
  games: z.array(HomeGameSchema),
  // Come in `WishlistSchema`: solo per una lista di negozio.
  store: StoreSchema.optional(),
  storeAccountId: z.uuid().optional(),
});

/**
 * Una voce della wishlist di un negozio che l'import non ha saputo legare a un
 * gioco (15e). `addedAt` è la data del negozio, dove la dà (Steam); `hiddenAt`
 * dice che l'utente l'ha messa da parte.
 */
export const WishlistUnresolvedSchema = z.object({
  id: z.uuid(),
  store: StoreSchema,
  externalId: z.string(),
  name: z.string(),
  imageUrl: z.string().nullable(),
  // Un pezzo di indirizzo, nella forma di `ownerships.store_page`: il link lo
  // compone `storePageUrl`.
  storePage: z.string().nullable(),
  addedAt: z.date().nullable(),
  hiddenAt: z.date().nullable(),
});

/** Le liste dell'utente, per un gioco: in quali sta già. */
export const WishlistMembershipSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  has: z.boolean(),
});

// --- Playlist aperte (step 15f) ---

/**
 * Una playlist aperta: giochi scelti a mano, nell'ordine voluto. `count` li
 * comprende tutti, anche quelli che hai nel backlog.
 */
export const CuratedPlaylistSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  count: z.number().int(),
  // Il link pubblico, se è condivisa. Lo vede solo chi l'ha fatta.
  shareToken: z.string().nullable(),
});

/**
 * Una playlist aperta, aperta: i giochi come li mostra il catalogo, con lo stato
 * di chi guarda, nell'ordine scelto. `position` è il posto del gioco nella lista
 * intera, da 0 e senza buchi, anche quando la ricerca ne mostra solo alcuni.
 */
export const CuratedPlaylistGamesSchema = CuratedPlaylistSchema.omit({
  count: true,
}).extend({
  total: z.number().int(),
  games: z.array(HomeGameSchema.extend({ position: z.number().int() })),
});

/**
 * Il link di una playlist condivisa (step 15d): 22 caratteri base64url. Lo
 * schema stringe prima di cercare, così un valore che non può essere un link non
 * arriva al database.
 */
export const ShareTokenSchema = z
  .string()
  .min(16)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);

/**
 * Una playlist vista da chi ha il link. È tutto ciò che esce, e non c'è altro:
 *
 * - il nome della playlist, mai di chi l'ha scritta;
 * - i giochi **come li vede il catalogo** (`HomeGame`): niente stato, voto, note,
 *   tag, possessi né date del proprietario. Lo `status` è quello di chi guarda;
 * - i filtri, per chi li vuole riusare sul proprio backlog, **senza i tag**, che
 *   sono per id e di chi li ha scritti; `droppedTags` dice quanti erano.
 */
export const SharedPlaylistSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('filter'),
    name: z.string(),
    total: z.number().int(),
    games: z.array(HomeGameSchema),
    query: PlaylistQuerySchema.omit({ tags: true }),
    droppedTags: z.number().int(),
  }),
  // Una playlist aperta (15f): i giochi nell'ordine scelto, e niente filtri da
  // riusare, perché non ne ha.
  z.object({
    kind: z.literal('curated'),
    name: z.string(),
    total: z.number().int(),
    games: z.array(HomeGameSchema),
  }),
]);

export const HomeBandSchema = z.object({
  kind: z.enum(homeBandKindValues),
  // Solo sulle fasce `genre`. Il nome è quello di IGDB, come nei filtri.
  genre: z.object({ id: z.number().int(), name: z.string() }).nullable(),
  games: z.array(HomeGameSchema),
});

export type HomeGame = z.infer<typeof HomeGameSchema>;
export type HomeBand = z.infer<typeof HomeBandSchema>;

export type Platform = z.infer<typeof PlatformSchema>;
export type Game = z.infer<typeof GameSchema>;
export type GameDetail = z.infer<typeof GameDetailSchema>;
export type HltbTimes = z.infer<typeof HltbTimesSchema>;
export type GameAttribute = z.infer<typeof GameAttributeSchema>;
export type IgdbSearchHit = z.infer<typeof IgdbSearchHitSchema>;
export type Ownership = z.infer<typeof OwnershipSchema>;
export type OwnershipAccount = z.infer<typeof OwnershipAccountSchema>;
export type OwnershipInput = z.infer<typeof OwnershipInputSchema>;
export type UserTag = z.infer<typeof UserTagSchema>;
export type UserTagInput = z.infer<typeof UserTagInputSchema>;
export type BacklogEntry = z.infer<typeof BacklogEntrySchema>;
export type StoreAccount = z.infer<typeof StoreAccountSchema>;
export type LiveEvent = z.infer<typeof LiveEventSchema>;

/**
 * Come chiamare un account a schermo, in un punto solo.
 *
 * L'ordine è una precedenza di **chi lo sa meglio**: l'etichetta la scrive
 * l'utente e quindi vince; poi il nome che dà il negozio; l'id è l'ultima
 * spiaggia, ed è leggibile solo su Steam.
 */
export function storeAccountName(account: {
  label: string | null;
  displayName: string | null;
  externalAccountId: string;
}) {
  return account.label ?? account.displayName ?? account.externalAccountId;
}
// --- Admin (11a) ---

export const EnrichmentSourceSchema = z.enum(enrichmentSourceValues);
export const ManualSourceSchema = z.enum(manualSourceValues);
export const MissingBucketSchema = z.enum(missingBucketValues);
export const SourceReasonSchema = z.enum(sourceReasonValues);

// La tabellina in cima a «Dati mancanti»: una riga per fonte, più i giochi
// senza id IGDB e gli scarti d'import ancora visibili.
export const MissingSummarySchema = z.object({
  sources: z.array(
    z.object({
      source: EnrichmentSourceSchema,
      pending: z.number().int(),
      pendingSince: z.date().nullable(),
      fixable: z.number().int(),
      fine: z.number().int(),
      empty: z.number().int(),
      failed: z.number().int(),
    }),
  ),
  gamesWithoutIgdb: z.number().int(),
  unresolvedImports: z.number().int(),
});

// La sezione Uso dell'admin (plans/admin-uso.md): utenti, giochi, code e
// fonti esterne, letti da Postgres e Redis. Un oggetto solo, perché la pagina
// li mostra tutti insieme.
const DayCountSchema = z.object({
  // `YYYY-MM-DD`, UTC: il giorno e non l'istante, così il grafico non lo
  // sposta col fuso di chi guarda.
  day: z.string(),
  count: z.number().int(),
});

export const ApiCallSourceSchema = z.enum(apiCallSourceValues);

export const AdminUsageSchema = z.object({
  users: z.object({
    total: z.number().int(),
    new7: z.number().int(),
    // Chi ha usato una sessione negli ultimi 7 o 30 giorni. Better Auth
    // rinnova la data al più una volta al giorno, e un logout cancella la
    // sessione: è un'approssimazione per difetto.
    active7: z.number().int(),
    active30: z.number().int(),
    signups: z.array(DayCountSchema),
  }),
  libraries: z.array(
    z.object({
      store: StoreSchema,
      accounts: z.number().int(),
      imported: z.number().int(),
      synced7: z.number().int(),
      needsReauth: z.number().int(),
    }),
  ),
  games: z.object({
    total: z.number().int(),
    new7: z.number().int(),
    resolved: z.number().int(),
    inLibraries: z.number().int(),
    added: z.array(DayCountSchema),
    top: z.array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        slug: z.string(),
        users: z.number().int(),
      }),
    ),
  }),
  // Nulli se Redis non risponde: «non lo sappiamo» non è zero.
  queues: z
    .array(
      z.object({
        name: z.string(),
        waiting: z.number().int(),
        active: z.number().int(),
        delayed: z.number().int(),
        failed: z.number().int(),
        completed: z.number().int(),
      }),
    )
    .nullable(),
  apis: z
    .array(
      z.object({
        source: ApiCallSourceSchema,
        today: z.number().int(),
        calls7: z.number().int(),
        rejected7: z.number().int(),
      }),
    )
    .nullable(),
  // L'esito dell'enrichment per gioco, negli ultimi 7 giorni: l'ultimo
  // tentativo di ciascun gioco, non ogni chiamata.
  outcomes: z.array(
    z.object({
      source: EnrichmentSourceSchema,
      ok: z.number().int(),
      failed: z.number().int(),
      notFound: z.number().int(),
    }),
  ),
});

export const MissingRowSchema = z.object({
  gameId: z.uuid(),
  name: z.string(),
  slug: z.string(),
  coverImageId: z.string().nullable(),
  source: EnrichmentSourceSchema,
  status: z.enum(['pending', 'ok', 'failed', 'not_found']),
  reason: SourceReasonSchema.nullable(),
  // Il testo per chi legge: per un `ambiguous` elenca i candidati scartati.
  error: z.string().nullable(),
  externalId: z.string().nullable(),
  manual: z.boolean(),
  emptyAccepted: z.boolean(),
  attemptedAt: z.date().nullable(),
  users: z.number().int(),
});

export const MissingListSchema = z.object({
  rows: z.array(MissingRowSchema),
  total: z.number().int(),
});

// I tipi che si nascondono per tutti: `unwanted` è una preferenza di chi
// importa, e una preferenza non si decide per tutti. Lo ripete un CHECK nel
// database.
export const GlobalHiddenKindSchema = HiddenKindSchema.exclude(['unwanted']);

// Uno scarto visto dall'admin: una riga per negozio e id esterno, con quante
// librerie lo hanno e come l'hanno nascosto quelle che l'hanno fatto.
export const UnresolvedGroupSchema = z.object({
  store: StoreSchema,
  externalId: z.string(),
  name: z.string(),
  platformSlug: z.string().nullable(),
  imageUrl: z.string().nullable(),
  storePage: z.string().nullable(),
  libraries: z.number().int(),
  visible: z.number().int(),
  hidden: z.record(HiddenKindSchema, z.number().int()),
});

export const UnresolvedGroupListSchema = z.object({
  rows: z.array(UnresolvedGroupSchema),
  total: z.number().int(),
});

export const GlobalHiddenImportSchema = z.object({
  store: StoreSchema,
  externalId: z.string(),
  name: z.string(),
  hiddenKind: GlobalHiddenKindSchema,
  // Il nome dell'admin che l'ha deciso; nullo se il suo account non c'è più.
  decidedBy: z.string().nullable(),
  createdAt: z.date(),
  libraries: z.number().int(),
});

// --- Segnalazioni e giochi (11a, passo 6) ---

// La cosa segnalata: la copia di un negozio, oppure una fonte.
export const ReportTargetSchema = z.union([
  z.object({ store: StoreSchema }),
  z.object({ source: ManualSourceSchema }),
]);

// Una segnalazione aperta, vista da chi l'ha fatta: il «Segnalato il …».
export const OpenReportSchema = z.object({
  id: z.uuid(),
  store: StoreSchema.nullable(),
  source: ManualSourceSchema.nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

// Una copia di un negozio vista da «Segnala un errore»: da quale id del
// negozio viene, e come il negozio chiama il gioco. Il resto della copia —
// account, ore, date, pagina — la schermata lo ha già nel backlog.
export const MyCopySchema = z.object({
  ownershipId: z.uuid(),
  // Uno, quando si sa quale; tutti quelli del negozio sul gioco, quando no.
  externalIds: z.array(z.string()),
  // Solo con un id: su una copia ambigua non si sa di quale sarebbero.
  storeTitle: z.string().nullable(),
  storeImageUrl: z.string().nullable(),
  // L'anno d'uscita secondo il negozio: lo danno solo GOG ed EA.
  storeReleaseYear: z.number().int().nullable(),
});

// Le segnalazioni aperte viste dall'admin: una riga per gioco e cosa.
export const ReportGroupSchema = z.object({
  gameId: z.uuid(),
  name: z.string(),
  slug: z.string(),
  store: StoreSchema.nullable(),
  source: ManualSourceSchema.nullable(),
  users: z.number().int(),
  suggestions: z.array(
    z.object({
      igdbId: z.number().int().nullable(),
      name: z.string().nullable(),
    }),
  ),
  notes: z.array(z.string()),
  lastAt: z.date(),
});

// Un gioco con copie su una piattaforma dove IGDB dice che non è uscito (9b).
export const PlatformMismatchSchema = z.object({
  gameId: z.uuid(),
  name: z.string(),
  slug: z.string(),
  coverImageId: z.string().nullable(),
  releaseYear: z.number().int().nullable(),
  users: z.number().int(),
  copies: z.array(
    z.object({
      store: StoreSchema,
      platformSlug: z.string(),
      platformName: z.string(),
    }),
  ),
  // Le piattaforme che IGDB gli dà, già col nome.
  igdbPlatforms: z.array(z.string()),
});

export const UnlinkedGameSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  createdAt: z.date(),
  users: z.number().int(),
});

// La scheda admin di un gioco: collegamenti, fonti, segnalazioni aperte.
export const GameAdminDetailSchema = z.object({
  game: z.object({
    id: z.uuid(),
    name: z.string(),
    slug: z.string(),
    igdbId: z.number().int().nullable(),
    igdbSlug: z.string().nullable(),
    firstReleaseDate: z.date().nullable(),
    gameType: GameTypeSchema.nullable(),
    coverImageId: z.string().nullable(),
    users: z.number().int(),
    // Le piattaforme che IGDB gli dà, coi nostri nomi: accanto a quelle delle
    // copie dicono perché un gioco è fra le piattaforme sbagliate.
    igdbPlatforms: z.array(z.string()),
  }),
  links: z.array(
    z.object({
      id: z.uuid(),
      source: StoreSchema,
      externalId: z.string(),
      // Come il negozio chiama quell'id, dall'ultimo import. Nullo dove l'id
      // l'ha portato IGDB e nessuno l'ha ancora importato.
      storeTitle: z.string().nullable(),
      // La copertina che il negozio dà a quell'id. Su Steam di solito nulla: la
      // compone `storeCoverUrl` dall'appid, e c'è solo se il collegamento viene
      // da uno scarto risolto a mano a cui l'import l'aveva trovata.
      storeImageUrl: z.string().nullable(),
      // Per negozio, non per id: le copie non sanno da quale id sono nate.
      users: z.number().int(),
      copies: z.number().int(),
      // Su che piattaforme stanno le copie di quel negozio, coi nostri nomi.
      platforms: z.array(z.string()),
      // La pagina sul negozio, per controllare che sia il gioco giusto.
      url: z.string().nullable(),
    }),
  ),
  sources: z.array(
    z.object({
      source: EnrichmentSourceSchema,
      status: z.enum(['pending', 'ok', 'failed', 'not_found']),
      reason: SourceReasonSchema.nullable(),
      error: z.string().nullable(),
      externalId: z.string().nullable(),
      manual: z.boolean(),
      // `ok` ma senza il dato, e se un admin ha detto «Va bene così».
      empty: z.boolean(),
      emptyAccepted: z.boolean(),
      attemptedAt: z.date().nullable(),
      // La scheda sulla fonte: si apre e si vede se è quella giusta.
      url: z.string().nullable(),
    }),
  ),
  reports: z.array(ReportGroupSchema),
});

// Cosa farebbe «Non è questo gioco», utente per utente.
// L'anteprima di «Scollega». `link_only` c'è un altro id dello stesso negozio e
// si toglie solo la riga; `to_unresolved` è l'unico id di una demo o di un
// Prologue, e le copie tornano fra gli scarti; `refused` è l'unico id di una voce
// qualunque, e si ripunta.
export const UnlinkPreviewSchema = z.object({
  kind: z.enum(['link_only', 'to_unresolved', 'refused']),
  moves: z.array(
    z.object({
      userName: z.string(),
      copies: z.array(
        z.object({
          platformSlug: z.string(),
          medium: MediumSchema.nullable(),
          account: z.string().nullable(),
        }),
      ),
      // La riga di backlog resta: ha altre copie, o voto, note, tag o uno stato.
      rowStays: z.boolean(),
    }),
  ),
});

export const RepointPreviewSchema = z.object({
  from: z.object({ id: z.uuid(), name: z.string() }),
  // `id` nullo: il gioco giusto non è ancora nel catalogo, lo crea la conferma.
  to: z.object({
    id: z.uuid().nullable(),
    name: z.string(),
    inCatalog: z.boolean(),
  }),
  link: z.object({ source: StoreSchema, externalId: z.string() }),
  moves: z.array(
    z.object({
      userName: z.string(),
      copies: z.array(
        z.object({
          platformSlug: z.string(),
          medium: MediumSchema.nullable(),
          account: z.string().nullable(),
        }),
      ),
      // La riga intera cambia gioco, con stato, voto, note e tag.
      wholeRow: z.boolean(),
    }),
  ),
  // Gli altri id dello stesso negozio sul gioco sbagliato: le loro copie si
  // spostano con queste, e vanno ripuntati anche loro.
  otherIdsSameStore: z.array(
    z.object({ id: z.uuid(), externalId: z.string() }),
  ),
});

// --- Fusione di due giochi (11b) ---

export const MergeGameSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  igdbId: z.number().int().nullable(),
});

// «Collega a IGDB»: o il gioco è collegato, o l'id è già di un altro e i due
// vanno fusi — e allora rende quell'altro, da cui parte il dialog.
export const LinkIgdbResultSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('linked') }),
  z.object({ status: z.literal('taken'), game: MergeGameSchema }),
]);

// Cosa farebbe la fusione, utente per utente. Le coppie sono nell'ordine
// `[sopravvissuto, assorbito]`.
export const MergePreviewSchema = z.object({
  survivor: MergeGameSchema,
  absorbed: MergeGameSchema,
  // Chi ha solo l'assorbito: la riga cambia gioco, intatta.
  moved: z.number().int(),
  // Chi ha solo il sopravvissuto: non cambia niente.
  onlySurvivor: z.number().int(),
  // Chi li ha tutti e due: una riga sola, con i campi decisi dalle regole.
  both: z.array(
    z.object({
      userName: z.string(),
      statuses: z.tuple([BacklogStatusSchema, BacklogStatusSchema]),
      status: BacklogStatusSchema,
      ratings: z.tuple([z.number().nullable(), z.number().nullable()]),
      rating: z.number().nullable(),
    }),
  ),
  externalIds: z.number().int(),
  wishlistItems: z.number().int(),
});

export const MergeResultSchema = z.object({
  survivor: MergeGameSchema,
  movedUsers: z.number().int(),
  mergedUsers: z.number().int(),
});

// --- Utenti (11a, passo 7) ---

export const AdminRoleSchema = z.enum(['admin', 'user']);

export const AdminUserSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  createdAt: z.date(),
  role: AdminRoleSchema,
  banned: z.boolean(),
  banReason: z.string().nullable(),
  // Nullo con `banned`: per sempre. Passata la data, il ban si toglie da solo
  // al primo accesso: fino ad allora la riga dice ancora `banned`.
  banExpires: z.date().nullable(),
  games: z.number().int(),
  accounts: z.number().int(),
  // L'ultima sessione usata, al giorno: vedi `AdminUsageSchema`.
  lastSeenAt: z.date().nullable(),
});

export type AdminUser = z.infer<typeof AdminUserSchema>;
export type AdminUsage = z.infer<typeof AdminUsageSchema>;
export type ReportTarget = z.infer<typeof ReportTargetSchema>;
export type OpenReport = z.infer<typeof OpenReportSchema>;
export type MyCopy = z.infer<typeof MyCopySchema>;
export type ReportGroup = z.infer<typeof ReportGroupSchema>;
export type PlatformMismatch = z.infer<typeof PlatformMismatchSchema>;
export type GameAdminDetail = z.infer<typeof GameAdminDetailSchema>;
export type RepointPreview = z.infer<typeof RepointPreviewSchema>;
export type UnlinkPreview = z.infer<typeof UnlinkPreviewSchema>;
export type MergeGame = z.infer<typeof MergeGameSchema>;
export type LinkIgdbResult = z.infer<typeof LinkIgdbResultSchema>;
export type MergePreview = z.infer<typeof MergePreviewSchema>;
export type MergeResult = z.infer<typeof MergeResultSchema>;
export type MissingSummary = z.infer<typeof MissingSummarySchema>;
export type UnresolvedGroup = z.infer<typeof UnresolvedGroupSchema>;
export type GlobalHiddenImport = z.infer<typeof GlobalHiddenImportSchema>;
export type MissingRow = z.infer<typeof MissingRowSchema>;
export type UnlinkImpact = z.infer<typeof UnlinkImpactSchema>;
export type SteamLoginStart = z.infer<typeof SteamLoginStartSchema>;
export type SteamLoginStatus = z.infer<typeof SteamLoginStatusSchema>;
export type SteamLoginRemoved = z.infer<typeof SteamLoginRemovedSchema>;
export type XboxLoginStart = z.infer<typeof XboxLoginStartSchema>;
export type XboxLoginStatus = z.infer<typeof XboxLoginStatusSchema>;
export type SyncAllResult = z.infer<typeof SyncAllResultSchema>;
export type UserSettings = z.infer<typeof UserSettingsSchema>;
export type UnresolvedImport = z.infer<typeof UnresolvedImportSchema>;
export type BacklogFilter = z.infer<typeof BacklogFilterSchema>;
export type RandomFilter = z.infer<typeof RandomFilterSchema>;
export type BacklogSort = z.infer<typeof BacklogSortSchema>;
export type SortDirection = z.infer<typeof SortDirectionSchema>;
// L'input **dopo** il parse: `sort`, `direction`, `limit` e `offset` hanno un
// default, quindi il servizio li riceve sempre valorizzati. È il tipo che serve
// a `apps/api`; il client ne manda una versione con quei quattro opzionali.
export type BacklogQuery = z.infer<typeof BacklogQuerySchema>;
export type BacklogQueryInput = z.input<typeof BacklogQuerySchema>;
export type PlaylistQuery = z.infer<typeof PlaylistQuerySchema>;
export type PlaylistQueryInput = z.input<typeof PlaylistQuerySchema>;
export type Playlist = z.infer<typeof PlaylistSchema>;
export type PlaylistDetail = z.infer<typeof PlaylistDetailSchema>;
export type SharedPlaylist = z.infer<typeof SharedPlaylistSchema>;
export type Wishlist = z.infer<typeof WishlistSchema>;
export type CuratedPlaylist = z.infer<typeof CuratedPlaylistSchema>;
export type CuratedPlaylistGames = z.infer<typeof CuratedPlaylistGamesSchema>;
export type WishlistGames = z.infer<typeof WishlistGamesSchema>;
export type WishlistUnresolved = z.infer<typeof WishlistUnresolvedSchema>;
export type WishlistMembership = z.infer<typeof WishlistMembershipSchema>;
export type BacklogFilterOptions = z.infer<typeof BacklogFilterOptionsSchema>;
export type FilterAttribute = z.infer<typeof FilterAttributeSchema>;

// --- Wrapped (plans/wrapped.md) ---

const WrappedGameSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  coverImageId: z.string().nullable(),
});

/**
 * L'anno di un utente, calcolato all'apertura. `basis` dice da dove vengono le
 * ore: `history` dallo storico datato, `touched` dai giochi la cui ultima
 * partita cade nell'anno, con le ore totali (il 2026, quando lo storico parte a
 * dicembre). `pileSince` è il giorno da cui la pila è contata, se l'anno ha
 * lo storico degli stati solo in parte.
 */
export const WrappedSchema = z.object({
  year: z.number().int(),
  // Solo nella pagina condivisa: il titolo è «Il 2026 di …».
  name: z.string().nullable(),
  basis: z.enum(['history', 'touched']),
  pileSince: z.string().nullable(),
  playedGames: z.number().int(),
  minutes: z.number().int(),
  topGames: z.array(
    WrappedGameSchema.extend({
      minutes: z.number().int(),
      artworkImageId: z.string().nullable(),
    }),
  ),
  platforms: z.array(
    z.object({
      slug: z.string(),
      name: z.string(),
      minutes: z.number().int(),
      // I più giocati su quella piattaforma, al più 8.
      covers: z.array(z.string()),
    }),
  ),
  added: z.object({
    count: z.number().int(),
    games: z.array(WrappedGameSchema),
  }),
  pile: z.object({
    added: z.number().int(),
    finished: z.number().int(),
    dropped: z.number().int(),
    // I giochi ancora da giocare, adesso: lo sfondo della schermata.
    covers: z.array(z.string()),
  }),
  genres: z.array(
    z.object({
      id: z.number().int(),
      // L'id IGDB, stabile fra un database e l'altro: sceglie l'icona.
      igdbId: z.number().int(),
      name: z.string(),
      minutes: z.number().int(),
    }),
  ),
  // Le copertine dei giochi giocati, per gli sfondi.
  covers: z.array(z.string()),
});
export type Wrapped = z.infer<typeof WrappedSchema>;

export const WrappedYearSchema = z.number().int().min(2026).max(2100);
