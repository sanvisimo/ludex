# La wishlist Nintendo

**Stato: fatto il 14/12/2026**, quando l'utente ha detto che il lotto è
pronto; in roadmap «fatto» dallo stesso giorno. Anticipato davanti al mobile su
decisione dell'utente. È un pezzo della [15e](15e-wishlist-negozi.md), che aveva lasciato
fuori Nintendo perché «nessuna API pubblica» ([docs/negozi.md](../docs/negozi.md)).
La probe è `pnpm --filter api nintendo:wishlist-probe <file> [--dry]`
([apps/api/CLAUDE.md](../apps/api/CLAUDE.md)).

## La richiesta

Portare in Ludex la wishlist dell'account Nintendo, come le liste dei negozi
della 15e: sola lettura, una lista per account.

## Misurato il 14/12/2026

L'indirizzo l'ha trovato l'utente nel browser:
`store.nintendo.com/api/wishlist/v2/getWishlist`, una rotta interna del My
Nintendo Store (Next.js su Vercel), non documentata. Anonima in GET risponde 405. Il cURL «Copia come bash» della pagina della wishlist, rifatto **una
volta** dalla probe:

- **POST senza corpo, coi cookie del negozio: HTTP 200**, 951 caratteri di JSON.
- **La forma**: `{ data: { total, has_next_page, items[] } }`; ogni voce ha
  `created_at` (la data di aggiunta, che GOG e PSN non danno) e
  `product: { category, id }`. Nessun titolo.
- **`category: 0` è un gioco digitale, e l'`id` è l'nsuid europeo**: i due
  provati sono nel catalogo di Nintendo Europa (Metroid Prime 4: Beyond, Switch;
  Hyrule Warriors: L'era dell'esilio, Switch 2). È la wishlist dell'eShop
  europeo, non quella del negozio americano.
- **`category: 4`** ha un id d'altra forma (`ee3q9j7d5s1mkyvl`): è lo stesso
  gioco come prodotto del negozio, vedi sotto.
- **La sessione è del negozio, non dell'account Nintendo.** Nessuno dei 23
  cookie è un JWT; i nomi (`usid`, `customerId`, `euid`, `sfrft`) sono quelli di
  Salesforce Commerce, su cui il negozio è costruito.
- **Akamai** (`_abck`, `bm_sz`) e una coda Queue-it proteggono il sito. Una
  richiesta dal server è passata; ripetute nel tempo non è detto.

## Misurato il 14/12/2026, secondo giro

La probe ora ha `--dry` (analizza il cURL e non manda niente) e stampa i
valori, le voci per categoria e gli attributi dei cookie rimandati.

- **A secco, il cURL della pagina dell'account** (l'utente vede la wishlist
  anche lì): la pagina è `store.nintendo.com/it-it/account`, non
  `accounts.nintendo.com`, e la richiesta è identica a quella della wishlist:
  POST senza corpo, **nessun `authorization`**, gli stessi 23 cookie del
  negozio.
- **Una richiesta con quei cookie: HTTP 200.** `total: 12`,
  `has_next_page: false`, 12 voci: 6 di `category: 0` (nsuid, `7001…`) e 6 di
  `category: 4` (`ee0q9j7dwjzwk762`, `ee3q9j7d5s1mkyvl`, …), per 6 giochi.
- **I cookie rimandati, corretto rispetto al primo giro**: `sfrft`,
  `customerId`, `euid` e `usid` tornano con `Max-Age=7689600` (89 giorni,
  scorrevole a ogni visita); `accessToken`, `refreshToken`, `idpToken` ed
  `encUserId` tornano **vuoti con `Max-Age=-1`, cioè cancellati**. Il primo
  giro ne stampava solo i nomi, e li aveva letti come un rinnovo. Se il valore
  di `sfrft` cambi a ogni richiesta (rotazione) non è misurato: la probe ne
  stampa la lunghezza, non il confronto.

## Cosa c'è già

Il riconoscimento delle voci è quasi tutto nel lotto dei
[prezzi console](prezzi-console.md): dall'nsuid il catalogo europeo dà titolo
e `titleId`, e la fonte `nintendo_eshop` tiene l'nsuid dei giochi già agganciati.
La strada sarebbe quella del PSN nella 15e: nsuid in `game_sources`, poi
`titleId` in `external_ids`, poi il nome; ciò che non si riconosce in
`wishlist_unresolved`.

