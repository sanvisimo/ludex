# La wishlist Nintendo

**Stato: misura.** Non è un lotto approvato e non è nell'ordine di sviluppo:
davanti ci sono Wrapped e mobile. Sarebbe un pezzo della
[15e](15e-wishlist-negozi.md), che aveva lasciato fuori Nintendo perché
«nessuna API pubblica» ([docs/negozi.md](../docs/negozi.md)). La probe è
`pnpm --filter api nintendo:wishlist-probe <file>`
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
- **`category: 4`** ha un id d'altra forma (`ee3q9j7d5s1mkyvl`): probabilmente
  un prodotto fisico del negozio. Non verificato.
- **La sessione è del negozio, non dell'account Nintendo.** Nessuno dei 23
  cookie è un JWT; i nomi (`usid`, `customerId`, `euid`, `sfrft`) sono quelli di
  Salesforce Commerce, su cui il negozio è costruito. La risposta rimanda
  `accessToken`, `refreshToken`, `idpToken` ed `encUserId`: il server ha
  rinnovato la sessione da `sfrft`. Se il rinnovo vale una volta sola, la
  sessione del browser da cui viene il cURL può decadere.
- **Akamai** (`_abck`, `bm_sz`) e una coda Queue-it proteggono il sito. Una
  richiesta dal server è passata; ripetute nel tempo non è detto.

## Cosa c'è già

Il riconoscimento delle voci è quasi tutto nel lotto dei
[prezzi console](prezzi-console.md): dall'nsuid il catalogo europeo dà titolo
e `titleId`, e la fonte `nintendo_eshop` tiene l'nsuid dei giochi già agganciati.
La strada sarebbe quella del PSN nella 15e: nsuid in `game_sources`, poi
`titleId` in `external_ids`, poi il nome; ciò che non si riconosce in
`wishlist_unresolved`.

## Il punto aperto: la sessione

Tre strade, da scegliere misurando:

1. **Come EA**: l'utente incolla il cURL a ogni import, e l'import è uno solo
   («Importa di nuovo»). Funziona oggi; è scomodo, e i cookie sono l'intera
   sessione del negozio, pagamenti compresi.
2. **La sessione salvata e rinnovata da noi**: i cookie cifrati in
   `store_accounts`, e a ogni import quelli che il server rimanda. Da misurare
   quanto regge (giorni? il rinnovo è a uso singolo?) e se Akamai lo lascia
   passare.
3. **Il login Nintendo che abbiamo già** (9d) scambiato per una sessione del
   negozio: il cookie `idpToken` fa pensare che il negozio tenga il token
   dell'account. Da misurare come entra il negozio, e se accetta il nostro.

## Altro da misurare

- **Le pagine**: `has_next_page` c'è, ma la richiesta non ha corpo né
  parametri, quindi non si sa come si chiede la seconda. La probe stampa la
  forma e non i valori di `total` e `has_next_page`.
- **`category: 4`** e le altre categorie, se ce ne sono.

## Da correggere nei prezzi console

I `titleId` di Switch 2 cominciano con `0400` (`04003f40232de000`), e l'aggancio
per `titleId` di `nintendo_eshop` accetta solo `0100`. Nel catalogo di sviluppo
è uno su 35: passa per nome, ma va corretto sul branch dei prezzi.
