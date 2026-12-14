# Il prezzo delle console, dai negozi

**Stato: fatto il 14/12/2026**, quando l'utente ha detto che il lotto è
pronto; in roadmap «fatto» dallo stesso giorno. Piano approvato il 14/12/2026.
Dentro: i prezzi Xbox, PSN e Nintendo (aggancio dell'nsuid, vedi «Nintendo,
fatto») nel servizio e nel contratto, e l'interfaccia col wireframe approvato
lo stesso giorno. **Non guardate nell'app vera le card della wishlist**:
l'utente ha scelto di chiudere senza; la pagina del gioco sì.

## La richiesta

IsThereAnyDeal ([itad-prezzo.md](itad-prezzo.md)) dà il prezzo più basso di
adesso, ma copre solo il PC. Si vuole lo stesso dato per **PlayStation, Xbox e
Nintendo**.

## Scartati

| Servizio      | Copertura        | Perché no                                                                   |
| ------------- | ---------------- | --------------------------------------------------------------------------- |
| PSprices B2B  | tutte le console | circa 100 $ al mese; il minimo storico non risulta                          |
| PlatPrices v2 | solo PlayStation | la chiave gratuita è solo per uso non commerciale; Xbox e Nintendo scoperti |

I due siti non erano raggiungibili dall'ambiente di sviluppo: i dati vengono
dalle ricerche, non dalla documentazione letta.

## Decisioni

1. **Solo il prezzo di adesso**, con lo sconto. Niente minimo storico: nessun
   negozio lo espone, e registrarlo noi vorrebbe un job e una tabella.
2. **Si vede dove si vede ITAD**: nella pagina del gioco e nelle card della
   wishlist.
