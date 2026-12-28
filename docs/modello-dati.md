# Modello dati

Parte della documentazione in `docs/`, spostata dal CLAUDE.md della radice. Gli altri file: [modello-dati](modello-dati.md), [import-librerie](import-librerie.md), [negozi](negozi.md), [ordine-sviluppo](ordine-sviluppo.md), [scelte-scartate](scelte-scartate.md).

`games` contiene il gioco e i suoi embedding. `backlog` contiene possesso, stato e
`userId`. Il filtro per utente si fa con una **JOIN `backlog` → `games`**, mai
mettendo `userId` su `games`.

## `games` è condiviso tra tutti gli utenti

Se l'utente 2 importa un gioco già presente, **riusa la riga esistente**: il costo
di enrichment si paga una volta sola. È il vantaggio che cresce col numero di
utenti, e vincola l'identità dei giochi:

- `games` ha un UUID interno e **`igdbId` come chiave esterna canonica** (unique).
- `external_ids` (`gameId`, `source`, `externalId`) mappa Steam appid, GOG, PSN,
  Xbox… **tutti sulla stessa riga `games`**. Ogni nuova libreria importabile
  aggiunge righe qui, non colonne a `games`.
- `external_ids.store_title` è il nome che il negozio dà a quell'id, come l'ha
  visto l'ultimo import: lo riscrive ogni import, su tutte le voci risolte, e
  la risoluzione a mano di uno scarto. Serve all'admin per capire quale di due
  id sullo stesso gioco sia quello agganciato male — su Epic sono due codici
  senza una pagina da aprire. Nullo dove l'id l'ha portato IGDB e nessuno l'ha
  ancora importato.
- `external_ids.store_image_url` è la copertina che il negozio dà a quell'id,
  scritta negli stessi punti del titolo; una voce che non la porta non la
  cancella. Serve perché il titolo può ingannare: Epic chiama _Aiko's Choice_
  col nome del gioco base, ma la copertina la manda giusta. Su Steam resta
  nulla, la compone `storeCoverUrl` dall'appid.
- `external_ids.store_release_year` è l'anno d'uscita che il negozio dà a
  quell'id, scritto dall'import come la copertina: lo danno solo GOG ed EA, e
  una voce senza anno non lo cancella. Distingue l'originale dal remake che
  IGDB chiama allo stesso modo (_State of Mind_ del 2018 e del 2022), nella
  scheda della copia di «Segnala un errore».

Flusso di risoluzione, all'inserimento (manuale o da import):

1. cerca in `games`; se c'è, collega e usa i dati esistenti
2. se non c'è, cerca su IGDB
3. se il risultato è ambiguo, **mostra all'utente una lista di scelta**

Un gioco senza `igdbId` è quindi semplicemente un gioco non ancora risolto:
**nessuna query può assumere che i metadata siano popolati**.

### Lo slug: `games.slug`

L'indirizzo della pagina del gioco è uno slug nostro (`/games/hollow-knight`),
non l'UUID e non lo slug IGDB (`igdb_slug`, che IGDB riscrive quando rinomina
e per questo non è unique). Le regole (12f):

- **unique e not null**, calcolato dal nome **quando la riga nasce**, e da lì
  **non cambia più**, nemmeno se l'enrichment corregge il nome: un link non si
  rompe.
- **Ai doppioni l'anno di uscita** (`god-of-war-2018`), poi l'id IGDB; il
  primo arrivato tiene lo slug pulito. Un gioco non risolto, senza anno né id,
  prende un suffisso casuale.
- **La regola sta in un punto solo**, `apps/api/src/services/game-slug.ts`, e
  la usano tutte le strade che creano un gioco (`createGame`,
  `resolveGameFromIgdb`, `linkExternalGames`). All'import l'anno arriva con la
  stessa richiesta IGDB che risolve gli id dei negozi. Due import che creano
  insieme due omonimi non falliscono: chi perde il vincolo rilegge e riscrive
  (`retryOnSlugConflict`).
- Le righe che c'erano prima della colonna l'hanno avuto dalla migration 0031,
  con la stessa regola in SQL.

### Che cos'è la scheda: `game_type`

IGDB non indicizza solo giochi: la stessa tabella tiene DLC, espansioni,
bundle, remaster e port, e un import che aggancia per nome può benissimo
prendere la scheda del DLC. In lista quel DLC è identico a un gioco, e da fuori
non c'è modo di accorgersene.

