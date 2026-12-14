# Il prezzo delle console, dai negozi

**Stato: piano**, da approvare. Deciso il 14/12/2026.

## La richiesta

IsThereAnyDeal ([itad-prezzo.md](itad-prezzo.md)) dà il prezzo più basso di
adesso, ma copre solo il PC. Si vuole lo stesso dato per **PlayStation, Xbox e
Nintendo**.

## Scartati

| Servizio      | Copertura        | Perché no                                                                    |
| ------------- | ---------------- | ---------------------------------------------------------------------------- |
| PSprices B2B  | tutte le console | circa 100 $ al mese; il minimo storico non risulta                           |
| PlatPrices v2 | solo PlayStation | la chiave gratuita è solo per uso non commerciale; Xbox e Nintendo scoperti  |

I due siti non erano raggiungibili dall'ambiente di sviluppo: i dati vengono
dalle ricerche, non dalla documentazione letta.

## Decisioni

1. **Solo il prezzo di adesso**, con lo sconto. Niente minimo storico: nessun
   negozio lo espone, e registrarlo noi vorrebbe un job e una tabella.
2. **Si vede dove si vede ITAD**: nella pagina del gioco e nelle card della
   wishlist.
3. **La regione è quella dell'account dell'utente** su quel negozio.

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

1. **Una probe per negozio**, sul catalogo di sviluppo, come `itad:probe`. Misura:
   - quanti giochi hanno già in `external_ids` l'id che serve al prezzo (concept
     o prodotto PS, `productId` Xbox, `nsuid` Nintendo);
   - quali campi di prezzo arrivano davvero: pieno, scontato, prezzo Plus/Game
     Pass, fine dello sconto, gratuito;
   - come si legge la regione di un account PSN e Xbox, e se la claim Nintendo
     c'è;
   - le richieste in blocco e i limiti.

   Il resto del piano si aggiusta su quello che la probe trova.
2. **La regione**: una colonna `country` su `store_accounts`, riempita quando si
   collega l'account e a ogni sincronizzazione. Da anonimi, o senza un account
   su quel negozio, si usa l'Italia, come ITAD.
3. **Il prezzo sta in Redis**, come ITAD: niente tabella. La chiave è negozio,
   id e paese, e la durata 3 ore.
4. **Il contratto**: `games.price` e `games.prices` restituiscono anche una riga
   per ogni negozio console in cui il gioco ha un id. Come cambia
   `GamePriceSchema` si decide dopo la probe.
5. **L'interfaccia**: le righe accanto a quella di ITAD, con il link alla pagina
   del negozio. Si guardano nell'app vera, con tema chiaro e scuro, su desktop e
   su telefono.
6. **La roadmap**: la voce entra «in corso» quando comincia il codice.

## Aperto

- Due account dello stesso negozio con regioni diverse: quale regione vale.
- I prezzi Plus e Game Pass: se mostrarli, e come.
- Le valute diverse dall'euro nelle card: formattazione e ordinamento.