3. **Niente regione, mercato IT per tutti** (deciso il 14/12/2026, al posto
   della regione dell'account): come ITAD, un paese fisso finché non arriva un
   utente fuori dall'Italia. Niente colonna `country` e niente probe sugli
   account.
4. **Nella fascia di un negozio, il prezzo di quel negozio** (deciso il
   14/12/2026, sul wireframe): nella wishlist PlayStation una chiave PC non è
   l'offerta che si cerca. Una fascia console senza il suo prezzo resta vuota,
   quelle di Steam e GOG mostrano ITAD, le liste a mano il più basso.

## Cosa c'è già

- **PlayStation**: [psn.ts](../apps/api/src/external/psn.ts) usa il GraphQL del
  PS Store, con il locale fissato a `en-US` per i titoli.
- **Xbox**: [xbox.ts](../apps/api/src/external/xbox.ts) interroga
  `displaycatalog.mp.microsoft.com`, con il mercato fissato da `XBOX_MARKET = 'IT'`.
- **Nintendo**: [nintendo.ts](../apps/api/src/external/nintendo.ts) ricava il
  paese dalla claim `country` dell'`id_token` o dal profilo, e lo salva **nelle
  credenziali cifrate**. Che ci sia non è misurato. Per i prezzi serve un
  endpoint che non usiamo ancora: `api.ec.nintendo.com/v1/price`.
- **`store_accounts` non ha una colonna per la regione.** Di PSN e Xbox oggi non
  la conosciamo.
- **`games.price` e `games.prices`** ([contract.ts](../packages/contracts/src/contract.ts))
  servono la riga di ITAD: il primo è pubblico, il secondo vale da loggati e
  copre fino a 200 giochi. ITAD usa un paese fisso.

## Proposta

Riscritta il 14/12/2026 sulle misure qui sotto (la probe è fatta:
`pnpm --filter api console-prices:probe [xbox|nintendo|psn]`).

**Quale id per quale negozio**, tutti già nostri tranne uno:

| Negozio  | Id                                                                     | Richieste        |
| -------- | ---------------------------------------------------------------------- | ---------------- |
| Xbox     | `productId` di 12 caratteri in `external_ids`                          | 100 giochi l'una |
| PSN      | concept: in `external_ids` (numerico), se no dal link IGDB `/concept/` | una per gioco    |
| Nintendo | `nsuid`, **da agganciare**: vedi il punto 1                            | 50 giochi l'una  |

1. **L'aggancio Nintendo è una fonte dell'enrichment**, `nintendo_eshop` in
   `data_source`, e l'`nsuid` sta in `game_sources.external_id`, come l'id di
   HLTB. Così ne vengono gratis lo stato (`ok`, `not_found`), le soglie della
   spazzata, l'eccezione dei giochi appena usciti, l'unicità dell'id fra i
   giochi e «Inserisci id» dell'admin per correggere un aggancio sbagliato.
   `external_ids` resta agli id che arrivano dalle librerie e da IGDB.
   - Si accoda **solo per i giochi Switch** (`platform_igdb_ids` con 130 o 508).
   - Prima il `titleId`, se il gioco ce l'ha in `external_ids`: aggancio sicuro.
   - Poi per nome, sulla ricerca di Nintendo Europa con `type:GAME`. Vale **un
     solo** risultato con titolo normalizzato uguale, su Switch o Switch 2, e
     uscito **non prima** dell'anno IGDB. Altrimenti `not_found`: nel dubbio non
     si scrive, `games` è di tutti.
   - Il link alla pagina si compone dall'`nsuid`
     (`ec.nintendo.com/IT/it/titles/{nsuid}`): non si salva.
2. **Tre client, mercato IT**, in `src/external/`, ciascuno contato da
   `countedFetch` con la sua voce in `apiCallSourceValues`:
   - Xbox: `displaycatalog`, la disponibilità con `Purchase`, in euro, senza
     `RemediationRequired`; `ListPrice`, `MSRP` e `EndDate`.
   - Nintendo: `api.ec.nintendo.com/v1/price?country=IT`, `regular_price` e
     `discount_price` con `end_datetime`.
   - PSN: `queryRetrieveTelemetryDataPDPConcept` con l'hash in una costante,
     come quelli della libreria e della wishlist, e il locale `it-IT`. La riga
     `NONE` di `webctas`; il testo («€9,99», «Gratis») si legge in centesimi.
     Niente fine dello sconto: PSN non la dà.
3. **Il prezzo sta in Redis**, come ITAD: niente tabella. La chiave è negozio e
   id, 3 ore, e si ricorda anche «nessun prezzo» per non richiederlo.
4. **Il contratto**: `games.price` e `games.prices` rendono, accanto alla riga
   di ITAD, una riga per ogni negozio console in cui il gioco ha un id:
   negozio, link, prezzo di adesso, prezzo pieno, valuta, fine dello sconto
   (nulla su PSN). `GamePriceSchema` resta quello di ITAD; la forma esatta la
   decide il codice, con i test.
5. **Il limite di PSN sulle card**: `games.prices` chiede a Sony solo i concept
   non in cache, **al più 30 per chiamata** e pochi alla volta; gli altri
   restano senza prezzo finché una chiamata successiva non li riempie. Il
   numero si rivede se Sony risponde 429.
6. **L'interfaccia**, prima in un wireframe Excalidraw da approvare:
   - pagina del gioco: una riga per negozio console, sotto quella di ITAD, con
     il link al negozio;
   - card della wishlist: lo spazio è per un prezzo solo, con l'icona del suo
     negozio: quello della fascia (decisione 4), altrimenti il più basso.

   Fatto: la card «IsThereAnyDeal» della pagina del gioco è diventata
   «Prezzi», una riga per negozio (`GamePriceCard`); la scelta della card sta
   in `apps/web/lib/card-price.ts`, coi suoi test. Lo sconto è il prezzo pieno
   barrato e la percentuale; la fine dello sconto solo dove il negozio la dà
   (Xbox).

   Poi si guardano nell'app vera, tema chiaro e scuro, desktop e telefono.

7. **I test**, sulle cose che rompendosi corrompono dati condivisi:
   l'aggancio Nintendo (le tre regole, e l'idempotenza su `game_sources`) e la
   lettura dei prezzi dei tre negozi, stubbati al confine del modulo.
8. **La documentazione**: i tre prezzi in `docs/negozi.md`, la fonte
   `nintendo_eshop` in `apps/api/CLAUDE.md`. La roadmap resta così:
   `consolePrices` è «in corso» dal 22/11/2026.

**Ordine**: Xbox e PSN per primi (gli id ci sono già), con contratto e
interfaccia; poi l'aggancio Nintendo, che porta una migration (il valore
nuovo di `data_source`).