Quindi `games` porta **`game_type`** — un insieme chiuso in `gameTypeValues`,
tradotto dai numeri di IGDB in un punto solo (`gameTypeFromIgdb`) — e
**`parent_igdb_id`**, il gioco da cui la scheda discende: quello di un DLC,
l'originale di un remaster. Tre cose da tenere
insieme:

- **è un dato, non una preferenza.** Che sia un DLC lo dice IGDB; che non lo si
  voglia vedere lo dice l'utente, ed è `backlog.hidden_at`. Non vanno confusi.
- **`main_game` è esplicito, null vuol dire «non lo so»**: un gioco non ancora
  arricchito, o un tipo che IGDB ha aggiunto dopo di noi. La UI non mostra
  niente in nessuno dei due casi.
- **l'id del padre è quello di IGDB, non il nostro UUID**: il gioco padre può
  non essere ancora in `games`, e una FK verso una riga che non c'è impedirebbe
  di scrivere il figlio.

Nessuno nasconde né esclude i DLC da solo: un'espansione come _Phantom Liberty_
si gioca eccome. Il tipo si **mostra** — un badge accanto al titolo quando non è
un gioco principale — e si **filtra**, ma nessun filtro è acceso di default.

Il filtro è in **OR**, come lo stato: una riga ha esattamente un tipo, quindi
l'AND darebbe sempre zero. E
un gioco **senza** tipo non risponde a nessuna spunta, perché null vuol dire
«non lo so» e non «è un gioco»: senza filtro c'è, con «Gioco» spuntato no. È la
stessa regola dei NULL che vale per la durata.

Allo step 13 il tipo dirà se un DLC è un candidato a sé o solo insieme al suo
gioco.

### Media, autori e giochi legati

Per la pagina del gioco (12d) l'enrichment IGDB scrive anche, dalla stessa
chiamata di dettaglio e senza richieste in più:

- **su `games`**, perché sono del gioco e uguali per tutti: gli `image_id` di
  artwork e screenshot (`artwork_image_ids`, `screenshot_image_ids`), i video
  di YouTube (`videos`: id e nome), sviluppatori ed editori (`developers`,
  `publishers`). Si mostrano e basta, nessuno ci filtra: array, non tabelle.
  **Null vuol dire «non ancora chiesto», la lista vuota «IGDB non ne ha»**:
  l'arnese `pnpm --filter api igdb:media` riempie i giochi arricchiti prima
  delle colonne, e lavora proprio su questa distinzione.
- **su `games`**, le piattaforme su cui IGDB dice che il gioco è uscito
  (`platform_igdb_ids`, id IGDB e non nostri slug), con la stessa distinzione
  fra null e lista vuota e il suo arnese, `igdb:platforms`. Non servono a
  mostrare niente: dicono se una copia può essere quel gioco (9b PSN, vedi
  [import-librerie](import-librerie.md)).
- **su `games`**, i link del gioco secondo IGDB (`websites`, `{ type, url }[]`,
  16/10/2026): sito ufficiale, Wikipedia e negozi, solo i tipi che la pagina
  mostra e coi nomi nostri (`gameWebsiteTypeValues`), uno per tipo e solo
  `http(s)`. Stessa distinzione fra null e lista vuota, col suo arnese,
  `igdb:websites`. Per un negozio **vince il link nostro** (`storeGameUrl`:
  l'id di `external_ids` o la pagina salvata dall'import), e quello di IGDB
  riempie dove manca: è così che Epic, Nintendo e GOG senza pagina hanno un
  link. Piano in `plans/link-pagina-gioco.md`.
- **in `igdb_attributes`**, accanto a generi e temi, le serie (`series`, dalle
  `collections` di IGDB, 28/12/2026). `franchises` no: è il marchio, e copre
  metà dei giochi. Un gioco può averne più d'una. L'arnese per i giochi
  arricchiti prima è `igdb:series`. I giochi di ogni serie, anche quelli che
  nessuno possiede, stanno in **`series_games`**: un elenco per serie, senza FK
  verso `games` come `game_related`. Piano in `plans/serie.md`.