## La sessione: si incolla il cURL (decisione del 14/12/2026)

Le tre strade erano: (1) come EA, l'utente incolla il cURL e la lista si
sincronizza quando lo vuole lui; (2) i cookie salvati cifrati e rinnovati da
noi; (3) il login Nintendo della 9d scambiato per una sessione del negozio.

- **La 3 non va.** Il negozio legge la wishlist solo coi suoi cookie, da
  qualunque pagina. Per averne una sessione servirebbe il suo login OAuth su
  `accounts.nintendo.com`, col suo `client_id` e i cookie del browser lì: il
  session token della 9d è del client dell'app e non lo fa.
- **La 2 non si fa**: terrebbe l'intera sessione del negozio, pagamenti
  compresi, e Akamai (`_abck`, legato all'impronta del browser) non è detto che
  la lasci passare nel tempo.
- **Scelta dell'utente: la 1.** Si incolla il cURL della wishlist e si
  sincronizza a richiesta, come EA (`oneShotStoreValues`: niente spazzata). I
  cookie servono al solo job e si cancellano appena finisce.

## Le pagine: una sola chiamata

- **Il sito non chiede mai la seconda pagina.** Nel suo JavaScript (letto
  dall'utente nel browser: in anonimo il negozio rimanda alla coda Queue-it)
  la chiamata è una `fetch` POST a `/api/wishlist/v2/getWishlist` con il solo
  `Content-Type: application/json`, senza corpo né parametri.
- **Con 43 articoli in wishlist** il browser ha fatto una chiamata sola.
- **Quindi l'import fa una richiesta.** Se `has_next_page` arrivasse `true`,
  l'import si ferma con un errore invece di allineare la lista a metà, che
  toglierebbe le voci mancanti.

## `category: 4`: lo stesso gioco, come prodotto del negozio

L'utente ha in wishlist **6 giochi**, e prima ne aveva 5: le voci erano 10, ora 12. Ogni gioco compare due volte, come nsuid (`category: 0`) e come prodotto
del negozio Salesforce (`category: 4`, `ee…`). Quindi:

- **si importano le sole voci `category: 0`**, e le `category: 4` si saltano;
- **`total` conta le voci, non i giochi**: non va mostrato come il numero della
  lista;
- un prodotto che il negozio vende solo fisico avrebbe forse la sola
  `category: 4`, e andrebbe perso. Non c'è sull'account provato, e non è
  verificato; nemmeno che le coppie abbiano lo stesso `created_at`.

## Il piano (approvato il 14/12/2026, cambiato lo stesso giorno)

**Prima versione, superata:** il cURL incollato, letto dal server coi soli
cookie (commit `b6e62f3`). Vista nel wireframe era troppo complicata: F12,
scheda Rete, «Copia come cURL». Un pulsante su PileCue che fa tutto da solo
non si può fare: il browser non lascia leggere a un sito i dati che un altro
ti mostra col tuo login, e Nintendo non ha un login per siti esterni.
Un'estensione del browser lo farebbe, ma va pubblicata e mantenuta su due
store: è un lotto a sé, da decidere pensando anche ad altri negozi.

**Scelta dell'utente: il preferito col codice (bookmarklet) che apre PileCue.**

1. **Il preferito.** Il dialog di PileCue dà un pulsante da trascinare una
   volta nella barra dei preferiti. Cliccato sulla pagina di
   `store.nintendo.com`, chiama `getWishlist` come il sito (stessa origine, i
   cookie del browser) e apre PileCue nella stessa scheda, con le voci
   `category: 0` (nsuid e data) e `has_next_page` nel frammento dell'indirizzo
   (`#`, che non arriva nei log del server). Porta l'id dell'account Nintendo
   di PileCue a cui va la lista. Se il negozio rifiuta (non sei entrato), lo
   dice lì, sulla pagina del negozio.
2. **I cookie non escono mai dal browser.** Il server non riceve né cURL né
   cookie, e non chiama il negozio: niente Akamai, niente sessioni da gestire.
3. **API.** `accounts.syncWishlist` prende `nintendo: { items, hasNextPage }`,
   obbligatorio per Nintendo; `hasNextPage: true` ferma l'import (`too_long`).
   Il resto è quello della prima versione: le voci col job, il riconoscimento
   dal catalogo europeo (`titleId`, poi il nome), niente aggiornamento
   automatico.
4. **Interfaccia.** Il dialog (dal cuore della scheda Nintendo e dall'«Aggiorna»
   della lista) spiega i due gesti; una pagina d'arrivo legge il frammento,
   accoda l'import e porta alla lista. **Prima il wireframe** da approvare. Sul
   mobile il bottone dice di aggiornare dal computer.
5. **Test**: il codice del preferito è logica pura di `apps/web/lib`, col banco
   del web; il resto contro Postgres come prima.
6. **Verifica**: l'utente trascina il preferito e lo prova sulla sua wishlist.
   È il suo browser che chiede al negozio, come aprendo la pagina. Da vedere lì
   se il negozio lascia girare un preferito col codice (CSP). Poi screenshot,
   chiaro e scuro, desktop e telefono, e `docs/negozi.md`.

## Provato il 14/12/2026

- **Il dialog, primo screenshot** (scuro, desktop): le righe dei passi erano
  alte 20 volte il carattere, perché in Tamagui un `lineHeight` numerico è un
  moltiplicatore. Ora è in pixel.
- **Zen (Firefox) non trascinava il pulsante**: il `Button` reso come link
  intercetta la pressione. Ora è un `<a>` del browser col disegno del bottone, e
  si trascina. Giudizio dell'utente: «macchinoso, ma funziona».
- **Prova vera** sulla wishlist dell'utente, dal suo browser: il negozio lascia
  girare il preferito (nessun blocco CSP) e il ritorno su Librerie accoda
  l'import. **Ma l'import non ha riconosciuto niente** (log: «7 voci, 0 in
  lista, 0 per nome, 7 da sistemare»): i 6 giochi in lista li ha agganciati
  l'utente a mano. Qui era scritto «6 su 6, nessuno da sistemare», guardando la
  lista e non il log: era falso. Vedi «Corretto dopo la PR #189».
- Al ritorno si resta su Librerie, con l'avviso e il cuore che gira, invece di
  andare alla lista come diceva il punto 4.
- **Screenshot**, fatti dall'utente: chiaro e scuro, desktop e telefono. Il
  dialog sta in una schermata e a finestra stretta va a capo pulito.

## Corretto dopo la PR #189 (14/12/2026)

Visto in uso dall'utente: in locale i prezzi Nintendo comparivano, online no.

- **Perché l'import non riconosceva niente.** Le voci della wishlist arrivavano
  a `resolveByName` senza piattaforma, e lì una voce senza piattaforma vale come
  PC (`platformSlug ?? 'pc_windows'`): IGDB trovava il gioco, e il controllo
  «gira su PC?» scartava ogni esclusiva Switch. Provato sui 5 giochi
  dell'utente: 0 senza piattaforma, 5 con la piattaforma Switch.
  `readNintendoWishlist` ora la dà dal catalogo: `nintendo_switch2` se fra i
  sistemi c'è Switch 2, altrimenti `nintendo_switch`.
- **L'nsuid della wishlist è l'aggancio all'eShop** (`nintendo_eshop`, stato
  `ok`), senza ricerca: il prezzo c'è subito, anche per i giochi che la ricerca
  dell'eShop per nome non trova. Non tocca un aggancio riuscito né uno scritto
  da un admin, salta un nsuid che ha già un altro gioco, e non scrive per i DLC.
- **Online non verificato**: con giochi già agganciati la causa dei prezzi
  mancanti può essere un'altra (la chiamata ai prezzi dalla VPS). Da guardare
  nel log dell'api (`prezzi nintendo: non letti`), con l'ok dell'utente.
- **Switch o Switch 2, quando il nome non basta** (15/12/2026). _It Takes Two_
  è due prodotti nel catalogo, Switch (`70070000015106`, senza `titleId`) e
  Switch 2 (`70010000121107`): l'aggancio per `titleId` non trovava la copia
  Switch dell'utente (`010092a0172e4000`), e per nome i candidati erano due,
  quindi «ambiguo». Ora fra più candidati decide la console dei `titleId` delle
  copie (`0100…` Switch, `0400…` Switch 2), se è una sola.
- Con ogni probabilità lo stesso difetto tocca la wishlist PSN per le
  esclusive PlayStation: non verificato, fuori da questa correzione.

## Corretto nei prezzi console

I `titleId` di Switch 2 cominciano con `0400` (`04003f40232de000`), e
l'aggancio per `titleId` di `nintendo_eshop` accettava solo `0100`: corretto
sul branch dei prezzi il 14/12/2026.