## Misure a mano, 14/12/2026

Prima dello script: il catalogo di sviluppo letto in SQL, e una manciata di
richieste **anonime** ai cataloghi pubblici, mercato IT. Nessun account.

**Gli id che abbiamo**, sul catalogo di sviluppo:

| Negozio  | In `external_ids`                                           | Altrove                                                                               |
| -------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Xbox     | 1516 `productId` di 12 caratteri, 121 `xbox360…` + uuid     | 1276 link IGDB `xbox.com/…/games/store/…/{productId}`                                 |
| PSN      | 866 concept numerici, 337 `titleId` (inutili per il prezzo) | 1364 link IGDB `…/concept/{id}`; 334 copie con `store_page` `product/…` o `concept/…` |
| Nintendo | 35, tutti `titleId` (`0100…`), **nessun `nsuid`**           | 1119 link IGDB a `nintendo.com` USA, per slug: **nessun `nsuid`** dentro              |

**Xbox: facile.** `displaycatalog.mp.microsoft.com/v7.0/products?bigIds=…&market=IT`,
lo stesso che `xbox.ts` già usa, risponde senza account. Per ogni disponibilità
`OrderManagementData.Price` con `ListPrice` (adesso) e `MSRP` (pieno), e
`Conditions.EndDate` (fine dello sconto). Forza Horizon 5: 27,99 su 69,99 €.
Le disponibilità sono tante (licenze, Game Pass a 0, USD): vale quella con
`Purchase` fra le `Actions`, in EUR e senza `RemediationRequired`. Da misurare
quanti `bigIds` per richiesta.

**Nintendo: il dato è facile, l'identità no.** La ricerca pubblica di Nintendo
Europa (`searching.nintendo-europe.com/it/select`, Solr, anonima) dà per ogni
gioco `nsuid_txt`, `price_regular_f`, `price_lowest_f`,
`price_discount_percentage_f`, e **`application_id_s`, che è il `titleId`**. I
35 giochi con un `titleId` si agganciano in blocco; gli altri, quasi tutti,
solo per nome. Il prezzo vivo per `nsuid` (`api.ec.nintendo.com/v1/price`) non
è ancora provato: la ricerca potrebbe bastare.

**PSN: il più scomodo.**

- Il GraphQL del negozio è la strada del sito, ma accetta **solo le query
  della sua lista**: una query scritta da noi rende `400 Query not whitelisted`.
  Quelle del sito usano le persisted query automatiche (l'hash è lo sha256 del
  testo, `conceptRetrieveForCtasWithPrice` e `productRetrieveForCtasWithPrice`
  nei bundle), quindi riprodurle vuol dire ricostruire il testo esatto.
- La pagina del concept (`store.playstation.com/it-it/concept/{id}`) ha i
  prezzi nello stato di Apollo, anche il «più basso degli ultimi 30 giorni»,
  ma pesa **870 KB** e contiene ogni edizione e bundle: va bene per una pagina
  del gioco, non per 200 card della wishlist.
- La vecchia API `chihiro` (`store/api/chihiro/00_09_000/container/IT/it/999/{productId}`)
  risponde ancora, anonima, 60 KB: `default_sku.display_price` 69,99 € per
  Dying Light 2, coerente con la pagina. **Non verificato** che riporti gli
  sconti: quel giorno il prodotto non era scontato.

## La probe, 14/12/2026

`pnpm --filter api console-prices:probe`, 51 richieste anonime, nessun 429.

**Xbox: confermato facile.** `bigIds` regge 100 id per richiesta (provati 20,
50, 100: tutti 200 e tutti i prodotti). Su 100 giochi a caso: 82 a prezzo
pieno, 4 scontati con la data di fine (Neon Abyss 5,99 su 19,99 fino al
17/12), 1 gratuito, **13 senza una disponibilità in vendita** (tolti dal
negozio, o venduti solo nel Game Pass). I 1516 giochi del catalogo sono 16
richieste.

**Nintendo: l'aggancio per nome regge meglio del previsto.**

- Per `titleId`: **28 su 34**, in una richiesta sola. Nel catalogo il
  `titleId` è minuscolo (`01002ff008c24000`). La ricerca rende anche i DLC con
  lo stesso `titleId`: va filtrata su `type:GAME`.