- **in `game_related`** il padre, remake, remaster, edizioni estese e giochi
  simili (`kind`), con `igdb_id`, nome, copertina e posizione. Il padre sta qui
  oltre che in `parent_igdb_id`, che è solo un id: la pagina lo mostra come
  scheda anche se non è in catalogo. L'ordine dell'enum è quello delle schede, e
  con una voce nuova va tenuto: la pagina ordina su quello. Quali legami di IGDB
  sono rimasti fuori, e perché, è in `plans/edizioni-estese.md`. Una tabella e non un array perché il
  gioco legato **può non essere in `games`**, e non ci si aggiunge: una decina
  di simili per gioco sono migliaia di righe che nessuno possiede, ciascuna col
  suo enrichment, e una riga di `games` non si cancella. Niente FK su
  `igdb_id`: il «ce l'hai» è una JOIN `igdb_id` → `games` → `backlog`, che
  trova il gioco da sola quando un giorno entra. L'enrichment la riscrive
  intera a ogni giro, dentro la sua transazione.

Il link alla pagina del negozio invece è **della copia**, non del gioco:
`ownerships.store_page`, in [import-librerie](import-librerie.md).

### Fondere due righe: l'unica volta che `games` perde una riga

Una riga di `games` non si cancella, **tranne l'assorbita di una fusione**
(11b, `apps/api/src/services/admin-merge.ts`): lo stesso gioco con due id lo
fonde un admin, e la riga che resta è quella con `igdbId` (altrimenti la più
vecchia). La cancellazione viene **dopo** aver spostato tutto ciò che la
puntava, e la transazione si annulla se un backlog è rimasto lì — la cascata
non deve portarsi via niente. Due giochi con `igdbId` non si fondono: sono due
giochi IGDB. Le regole per chi aveva entrambe le righe (`excluded` vince, poi
lo stato più avanzato; il voto della riga modificata per ultima; note unite;
tag, copie e rifiuti sommati) sono in `merge-rules.ts`. Punteggi, fonti,
attributi e giochi legati restano quelli del sopravvissuto: l'enrichment li
riscrive.

## `backlog` = possesso

Se esiste la riga in `backlog`, l'utente possiede il gioco. Punto: nessun flag di
possesso. Conseguenze:

- **una riga per gioco/utente**, con stato e valutazione. I possessi stanno in una
  **tabella a parte** collegata a `backlog`, così stato e voto non si duplicano.
  Ogni riga è `(backlog, piattaforma, store)`: **piattaforma e store sono campi
  distinti** — su PC lo stesso gioco può stare su Steam _e_ GOG. La piattaforma è
  il filtro hard ("stasera ho la Switch accesa"), lo store dice da dove lanciarlo
  e da quale import proviene, e può restare vuoto sugli inserimenti manuali.
- **la wishlist è una tabella separata**, non giochi "non posseduti" dentro
  `backlog`. Così ogni query su `backlog` resta semplice. Comprato il gioco, la
  riga migra. Anche i giochi in wishlist puntano a `games` e vanno arricchiti:
  durata e voti servono _prima_ dell'acquisto — e la spazzata dell'enrichment
  legge tutta `games`, non solo i giochi di un backlog, quindi non serve altro.
  È lo **step 15b**: sono **liste con nome**, a mano (vedi «Le playlist», sotto),
  e un gioco può stare in più liste.
- **stato**: `backlog` / `playing` / `played` / `completed` / `dropped` /
  `excluded`. `completed` è il 100%, il platinato: `played` resta «finito», e
  «completato» dice di più (12c). Lo sceglie solo l'utente: dedurlo dai trofei
  PSN è un'altra storia. `excluded` ("non voglio giocarlo") è uno stato, non una
  tabella: è un segnale negativo esplicito e allo step 13 vale più di molte
  valutazioni positive.
