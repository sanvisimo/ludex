# Wishlist Xbox

Estende la [15e](15e-wishlist-negozi.md) a Xbox. Fino al 14/12/2026 in
[docs/negozi.md](../docs/negozi.md#le-wishlist-dei-negozi-15e) la wishlist Xbox
era «non verificata». Questo lotto per ora è **solo la misura**:
l'implementazione è un piano a parte, che si decide sui numeri del probe.

## Cosa si sa (14/12/2026)

- La pagina `xbox.com/<locale>/wishlist` è resa dal server: il browser non
  chiama nessuna API per leggere la lista. Lo stato iniziale
  (`window.__PRELOADED_STATE__`, `core2.wishlist`) ha la lista intera.
- Il servizio è `emerald.xboxservices.com/xboxcomfd/wishlist`, lo stesso host
  di `productActions` che l'import Xbox usa già. Visto dal browser cambiando
  un'impostazione della lista:
  `PUT …/wishlist/<id>/settings?locale=it-IT`, con
  `authorization: XBL3.0 x=…`, `x-ms-api-version: 1.0` e `MS-CV`.
- **La lista pubblica si legge senza login**: `GET …/wishlist/<id>?locale=it-IT`
  con `x-ms-api-version: 1.0` e un `MS-CV` qualsiasi (senza, 400 «Header MS-CV
  is missing») risponde 200 con:
  - `wishlists[0].products`: `productId` (lo stesso id di 12 caratteri di
    `external_ids`), `skuId`, `giftSkuId`, **`addedDate`**, `actions`;
  - `productSummaries` (titolo, piattaforme, categorie, immagini),
    `skuSummaries`, `availabilitySummaries` (prezzi).
- L'id della lista (65 caratteri esadecimali) sta nel link di condivisione.
  La visibilità è un'impostazione della lista (`Private` / `Public`).

## Le due strade

- **A, link pubblico:** l'utente incolla il link di condivisione, si legge
  senza token. Funziona già, ma vuole la lista pubblica e un passaggio a mano.
- **B, token dell'account collegato:** legge anche la lista privata, e va col
  cuore sulla scheda dell'account come le altre wishlist della 15e. Da misurare.

B è la preferita; A resta di riserva se B non regge.

## Il probe (`xbox:wishlist-probe`)

`apps/api/src/scripts/xbox-wishlist-probe.ts`. Prende l'account Xbox
collegato nel DB di sviluppo (`xboxCredentials`, che rinnova e salva il
refresh token come l'import) e apre la sessione. Prima di lanciarlo la
wishlist va rimessa **privata** su xbox.com, o un 200 non dimostra niente.
Lo lancia l'utente, una volta per versione.

**Primo giro (14/12/2026):** `GET …/wishlist?locale=it-IT`, senza id,
risponde **404 con corpo vuoto** sia con l'XSTS del negozio sia con quello di
Xbox Live. Un indirizzo che elenca le liste dell'utente non c'è: la lista si
legge solo per id. La lettura per id non è partita, perché il probe la
legava alla riuscita delle prime due.

**Secondo giro**, con l'id del link come argomento obbligatorio:

0. in locale, senza richieste: l'id (64 caratteri esadecimali più uno `0`) è
   lo SHA-256 dello xuid, che Ludex ha già dalla sessione? Si provano il
   decimale, l'esadecimale e gli 8 byte; si stampa solo quale coincide. Se
   coincide, Ludex ricava l'id da sé e l'utente non incolla niente;
1. `GET …/wishlist/<id>` con l'XSTS del negozio (`mp.microsoft.com`), quello
   che emerald accetta per `productActions`;
2. la stessa con l'XSTS di Xbox Live, solo se la 1 non dà 200.

## Dopo la misura

- l'esito in [docs/negozi.md](../docs/negozi.md), al posto di «non è
  verificato»;
- se B regge: il piano dell'implementazione, riusando la 15e
  (`store_wishlist`, `wishlist_unresolved`, il job `{ type: 'wishlist' }`, il
  cuore sulla scheda). La risoluzione è per `productId`, poi per nome da
  `productSummaries`; `addedDate` va in `wishlist_items.added_at`.

## Esito (14/12/2026)

**La strada B regge.** Secondo giro, due volte, con la stessa lista:

| Richiesta                                       | Lista    | Esito                                    |
| ----------------------------------------------- | -------- | ---------------------------------------- |
| `GET …/wishlist/<id>` con l'XSTS del negozio    | privata  | **200**, 14 giochi su 14 con `addedDate` |
| la stessa senza token (curl anonima)            | privata  | **401**, corpo vuoto                     |
| la stessa senza token                           | pubblica | 200                                      |
| `GET …/wishlist` senza id, tutti e due gli XSTS | —        | 404, corpo vuoto                         |

- Basta l'XSTS del negozio (`mp.microsoft.com`), quello che l'import apre già
  (`session.store`). Quello di Xbox Live non è servito.
- La risposta col token ha le stesse chiavi di quella pubblica (`wishlists`,
  `productSummaries`, `skuSummaries`, `availabilitySummaries`,
  `entitlements`), e la voce gli stessi campi: `productId`, `skuId`,
  `giftSkuId`, `addedDate`, `actions`. `settings.visibility` dice
  `Private` o `Public`.
- `isDefault` arriva `false`, mentre nello stato della pagina di xbox.com la
  stessa lista è `true`. Da guardare nell'implementazione, se conta.
- **L'id non si ricava**: non è lo SHA-256 dello xuid (decimale, esadecimale
  minuscolo e maiuscolo, 8 byte big- e little-endian); il suffisso è `0`. Non
  c'è un indirizzo che elenchi le liste. **Resta lo stesso cambiando la
  visibilità.**

Quindi l'id si incolla **una volta**: si rende pubblica la lista, si copia il
link «Condividi» (xbox.com mostra il pulsante solo per le liste pubbliche), lo
si incolla in Ludex, e la lista può tornare privata. Da lì Ludex la legge col
token, anche nell'aggiornamento automatico.

Restano per il piano dell'implementazione, che viene dopo il Wrapped salvo
decisione diversa: dove salvare l'id (credenziali dell'account Xbox o una
colonna), come si incolla il link, e il peso di `isDefault`.

## Implementazione (15/12/2026)

Anticipata davanti al Wrapped per scelta dell'utente. Wireframe approvato il
15/12 (Excalidraw: scheda con cuore, menu ⋯ e riga dell'errore; dialogo in tre
passi).

- `store_accounts.external_wishlist_id` e `wishlist_error = 'bad_link'`
  (migration `0078_xbox-wishlist`).
- `fetchXboxWishlist` in `external/xbox.ts`; `readXboxWishlist` in
  `services/store-wishlist.ts`: `productId`, IGDB per id (sorgente 11), nome
  in inglese, i `Durable` non si cercano per nome.
- `accounts.syncWishlist` con `xbox: { link }`: salva l'id e azzera l'errore;
  `missing_link` e `invalid_link` nella `reason`. `hasWishlistLink`
  sull'account.
- Web: `xbox-wishlist-dialog.tsx`, il cuore senza link lo apre, «Cambia il
  link della wishlist» nel menu ⋯ e sotto l'errore `bad_link`.
- Test: `store-wishlist.test.ts`, `store-accounts.test.ts`,
  `import-jobs.test.ts`.

Provata dall'utente il 15/12/2026 nell'app vera, col suo account, in tema
chiaro e scuro: funziona. Dagli screenshot, una correzione: la riga
dell'errore sotto il campo, vuota, lasciava un buco fra il passo 2 e il 3;
adesso vuota è alta zero. Lotto chiuso il 15/12/2026.