- Per nome, su 25 giochi Switch senza id Nintendo: **20 con un titolo uguale e
  uno solo**, 2 con più titoli uguali, 3 senza (Baldur's Gate esce come
  raccolta, Naheulbeuk come «Chicken Edition», Outlast come Outlast 2). Da lì
  l'`nsuid` si salva in `external_ids`, come per gli altri negozi.
- `api.ec.nintendo.com/v1/price?country=IT&ids=…`: 50 `nsuid` in una
  richiesta, 46 `onsale`, 4 `not_found`. È il prezzo vivo (`regular_price`,
  `discount_price` con `end_datetime`); la ricerca ha anche lei il prezzo, ma è
  un indice e può essere indietro.

**PSN: `chihiro` è da scartare.**

- **Non riporta gli sconti**: il bundle «Dying Light: Human & Beast» che la
  pagina dà a 38,99 € su 129,99 per `chihiro` costa 129,99, con `rewards`
  vuoto. È il prezzo di listino, non quello di adesso.
- Comunque coprirebbe poco: chiede un **prodotto**, e un prodotto ce l'hanno
  solo **236 giochi**, quelli presi da una copia comprata. **1112 hanno solo il
  concept** (da IGDB o dall'elenco dei giocati). Dei 20 prodotti provati, 4
  rendono `204` (tolti dal negozio, europei e americani).
- Restano due strade, tutte e due più care: la pagina del concept (870 KB, ma
  ha anche il minimo dei 30 giorni), oppure rifare le query persistenti del
  sito con il loro testo esatto, che si rompono quando il sito cambia, come
  quelle della libreria e della wishlist.

**PSN: la query persistente del sito funziona anonima** (14/12/2026, hash
copiato dal browser dall'utente). `queryRetrieveTelemetryDataPDPProduct`
(`71375f8f…4452d`), GET su `web.np.playstation.com/api/graphql/v1/op` con gli
header di `GRAPHQL_HEADERS` e il locale `it-IT`, **senza token**: 200, 836
byte. `webctas[0].price` ha `basePrice` e `discountedPrice` come testo
(«€129,99», «€38,99»: lo sconto del bundle di Dying Light che `chihiro` non
vedeva), `serviceBranding` per il Plus; `skus[].price` il listino in
centesimi. **Manca la fine dello sconto.** Vuole un prodotto: per i 1112
giochi con il solo concept serve la sorella `queryRetrieveTelemetryDataPDPConcept`
(nel bundle, stesso frammento, `conceptRetrieve` → `defaultProduct`), il cui
hash va copiato allo stesso modo da una pagina `/concept/…`. Calcolarlo dal
testo del bundle (`print` di graphql-js, con e senza `__typename`) non
riproduce nemmeno l'hash noto: non si ricostruisce, si copia.

**PSN: per concept, ed è la strada.** L'hash di
`queryRetrieveTelemetryDataPDPConcept` (`906eef4a…92485`), copiato dal
browser lo stesso giorno, funziona anonimo. Con
`console-prices:probe psn`, su 20 dei 1336 concept noti (da `external_ids` e
dai link IGDB), **1,1 KB l'uno**:

- 17 con un prezzo d'acquisto: 9 pieni, 3 pieni e anche nel Plus, **5
  scontati** (Cook, Serve, Delicious! 2!!: 3,99 su 15,99 €);
- 2 senza prodotto (American Truck Simulator, che su PlayStation non c'è: il
  link IGDB è sbagliato), 1 concept sconosciuto.

`webctas` ha **più righe**: quella con `serviceBranding: ["NONE"]` è
l'acquisto, quella `PS_PLUS` dice «Inclusi» se il gioco è nel catalogo.
**Non serve salvare
il prodotto**: il concept ce l'abbiamo già, e la richiesta è una per gioco,
senza blocchi.

## Il secondo giro, 14/12/2026

`console-prices:probe nintendo psn`, 86 richieste anonime.

**PSN, su 40 concept** (1,2 KB l'uno): 26 pieni, 8 scontati, 4 pieni e anche
nel Plus, 1 senza prodotto (NBA 2K21, tolto dal negozio), 1 concept
sconosciuto. In un giro dell'utente su altri 20 è uscito anche un «senza
prezzo» con un prodotto: qui non si è ripetuto, resta da vedere che cos'è.

- **La valuta segue il locale, non il prodotto.** Il prodotto predefinito non
  è sempre europeo (36 `EP`, 1 `UP`, 1 `JP`), ma lo stesso concept con un
  prodotto `UP` rende «€19,99» con `it-IT` e «$19.99» con `en-US`. Col locale
  fisso a `it-IT` i prezzi sono tutti in euro.
- **I testi**: oltre a «€N,NN» solo «Gratis» e «Inclusi». Nessun prezzo sopra
  i mille euro nel campione; il parser lo regge lo stesso (il punto delle
  migliaia).
- **Nessuna query in blocco.** Le 15 query dei bundle della pagina del gioco
  chiedono un id solo. Le card della wishlist fanno quindi una richiesta per
  ogni gioco con un concept che non è già in cache (la cache è per concept,
  non per utente); il limite di Sony non lo conosciamo.

**Nintendo, per nome su 40 giochi Switch:**

- **L'anno non è uguale, ed è giusto**: `first_release_date` di IGDB è la
  prima uscita su qualunque piattaforma, il porting su Switch arriva dopo. 19
  stesso anno, 17 da uno a undici anni dopo (Max: The Curse of Brotherhood
  2013 → 2017, Bloons TD 6 2018 → 2026), **nessuno prima**. Il controllo che
  serve è quindi «non prima dell'anno IGDB», non «lo stesso anno».
- **La piattaforma disambigua**: l'unico caso con due titoli uguali,
  Darksiders Warmastered Edition, è uno su Wii U e uno su Switch
  (`system_names_txt`). Si tiene solo Switch.
- 3 senza un titolo uguale, e va bene che restino senza: Car Mechanic
  Simulator 2018 → _Car Mechanic Simulator_, Monster Train → _Monster Train 2_,
  XCOM 2 → _XCOM 2 Collection_.
- **Il link non va salvato**: `ec.nintendo.com/IT/it/titles/{nsuid}` porta
  alla pagina italiana del gioco (provato su Strange Horticulture). Basta
  l'`nsuid`.

## Nintendo, fatto il 14/12/2026

Come nel punto 1, con tre scelte prese scrivendo il codice:

- **Il ripasso non chiede niente.** Un nsuid non cambia: un gioco agganciato
  torna `ok` senza richieste, e la soglia (365 giorni) conta per i `failed`.
  Un nsuid tolto dal negozio lo dice il prezzo (`not_found`): la riga manca.
- **Un anno che manca non esclude.** La regola «non prima dell'anno IGDB» vale
  quando i due anni ci sono; titolo uguale, Switch e unicità restano.
- **Solo `onsale`** fa una riga: un preordine o un gioco non in vendita no.
- **I `titleId` di Switch 2 cominciano con `0400`**, non `0100` (corretto lo
  stesso giorno, visto nella wishlist Nintendo): l'aggancio li accetta tutti e
  due. Provato su Nintendo Switch Sports Resort, l'unico del catalogo di
  sviluppo.

Si accoda dopo IGDB (come HLTB e Metacritic) e dalla spazzata; un `titleId`
nuovo da un import Nintendo riapre il `not_found`. L'admin ha la fonte in
«Dati mancanti» (senza la colonna dei vuoti) e «Inserisci id», con la ricerca
di Nintendo Europa; «Segnala un errore» no, chi segnala non vede l'nsuid.
Contata come `nintendo_eshop`.

**La prova vera**, col worker di sviluppo su quattro giochi Switch del
backlog: Bayonetta 2 per `titleId`, 10 Second Ninja X, 112 Operator e 20XX per
nome, tutti agganciati al gioco giusto (controllato l'nsuid sulla ricerca).
La card «Prezzi» mostra la riga Nintendo sotto PSN e Xbox: 112 Operator a
0,99 € su 19,99 fino all'08/01, Bayonetta 2 a 49,99 € da sola.

## Aperto

- Il Plus e il Game Pass: fuori per ora. «Inclusi» di PSN e le disponibilità a
  0 di Xbox non si mostrano; il catalogo degli abbonamenti è dello step 14.
- Il «senza prezzo» PSN visto una volta: preordine, gioco gratuito con un'altra
  forma, o altro.