- **la data di aggiunta è `added_at`, non `created_at`**. `created_at` è quando
  è nata la riga, e su una libreria importata è lo stesso istante per mille
  giochi. `added_at` è quando il gioco è entrato nella libreria: la scrive
  l'import dove il negozio la dà (quali, in [negozi](negozi.md#la-data-dacquisto)),
  altrimenti resta quella dell'import, e l'utente la corregge dal form.

  **Le date sono due livelli**: una per copia, `ownerships.acquired_at`, e una
  per gioco, `backlog.added_at`. Lo stesso gioco su GOG nel 2019 e su Epic nel
  2022 tiene tutte e due le date, ognuna sulla sua copia; quella del gioco è
  la più vecchia fra le copie e la sua. Il form e l'ordinamento «aggiunto»
  usano solo quella del gioco. La data della copia è nulla dove il negozio non
  la dà e sugli inserimenti manuali.

  L'import le scrive **solo all'indietro**: sulla copia
  `least(acquired_at, data del negozio)`, sul gioco
  `least(added_at, min(acquired_at delle copie))` (`advanceAddedAt`). Fra due
  negozi vince il primo acquisto, un reimport non sposta niente, e una
  correzione a mano più vecchia sopravvive. Il rovescio è voluto: una
  correzione a mano _più recente_ della data del negozio il reimport la
  riporta indietro, perché il negozio sa quando l'hai preso. Togliere una
  copia non ricalcola la data del gioco.

  **Anche gli scarti si tengono la data** (`unresolved_imports.acquired_at`):
  risolti a mano, la passano alla copia e il gioco la prende con
  `advanceAddedAt`, come dopo un import. Senza, un gioco collegato a IGDB a
  mano risultava aggiunto il giorno in cui lo si collegava.

### Lo storico: ore e stati nel tempo

`backlog` e `ownerships` dicono com'è adesso; due tabelle dicono com'è
cambiato, per il riepilogo dell'anno ([plans/wrapped.md](../plans/wrapped.md)).

- **`play_entries`**: quanto si è giocato e in che giorno, una riga per
  `backlog`. L'import scrive la differenza fra il totale nuovo della copia e
  quello di prima (`recordPlaytimeChanges`); il primo totale entra **senza
  giorno**, perché sono ore di prima di PileCue. Le ore di un gioco sono la
  somma delle righe. L'utente non le sfoglia: corregge tempo e numero di
  partite dal dialogo «Modifica», e la differenza diventa una riga `manual`
  (anche negativa) nel giorno di «Giocato l'ultima volta», che sta in
  `backlog.last_played_at`. L'import fa la differenza sul valore della copia,
  non sulle righe, quindi non annulla le correzioni.
- **`backlog_status_changes`**: ogni cambio di stato, con lo stato di prima.
  **La scrive un trigger in Postgres** (migration 0074), l'unico del repo: lo
  stato lo scrivono sette punti (modifica, nascita della riga, import da CSV,
  soglia del «giocato», fusione), e uno nuovo non deve poter dimenticare lo
  storico. Scrive solo se lo stato cambia davvero; alla nascita
  `from_status` è nullo. Dal TypeScript non si vede: chi cerca chi scrive la
  tabella la trova qui e sullo schema.

## I voti della critica stanno in `game_scores`, non su `games`

Sono tre numeri diversi — IGDB, OpenCritic, Metacritic — e uno di loro **dipende
dalla piattaforma**. Il numero che Metacritic pubblica come voto del gioco è
quello della piattaforma capofila, non una media:

    mafia   titolo 66   PC 88 (27 rec.)   Xbox 66 (33 rec., capofila)

Il gioco che uno ha su PC vale 88 e il numero di testa dice 66. Una colonna su
`games` — che è condivisa fra tutti gli utenti e non sa su cosa si gioca —
avrebbe dovuto scegliere quale delle due bugie raccontare.

Quindi: una riga per `(gioco, fonte, piattaforma)`, con **`platform_slug` nullo
a significare il voto complessivo** — l'unico che IGDB e OpenCritic danno. Le
colonne sono l'**unione** di ciò che le fonti danno, non l'intersezione: `tier`
e `percentRecommended` esistono solo su OpenCritic, i conteggi
positivi/neutri/negativi solo su Metacritic. "Il 97% dei critici lo consiglia"
dice una cosa che "vale 89" non dice, e allo step 13 pesa.

Su `games` resta il **denormalizzato**: `critic_score` e `critic_score_source`,
ricalcolati **nella stessa transazione** di ogni scrittura di `game_scores`
secondo una precedenza scritta in un punto solo — **Metacritic → IGDB**
(`CRITIC_PRECEDENCE` in `apps/api/src/services/scores.ts`). Serve allo step 7:
il filtro "sopra 80" resta un confronto su una colonna indicizzabile invece di
tre sottoquery correlate nella query di ricerca. Quando l'utente sceglie una
fonte (`criticSource`), il filtro legge invece il voto complessivo di quella
fonte in `game_scores`, con un `EXISTS` sulla sola riga di `platform_slug` nullo. Ed è lo stesso numero che
mostrano le card, del backlog e della home: si filtra e si ordina su ciò che
si vede.

