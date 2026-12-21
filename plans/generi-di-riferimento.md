# I generi di riferimento

**Stato: chiuso il 21/12/2026**, dall'utente dopo averlo visto in produzione
(PR #197, `igdb:genres` lanciato sul server); voce `genreLabels` «fatta» nella
roadmap. Resta da fotografare l'app mobile: quel giorno non c'era un telefono
collegato. La seconda parte, il genere di riferimento, sta nel [13a](13-ai.md).

Nasce da una richiesta dell'utente: ogni gioco ha una categoria con cui lo si riconosce — Hollow Knight è un
metroidvania, Doom un FPS, Mass Effect un GDR — e i generi IGDB non la dicono.
È un'anticipazione fuori dall'ordine degli step
([ordine di sviluppo](../docs/ordine-sviluppo.md)): la prima parte non usa l'AI,
e serve al filtro di «cosa gioco adesso» già da sola.

## Il problema

- I **generi IGDB** sono larghi e sono più d'uno per gioco, senza un principale.
  Blasphemous: Platform, Role-playing, Hack and slash, Adventure, Indie.
  Metroidvania, soulslike e roguelike non sono generi IGDB.
- Le **keyword IGDB** li contengono (Blasphemous ha `metroidvania` e
  `soulslike`), ma in mezzo a decine di voci che non sono generi (`steam cloud`,
  `you can pet the dog`, `previously on - utomik`). Oggi non le chiediamo:
  `DETAIL_FIELDS` in [igdb.ts](../apps/api/src/external/igdb.ts) ha generi,
  temi, modalità e prospettive.
- Le keyword **mancano sui giochi nuovi**: Absolum (2025) ne ha una sola,
  `nextfest june 2025`. Per Steam è un beat 'em up roguelite: i **tag di
  Steam**, votati dagli utenti e ordinati per voti, ci sono anche quando IGDB
  è ancora vuoto.

## L'approccio, in due parti

1. **Le etichette di genere** (questo lotto). Un elenco chiuso, scritto da noi
   e tradotto, e per ogni gioco le voci dell'elenco che si ritrovano nelle sue
   keyword o nei suoi generi IGDB. Più d'una per gioco: Blasphemous →
   metroidvania, soulslike, platform, così «ho voglia di un soulslike» lo
   trova. Deterministico e gratis, da **tre fonti**:
   - le **keyword IGDB**, dalla chiamata dell'enrichment che si fa comunque;
   - i **generi e le prospettive IGDB**, che abbiamo già;
   - i **tag di Steam**, per i giochi che hanno un id Steam in
     `external_ids`. Non chiedono account né chiave: si leggono dalle API
     pubbliche del negozio (`IStoreBrowseService/GetItems` con
     `include_tag_count`, provato anonimo il 21/12).

   Le fonti **non si sommano**: se i dieci tag Steam più votati accendono
   almeno un'etichetta valgono solo quelli, altrimenti keyword e generi IGDB.
   Lo ha deciso il probe (vedi «Le misure»).

2. **Il genere di riferimento** (dopo, nel 13a). Una voce sola fra le etichette
   del gioco, quella del badge: Blasphemous → metroidvania. Scegliere fra
   metroidvania e soulslike è un giudizio, quindi lo fa l'LLM, e l'admin lo
   corregge a mano. Si salva accanto chi l'ha scelto (modello o admin), come per
   gli embedding. Va in [13-ai.md](13-ai.md) quando si arriva lì. I tag di
   Steam, che sono ordinati per voti, danno già un candidato gratis (il primo
   tag che sta nell'elenco): il 13a misura quanto l'LLM fa meglio di così.

## L'elenco

40 voci, in `genreLabelValues` di
[vocabulary.ts](../packages/contracts/src/vocabulary.ts); la mappa, con keyword,
generi IGDB e id dei tag Steam per ogni voce, è `GENRE_RULES` in
[genre-labels.ts](../apps/api/src/services/genre-labels.ts). Rispetto alla bozza
il probe ne ha aggiunte sei: horror, sandbox, vita in fattoria (`life_sim`,
Stardew Valley), dungeon crawler, sparatutto dall'alto (`top_down_shooter`,
Ruiner) e action adventure, quest'ultima **solo dal tag di Steam**: la keyword
IGDB `action-adventure` sta anche su Mass Effect 2 e Hollow Knight.

**Indie non c'è**: dice chi ha fatto il gioco, non come si gioca, e come genere
IGDB è già nel filtro. Inside avrà puzzle, platform (e forse avventura
narrativa), non «indie».

Le voci si scrivono in `vocabulary.ts` come chiavi stabili in inglese
(`metroidvania`, `souls_like`, `fps`…); quello che si legge sta nei file dei
messaggi, italiano e inglese. La mappa keyword → voce sta nell'api, non nel
contratto: è un dettaglio dell'enrichment.

## Le misure (21/12/2026)

`pnpm --filter api genres:probe` su tutto il DB di sviluppo, 2586 giochi: 2211
con keyword IGDB, 2244 con tag Steam.

- **Accanto a Steam, generi e keyword IGDB sono rumore.** Sui giochi Steam,
  etichette che venivano solo dai generi IGDB: Prey «puzzle» e «GDR», Fallout 2
  «puzzle», Mafia III «guida», Fall Guys «guida», Forza Horizon 4 «battle
  royale» (277 «GDR» su 753, 191 «puzzle» su 609). Solo dalle keyword: Dark
  Souls II «metroidvania», Resident Evil 6 «sparatutto dall'alto», Baldur's
  Gate III «dungeon crawler». Da qui la regola: Steam prima, IGDB per chi
  Steam non ha (le console).
- **Solo i dieci tag più votati.** Più in basso stanno quelli che hanno messo in
  pochi: Hollow Knight ha Open World al diciassettesimo posto.
- **Un gioco con più appid prende quello con più tag**: Doom (2016) ne ha due, e
  il primo ha il solo «Action».
- **Il tag Massively Multiplayer non vale MMO**: Steam lo dà a Fall Guys. Resta
  MMORPG.
- **Senza nessuna etichetta: 57 giochi** (2%), quasi tutti schede IGDB vuote o
  edizioni senza dati (Dishonored: Definitive Edition).
- **I temi IGDB contano per chi non ha Steam** (deciso con l'utente dopo
  Zelda: Breath of the Wild, che usciva solo «puzzle»): Open world, Sandbox,
  Survival, Horror, Stealth, Party, 4X e Business sono temi, non generi, e
  accendono la voce corrispondente. Sui 417 giochi senza Steam ne cambiano 120,
  i senza etichette scendono da 57 a 44. Zelda → open world, sandbox, puzzle;
  The Last of Us Part II → sparatutto in terza, horror, survival, stealth.
  Il rumore che portano è quello di IGDB: Bloodborne «open world», Super Mario
  Odyssey «open world» e «sandbox». La keyword `action-adventure` resta fuori.
- **Il punto debole sono le console**, dove restano keyword, generi e temi
  IGDB: Luigi's Mansion 3 esce solo «horror». È lì che il
  13a, o la correzione a mano, servirà di più.

Com'escono gli esempi: Hollow Knight → metroidvania, platform, soulslike;
Blasphemous → metroidvania, soulslike; Doom → FPS; Mass Effect → GDR,
sparatutto in terza; Inside → platform, puzzle, horror; Hades → roguelike, hack
and slash; Slay the Spire → roguelike, deckbuilder, carte; Elden Ring →
soulslike, open world, GDR, GDR d'azione; Heavy Rain e Until Dawn → avventura
narrativa (dalle keyword, non sono su Steam).

## Dove si salva

**`games.genre_labels`**: un array dell'enum delle voci, default vuoto, con un
indice GIN per il filtro. Non in `igdb_attributes`: lì ogni riga è una voce di
IGDB con il suo id, mentre qui più keyword diverse diventano una voce nostra, e
la chiave `(kind, igdbId)` non avrebbe niente da tenere. Sta su `games` e non
lato `backlog` perché è un attributo del gioco, uguale per tutti, come i generi:
non è una terza tassonomia personale accanto a tag e categorie.

Un gioco senza keyword né generi resta con l'array vuoto: nessuna query assume
che ci sia qualcosa.

## I passi

1. ✅ **Probe** `pnpm --filter api genres:probe [n] [--all] [--titolo=…]`: prende n giochi del DB di
   sviluppo, chiede a IGDB `keywords.slug` (500 id per richiesta) e a Steam i
   tag di quelli che hanno un id Steam, tutto in sola lettura e senza account.
   Applica la mappa e stampa: le etichette di ogni gioco con la fonte che le
   ha accese, i giochi rimasti senza nessuna, e le keyword e i tag più
   frequenti che la mappa non raccoglie, per trovare i sinonimi che mancano.
   Dice anche quanto rende ciascuna fonte da sola. L'elenco qui sopra si
   corregge su quello che esce, prima di toccare lo schema. Per un'edizione
   senza generi prova il gioco padre (`parentIgdbId`).
2. ✅ (in parte) **Vocabolario**: le voci sono in `vocabulary.ts`; i messaggi
   mancano.
   **Messaggi**: i nomi in `apps/web/messages` e `apps/mobile/messages`, it
   ed en.
3. ✅ **Schema**: la colonna e l'indice in
   [games.ts](../packages/db/src/schema/games.ts), migration con
   `pnpm db:generate`.
4. ✅ **Enrichment**: `keywords.slug` in `DETAIL_FIELDS`, e
   `saveGenreLabels` in
   [genre-labels.ts](../apps/api/src/services/genre-labels.ts), chiamata da
   `enrichGameFromIgdb` dopo `saveIgdbMetadata` e **non dentro**:
   `saveIgdbMetadata` la usa anche `igdb:media`, che non deve chiedere niente a
   Steam. Così l'appid che IGDB porta conta già. I tag Steam si chiedono solo
   se il gioco ha un appid; se Steam non risponde il job riesce lo stesso,
   restano le etichette che c'erano e un gioco che non ne ha prende quelle di
   IGDB. Il ripiego sul gioco padre del probe non c'è: un caso su 2586. Test in
   [genre-labels.test.ts](../apps/api/src/services/genre-labels.test.ts), dieci
   casi contro Postgres con IGDB e Steam stubbati al confine.
5. ✅ **Arnese per i giochi già arricchiti**: `pnpm --filter api igdb:genres
[quanti]`, come `igdb:types`: IGDB 500 id per richiesta, Steam 100 appid,
   solo la colonna. Lanciato sul DB di sviluppo il 21/12: 2586 giochi, 2541
   con etichette, 45 con la lista vuota. Il filtro `@>` usa l'indice GIN.
6. ✅ **Contratto e filtro**: `genreLabels` su `GameDetail` e fra le opzioni
   del filtro (solo le voci del backlog visibile, nell'ordine dell'elenco), il
   criterio `genres` in
   [backlog-search.ts](../apps/api/src/services/backlog-search.ts), «tutti
   presenti» con `genre_labels @> ...`. Playlist a filtro e dado lo prendono
   da sé, perché passano dallo stesso schema.
7. ✅ **Web**: il gruppo «Genere» nel pannello dei filtri, dopo il tipo, e il
   chip; i badge nella hero della pagina del gioco, viola e prima di quelli
   IGDB, cliccabili verso `/backlog` se la voce è fra le opzioni. Il gruppo dei
   generi IGDB diventa «Generi IGDB», perché accanto a «Genere» non si
   distingueva. Un genere o tema IGDB che si chiama come un'etichetta già
   mostrata non si ripete (Zelda: Puzzle, Open world, Sandbox).
8. ✅ **Mobile**: lo stesso gruppo nel foglio dei filtri, e i badge in testa
   alla sezione «Generi e temi» della scheda, senza i doppioni. **Non
   fotografato**: il 21/12 nessun telefono era collegato.
9. ✅ **Docs e roadmap**: [modello-dati.md](../docs/modello-dati.md), la
   seconda parte in [13-ai.md](13-ai.md), `apps/web/AGENTS.md`, la voce
   `genreLabels` «in corso».

Non è una schermata nuova: un gruppo in un pannello di filtri che c'è e dei
badge accanto a quelli che ci sono, quindi niente wireframe.

## Verifiche

- `pnpm --filter api test`, `pnpm lint`, `pnpm check-types`.
- Arnese lanciato sul DB di sviluppo, poi qualche gioco noto a mano: Hollow
  Knight, Blasphemous, Doom, Mass Effect, Inside, Absolum.
- `/backlog` col filtro «metroidvania» e la pagina di Blasphemous, fotografate
  in tema chiaro e scuro, desktop e telefono; lo stesso sull'app mobile.
- Su prod, dopo il deploy, l'arnese va lanciato una volta (vedi
  [vps.md](../docs/vps.md)).
