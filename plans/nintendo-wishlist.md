# La wishlist Nintendo

**Stato: in corso dal 14/12/2026**, davanti al mobile su decisione
dell'utente. È un pezzo della [15e](15e-wishlist-negozi.md), che aveva lasciato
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

## Il piano (approvato il 14/12/2026)

1. **I cookie si leggono subito, nella richiesta dell'utente.** Dal cURL
   incollato il server prende **solo l'header `cookie`**, fa la POST a
   `store.nintendo.com/api/wishlist/v2/getWishlist` e accoda il job con le sole
   voci (nsuid e data di aggiunta). I cookie non si salvano, né nel DB né in
   Redis, e una sessione scaduta si dice subito nel dialog. Scartato: salvarli
   cifrati come EA, in una colonna nuova, perché le `credentials` dell'account
   tengono il session token della 9d.
2. **API.** `nintendo` entra in `wishlistStoreValues`; `accounts.syncWishlist`
   prende un `pasted` facoltativo, obbligatorio per Nintendo. Solo le voci
   `category: 0`; `has_next_page: true` ferma l'import con un errore; un
   401/403 o un redirect dicono «sessione del negozio scaduta», senza mandare
   l'account 9d in `needs_reauth`. **Niente aggiornamento automatico** della
   wishlist Nintendo, né dalla spazzata né da «aggiorna tutti».
3. **Riconoscimento.** nsuid → catalogo europeo (una ricerca per tutte le
   voci) → `titleId` in `external_ids` (fonte `nintendo`, minuscolo, come la
   9d) → nome. La data di aggiunta da `created_at`, il link
   `ec.nintendo.com/…/titles/<nsuid>`. Un nsuid fuori catalogo va in
   `wishlist_unresolved`.
4. **Interfaccia.** Sul web il cuore della scheda Nintendo apre un dialog con
   le istruzioni e il campo del cURL: **prima il wireframe** da approvare. Sul
   mobile il bottone dice di aggiornare dal web.
5. **Test** contro Postgres, come la 15e; il client stubbato al confine.
6. **Verifica**: l'utente importa la sua wishlist dall'interfaccia vera (una
   richiesta, annunciata), che misura anche se Akamai lascia passare la
   richiesta coi soli cookie; screenshot chiaro e scuro, desktop e telefono.
   Poi `docs/negozi.md`.

## Corretto nei prezzi console

I `titleId` di Switch 2 cominciano con `0400` (`04003f40232de000`), e
l'aggancio per `titleId` di `nintendo_eshop` accettava solo `0100`: corretto
sul branch dei prezzi il 14/12/2026.