**OpenCritic non entra nella precedenza** (dal 12e; prima era in testa). Le
condizioni della sua chiave vogliono accanto al voto complessivo il loro nome e
un link, e su una card non c'è posto: finché vinceva lui la card doveva
nasconderlo, e filtro e ordinamento lavoravano su un numero che non si vedeva.
Il suo voto resta in `game_scores` e la pagina del gioco lo mostra. Il cambio
di precedenza ha ricalcolato i giochi già scritti con la migration 0028: una
precedenza nuova senza ricalcolo vale solo dalla prossima scrittura.

Il voto **non si traduce e non si media fra fonti**: OpenCritic pesa i critici
di punta e sta sistematicamente qualche punto sotto Metacritic. La scheda del
gioco li mostra tutti, con la fonte accanto.

E non si media nemmeno **dentro** la stessa fonte, perché capita che una fonte si
contraddica: su _Alien Breed_ la stessa pagina Metacritic elenca due volte
`playstation-vita`, stesso nome e stesse nove recensioni, con voti diversi (64 e
68). Quella piattaforma si **scarta**, il resto della scheda si scrive. È la
stessa regola del giudice dei titoli — davanti a due candidati appaiati non si
sceglie — e le alternative sono peggiori: mediarli darebbe un 66 che nessuno ha
pubblicato, tenere il primo lascerebbe decidere all'ordine del loro JSON. Un
doppione _identico_ invece non è una contraddizione: si tiene una riga sola.

La deduplicazione è obbligatoria, non un'accortezza: Postgres rifiuta una
`ON CONFLICT DO UPDATE` che tocchi la stessa riga due volte nello stesso comando,
quindi senza, quel gioco resta senza **nessun** voto — complessivo compreso — e
la spazzata ci riprova per sempre.

## Due tassonomie separate, da non fondere

- **generi e temi IGDB**: attributi del gioco, stanno su `games`, alimentano filtri
  ed embedding.
  - Accanto, sempre del gioco, le **etichette di genere** (`games.genre_labels`,
    dal 21/12/2026): un elenco chiuso nostro (metroidvania, soulslike, FPS…),
    perché i generi IGDB sono larghi e quei nomi non li hanno. Dai tag di Steam
    se ne accendono, altrimenti da keyword, generi e temi IGDB; regole e misure
    in [plans/generi-di-riferimento.md](../plans/generi-di-riferimento.md).
    Sono derivate, non una terza tassonomia: le scrive l'enrichment IGDB.
- **tag e categorie personali dell'utente** ("da rigiocare", "quando sono
  stanco"): scoped per utente, stanno lato `backlog`. Arrivati allo **step 5**,
  in `user_tags` (una tabella sola, distinta da `kind: tag | category`) più il
  raccordo `backlog_tags`. I **valori** li inventa l'utente, quanti ne vuole; ciò
  che è chiuso è l'insieme dei **campi** — l'utente non aggiunge un attributo suo
  con un valore arbitrario — e per questo niente JSONB e niente EAV. Il confronto
  sul nome è insensibile alle maiuscole, o "Da rigiocare" e "da rigiocare"
  spaccherebbero in due lo stesso mucchio.

  Il vocabolario è **per utente, non condiviso**, al contrario di `games`. Lì si
  condivide perché l'enrichment costa e va pagato una volta sola; un tag non
  costa niente da creare, quindi l'unico guadagno sarebbe suggerire agli altri le
  proprie parole — e in cambio rinominarne una o cancellarla diventerebbe un
  gesto che tocca la libreria di sconosciuti, con una moderazione da inventare.
  L'elenco è anche intimo ("da giocare con mia figlia"), e in una lista da
  spuntare lo si rilegge tutto ogni volta.

  Togliere la spunta e cancellare sono due gesti diversi: il primo stacca il tag
  da quel gioco e lo lascia nel vocabolario — se sparisse all'ultimo utilizzo la
  lista si svuoterebbe da sé — il secondo lo toglie **da tutti i giochi**, per
  cascade sul raccordo, ed esiste perché altrimenti un refuso resterebbe nella
  lista per sempre.

## Le playlist: una domanda, non una risposta (step 15a, 15d)

`playlists` salva un `BacklogQuery` con un nome, per utente. **Non contiene i
giochi**: la query gira a ogni apertura sul backlog di chi la possiede, quindi
una playlist segue il backlog da sola.

- **`query` è un JSONB senza versione.** Un campo nuovo è opzionale e non rompe
  niente; rinominare o togliere un campo, o cambiare un valore di un enum, vuole
  una migration che riscrive le righe, o Zod lo scarta in silenzio e la playlist
  mostra più giochi del previsto. Non salva la pagina, la vista né `hidden`.
- **I tag stanno nella query per id**, e un tag cancellato si ignora quando la
  playlist gira: ignorarlo è meglio che svuotare la lista, e si dice quanti
  mancano (`missingTags`).
- **`position`** è l'ordine scelto dall'utente. Non è unico: spostare riscrive le
  posizioni di tutte le sue playlist, e le nuove vanno in fondo.
- **`share_token`** è il link pubblico: 128 bit casuali, unico, nullo se la
  playlist non è condivisa. Chi ha il link la vede senza account. **Esce il
  gioco, mai niente dell'utente**: il nome della playlist, i giochi come li
  mostra il catalogo (`Game`), i filtri senza i tag, e lo stato di chi guarda.
  Mai stato, voto, note, tag, possessi, ore, date, né chi è il proprietario; mai
  i giochi nascosti né quelli `excluded`, qualunque cosa dica il filtro. Un link
  revocato e uno inesistente rispondono allo stesso modo, e il link non va
  nell'esportazione dell'account (c'è solo se è condivisa). La regola è provata
  da test che cercano i valori e i nomi dei campi nella risposta pubblica.

### Le liste a mano: `playlists.kind = 'wishlist'` (step 15b)

`playlists` ospita due cose, distinte da `kind`: le playlist a filtro (`filter`, con
una `query`) e le liste a mano (`wishlist`, senza). Un vincolo dice che la `query`
c'è se e solo se il tipo è `filter`, e il nome è unico per `(utente, tipo, nome)`:
una playlist «Brevi» e una lista «Brevi» non si contendono il nome. **Ogni
funzione lavora sul proprio tipo e solo su quello**: un id di lista dato a una
funzione delle playlist si comporta come un id inesistente, e viceversa. Anche
l'ordine («Sposta su», «Sposta giù») è dentro il tipo, e si condividono col link
solo le playlist a filtro e quelle aperte (`curated`, più sotto).

I giochi di una lista stanno in `wishlist_items(list_id, game_id, added_at)`:
**solo il gioco e la data** (più la posizione nelle playlist aperte). Non c'è `user_id`, che lo porta la lista, e le
funzioni risolvono la lista filtrando per utente prima di toccare le voci.

- **Un gioco o è in una lista o è nel backlog.** Quando entra nel backlog — dal
  dialogo o da un import: `addToBacklog` e `ensureBacklogEntries`, i due soli punti
  dove nasce una riga di `backlog` — esce da **tutte** le liste dell'utente
  (`dropFromWishlists`). Non basta: la **lettura** di una lista esclude comunque
  i giochi che l'utente ha nel backlog, così una strada di scrittura che se ne
  dimenticasse non mostra un gioco già comprato.
- **Togliere un gioco dal backlog non lo rimette in lista**, e **aggiungere a una
  lista un gioco che hai nel backlog è un conflitto**.
- **Il primo «aggiungi», senza liste, ne crea una che si chiama «Wishlist»**: chi
  vuole solo mettere da parte un gioco non deve inventare un nome.

### Le wishlist dei negozi: `playlists.kind = 'store_wishlist'` (step 15e)

Una per **account collegato** (Steam, GOG, PlayStation), nella stessa tabella delle
altre liste, con `store_account_id` valorizzato **se e solo se** il tipo è
`store_wishlist` (un vincolo, `playlists_kind_store_account_check`) e un indice unico
su `store_account_id`: una lista per account. Il nome lo compone il sistema alla
creazione («Steam · sanvitest») e poi è dell'utente. I giochi stanno in
`wishlist_items`, come per le liste a mano.

La differenza che conta è **chi le scrive**: l'import, non l'utente. Una lista di
negozio **rispecchia il negozio** — un gioco che il negozio non ha più esce, uno che
c'è entra — e non se ne aggiungono né se ne tolgono giochi a mano. Si rinomina, si
sposta (dentro il proprio gruppo: le liste a mano vengono prima) e si elimina; per
il resto, `playlists.ts` e `wishlist.ts` distinguono i tipi con `kind::text`, perché
un valore appena aggiunto a un enum non si può usare come letterale nella stessa
transazione della migration che lo crea (`55P04`).

- **Un gioco già nel backlog resta in lista** e la lista lo mostra con il suo
  stato: è l'opposto delle liste a mano, dove esce da tutte le liste entrando nel
  backlog. Qui la lista dice cosa c'è nel negozio, e l'utente può aver preso il gioco
  altrove (un regalo su Epic che Steam non toglie dalla wishlist).
- **Ciò che non si riconosce sta in `wishlist_unresolved`**, per utente e account
  (chiave unica `(store_account_id, external_id)`), e **non** in `unresolved_imports`:
  quella tabella è degli scarti della libreria e `importLibrary` ne cancella ogni
  volta ciò che non è nella libreria dell'account, quindi una voce di wishlist
  sparirebbe al primo import di libreria. `hidden_at` è una scelta dell'utente e un
  nuovo aggiornamento non la tocca; nome e copertina invece si riscrivono.
- **L'identità** passa da `external_ids`: appid Steam e id prodotto GOG come per la
  libreria; PlayStation per il **`titleId`**, il pezzo di mezzo dell'id di prodotto
  (`EP3643-PPSA06465_00-…` → `PPSA06465_00`), che è la chiave che la libreria PSN
  già scrive. Il titleId è **per console**: l'id PS5 di un gioco posseduto su PS4 non
  coincide, e si ripiega sul nome. Vedi [negozi](negozi.md).
- **L'esito dell'ultimo import** sta sull'account: `store_accounts.wishlist_synced_at`
  (l'ultimo riuscito; nullo = mai importata) e `wishlist_error` (`not_visible`,
  `reauth`, `failed`; nullo se l'ultimo è andato bene). Non c'entrano con
  `last_sync_at`, che è della libreria.
- **Scollegare l'account** toglie anche la sua lista e le sue voci non riconosciute:
  con `purge` ci pensa il cascade; con `keep` la riga dell'account sopravvive, e
  `unlinkStoreAccount` le toglie a mano, o la lista resterebbe orfana e immutabile.
- **Cancellare la lista** (`deleteStoreWishlist`) toglie lista, voci e non
  riconosciuti, e azzera data ed errore sull'account. Non mentre il suo import gira.
  Le scelte sulle voci nascoste si perdono: un nuovo import le riporta come nuove.
- **L'esportazione dell'account** ha `storeWishlists`: per account, i giochi in lista
  e le voci non riconosciute.

### Le playlist aperte: `playlists.kind = 'curated'` (step 15f)

Giochi **scelti a mano, nell'ordine voluto** («i 100 RPG più belli di sempre»),
nella stessa tabella, con i giochi in `wishlist_items` come le liste. Le voci hanno
in più **`position`**, un intero nullo nelle altre liste: un gioco nuovo va in fondo
(`max + 1`, letto nella stessa INSERT), uno tolto lascia un buco, e lo spostamento
(`moveCuratedGame`, «porta il gioco X al posto N») riscrive le posizioni di tutta la
lista da 0, in una transazione con la riga della playlist bloccata. A parità
decidono la data e il gioco. Su, giù, il trascinamento e «Sposta alla posizione…»
sono tutti quella funzione.

- **Le regole della wishlist non valgono**: ci stanno anche i giochi che hai nel
  backlog, entrarci non li toglie (`dropFromWishlists` guarda solo `wishlist`), non
  accendono il cuore (`wishlistedGameIds`, idem) e il conteggio li comprende tutti.
  Le card mostrano lo stato di chi guarda.
- **Si ordina solo per posizione**: niente menu dell'ordine, la ricerca sul titolo
  restringe senza rinumerare.
- **Si condivide col link** come una playlist a filtro, con lo stesso `share_token`
  e la stessa `/shared/$token`: escono i giochi nell'ordine scelto, anche quelli che
  il proprietario ha nascosto, e niente di suo. `SharedPlaylist` ha un `kind` per
  distinguere le due forme.
- **La fusione di due giochi** (11b) porta la posizione al gioco che resta.
- **L'esportazione dell'account** ha `curatedPlaylists`, coi giochi in ordine e il
  posto da 1.
