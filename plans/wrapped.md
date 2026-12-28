# Wrapped e tempi di gioco

**Approvato l'11/12/2026.** Branch `feat/wrapped`, da `origin/main`. Entra
nell'ordine subito, davanti al mobile, per decisione dell'utente.

Due cose in un lotto, perché la seconda vive della prima:

- il **tracciamento dei tempi di gioco** (voce `playtime` della roadmap, «quanto
  hai giocato a ogni gioco, registrato in PileCue»): uno storico che si segna e
  si corregge;
- il **Wrapped**, il riepilogo dell'anno per utente, che legge quello storico.

Il Wrapped guarda indietro, come le statistiche da tracker che
[ordine-sviluppo](../docs/ordine-sviluppo.md) teneva fuori. Entra lo stesso:
lo storico dei tempi serve anche al 13, per sapere a cosa si sta giocando
davvero.

## Contesto

Misurato sul codice l'11/12/2026:

- `ownerships.playtimeMinutes` è il **totale di sempre** e l'import lo
  **sovrascrive** (`excluded.playtime_minutes`,
  [library-import.ts:607](../apps/api/src/services/library-import.ts)): il
  valore di prima si perde. L'aggiornamento automatico gira ogni 3 giorni su
  PSN e ogni 7 su Steam e GOG, quindi una foto per import basta per avere le
  ore di un anno.
- `backlog` ha solo lo **stato attuale**: quando un gioco è passato a
  `completed` non si sa.
- `backlog.addedAt` è il primo acquisto noto, ma dove il negozio non dà la
  data è il giorno dell'import ([data-aggiunta](data-aggiunta.md)): chi si è
  iscritto nel 2026 avrebbe «aggiunto» tutta la libreria quest'anno.
- Generi e temi IGDB stanno in `game_attributes` (`attribute_kind`).

## Scelte

**Una riga per giorno e minuti**, non sessioni con inizio e fine: è ciò che i
negozi danno (un totale che cresce) e ciò che si ricorda a mano.

**`play_entries`**: riga di `backlog` (cioè utente e gioco, e segue le copie), copia (facoltativa), giorno (facoltativo),
minuti, origine `store` o `manual`.

- **Dai negozi**: a ogni import, se le ore di una copia sono salite, una riga
  con la differenza, datata al giorno dell'import. La prima volta che una
  copia ha un totale si scrive il totale **senza giorno** («prima di
  PileCue»), che conta nelle ore del gioco e non in quelle di nessun anno.
- **A mano**: dalla pagina del gioco, «ho giocato X il giorno Y». Ogni riga si
  corregge e si cancella, anche quelle dei negozi.
- L'import calcola la differenza sul valore che aveva la copia, non sulla
  somma delle righe: una correzione a mano non viene annullata dall'import
  dopo.
- Le ore di un gioco sono la somma delle sue righe. Chi gioca su disco, o su
  un negozio che non tiene il conto, può ricostruire a mano anche il 2026.

**`backlog_status_changes`**: riga di `backlog`, stato di prima, stato nuovo,
quando. La scrive un trigger in Postgres (deciso dall'utente l'11/12/2026): lo
stato lo scrivono sette punti, non due. Serve a «finiti
quest'anno» e al bilancio della pila.

Le due tabelle sono dell'utente come `backlog`, quindi:

- entrano nell'**esportazione** e nella **cancellazione** dell'account (16);
- la **fusione** di due giochi (11b) sposta anche le loro righe sul gioco che
  resta.

**Il Wrapped**: una pagina web, `/wrapped/2026`, con le query in SQL. Nel mese
di dicembre la home ha un link alla pagina. Il mobile viene dopo, con le sue
schermate.

| Scheda                | Da dove                                                                                        |
| --------------------- | ---------------------------------------------------------------------------------------------- |
| Aggiunti quest'anno   | `addedAt` nell'anno, solo dove c'è una data d'acquisto vera (`ownerships.acquiredAt` o a mano) |
| Più giocati           | righe di `play_entries` con il giorno nell'anno                                                |
| Piattaforma più usata | le stesse righe, per piattaforma della copia                                                   |
| Bilancio della pila   | aggiunti contro passati a `played` / `completed` / `dropped` in `backlog_status_changes`       |
| Generi dell'anno      | `game_attributes` dei giochi giocati nell'anno                                                 |

**Il 2026 ha poco storico**: le foto partono adesso. Per il 2026 «più giocati»
e «piattaforma» ripiegano su «i giochi che hai toccato quest'anno»
(`lastPlayedAt` nel 2026, ordinati per ore totali), e la pagina lo dice con
queste parole. Dal 2027 i numeri sono quelli dello storico.

Scartato: il gioco col voto più alto dell'anno (deciso dall'utente
l'11/12/2026).

**Il Wrapped si condivide** (chiesto dall'utente l'11/12/2026), come le
playlist (15d): un bottone «Condividi» crea un link pubblico,
`/shared/wrapped/$token`, che mostra le stesse schede a chiunque, anche senza
account, con `noindex`. Il titolo è «Il 2026 di _nome_ in PileCue», col nome dell'account (`user.name`, quello delle impostazioni): è la prima pagina pubblica che lo mostra, e il dialogo lo dice prima di creare il link. Niente email, e niente oltre le schede.
«Smetti di condividere» toglie il link. Un token per utente e anno, in una
tabella `wrapped_shares` (utente, anno, token unique): i dati si leggono
all'apertura, quindi fino al 31/12 il link si aggiorna da solo.

## Passi

1. **Storico dei tempi**: schema e migration di `play_entries`, scrittura
   all'import, righe senza giorno per i totali che ci sono già. Test contro
   Postgres: la differenza all'import, la prima foto, un import ripetuto che
   non scrive niente, una correzione a mano che l'import non tocca.
   **Fatto l'11/12/2026**: migration 0071 e 0072, `recordPlaytimeChanges`
   chiamata da `ensureOwnerships`. Sul database di sviluppo la 0072 ha scritto
   177 righe senza giorno, una per copia con ore (2418 ore). Le ore nuove
   vanno nel giorno dell'ultima partita solo se il negozio l'ha spostata in
   avanti: un'ultima partita ferma le metterebbe prima dell'import di prima.
2. **Storico degli stati**: schema, migration e scrittura di
   `backlog_status_changes`. Test sulle due strade di scrittura.
   **Fatto l'11/12/2026**: migration 0073 (tabella) e 0074 (trigger
   `AFTER INSERT` e `AFTER UPDATE OF status`). Le righe che c'erano non hanno
   storico: il bilancio della pila conta dall'11/12/2026.
3. **Esportazione, cancellazione e fusione** con le due tabelle nuove, coi
   loro test.
   **Fatto l'11/12/2026.** L'esportazione ha `playHistory` e `statusHistory`
   per gioco. La cancellazione non ha chiesto codice: le due tabelle cadono in
   cascata col backlog, e il test lo controlla. Fusione (11b) e «Non è questo
   gioco» spostano lo storico con le copie (`absorbCopyEntries`); quando due
   copie diventano una, delle righe dei negozi resta lo storico della copia
   il cui totale sopravvive, altrimenti le stesse ore conterebbero due volte.
   Le righe a mano restano tutte. Le copie spostate da un admin passano da
   `ensureOwnerships` con `recordPlaytime: false`, per non ripartire da un
   totale nuovo.
4. ~~**Rilascio di 1–3**, da solo~~: **spostato alla fine** l'11/12/2026,
   deciso dall'utente. Una PR sola per tutto il lotto; lo storico in
   produzione parte da quel rilascio.
5. **Le righe a mano** sulla pagina del gioco: wireframe in Excalidraw,
   approvazione, poi API e schermata.
   Prima proposta (una sezione con l'elenco delle righe e un dialogo «Segna
   una partita») **scartata l'11/12/2026**: lo storico non si sfoglia. Decisa
   invece, sul modello di Playnite:
   - **tre campi nel dialogo «Modifica»** del gioco, dopo «Data di aggiunta»:
     «Giocato l'ultima volta» (data, anche vuota), «Tempo di gioco» (ore e
     minuti, «Non giocato» a zero), «Numero di partite». Per gioco, non per
     copia.
   - **Cosa mostrano**: il tempo è la somma dello storico (negozi più
     correzioni), l'ultima volta la più recente fra negozi e quella scritta a
     mano, le partite la somma di quelle segnate (i negozi non le danno).
   - **Al salvataggio** la differenza di tempo e partite diventa una riga
     `manual` dello storico, nel giorno di «Giocato l'ultima volta» (oggi se è
     vuoto): il Wrapped la conta nell'anno giusto. Abbassare il tempo scrive
     una riga negativa.
   - **Schema**: `play_entries.sessions` (la differenza delle partite), il
     vincolo diventa «minuti o partite diversi da zero»;
     `backlog.last_played_at`, scritta solo dall'utente.
   - La fascia della pagina del gioco e le card del backlog restano come sono.
     **Fatto l'11/12/2026**, approvato dall'utente dopo averlo visto: migration
     0075, `correctPlayTotals`, i totali in `entryQuery`. I tre campi stanno su
     una riga da `md`, e il modulo ha 12 px dalla barra di scorrimento.
6. **Il Wrapped**: wireframe, approvazione, poi API e pagina. Da chiudere entro
   fine dicembre. **Una sequenza di schermate**, come i riepiloghi di Spotify,
   Instagram e PlayStation (cambiato l'11/12/2026: la prima proposta, una
   pagina sola con tutto subito, resta come ultima schermata). Wireframe in
   [wrapped-sequenza.excalidraw](wrapped-sequenza.excalidraw), e il riepilogo
   finale in [wrapped-pagina.excalidraw](wrapped-pagina.excalidraw).
   - Le schermate: apertura (giochi giocati e aggiunti), le ore, i più
     giocati, la piattaforma, gli aggiunti, la pila, i generi, il riepilogo
     con «Condividi» e «Rivedi». Una schermata senza dati non compare.
   - Si va avanti con la rotella del mouse (o il trackpad), il clic o tap a
     destra (indietro a sinistra), le frecce della tastiera e lo swipe. Un
     gesto della rotella vale una schermata, non uno scorrimento: si sommano
     gli spostamenti fino a una soglia, poi si blocca per il tempo del
     passaggio. Sul riepilogo la rotella torna a scorrere la pagina. Una barra
     a segmenti in alto dice dove si è; niente avanzamento automatico; «Salta
     al riepilogo» sempre visibile.
   - Desktop a tutta finestra, telefono a schermo intero col contenuto in
     colonna.
   - **L'aspetto è quello di PileCue** (`brandColors` in
     `packages/ui/src/brand-artwork.ts`), scuro in entrambi i temi come un
     riepilogo vero: fondo navy, numeri grandi in aqua, titoli bianchi, il
     violetto per le barre e i fondi alternati delle schermate. Il motivo è
     la pila di custodie isometriche del marchio: nell'apertura si alza coi
     giochi dell'anno, nella pila cresce o cala col bilancio. Le immagini
     sono dei giochi: copertine, e l'artwork IGDB (`artworkImageIds`, o uno
     screenshot) a tutta schermata e scurito dietro il gioco più giocato. I
     numeri contano fino al valore e le copertine entrano in sequenza, tranne
     con `prefers-reduced-motion`.
   - La prima schermata si fa per prima e si mostra con gli screenshot: si
     corregge la direzione lì, poi le altre.
   - Il link condiviso apre la stessa sequenza, con «Il 2026 di _nome_» in
     apertura e senza «Condividi».

   **Fatto l'11/12/2026**, approvato dall'utente dopo averlo visto. Il calcolo
   sta in `services/wrapped.ts`, con i test, e il link in `wrapped_shares`
   (migration 0076). La sequenza è in `apps/web/components/wrapped/`, con le
   rotte `/wrapped/$year` e `/shared/wrapped/$token` e il bottone nella home
   a dicembre. Cambiato in corsa, vedendolo:
   - la pila sono custodie in 3D CSS con le copertine, perché la pila del
     logo, ridisegnata in grande, aveva il coperchio che sporgeva dai fianchi;
   - ogni schermata ha un'immagine: copertine, artwork, il marchio della
     piattaforma, l'icona del genere (per id IGDB); le barre hanno le icone;
   - il titolo finisce con l'ultima lettera acqua, non col trattino;
   - i segmenti in alto portano alla loro schermata;
   - niente note di spiegazione sotto le schermate;
   - sul link condiviso i testi sono in terza persona (`who` nei messaggi).

7. **Il banner diventa uno spazio banner** (chiesto dall'utente il 24/12/2026):
   `SiteBanner` nella home e in `/backlog`, con l'elenco dei banner e le loro
   date in `apps/web/lib/banners.ts`. Quello del Wrapped 2026 si vede dal
   1° dicembre a tutto il 6 gennaio 2027, e prima sarebbe sparito a Capodanno.
   Si chiude con una X, ricordata nel browser. Il Wrapped 2027 vuole una voce
   sua nell'elenco: non torna più da solo a dicembre.

## Verifiche

- `pnpm --filter api test` per 1–3.
- Sul database di sviluppo, dopo un import di Steam: una riga senza giorno per
  copia con ore; un secondo import senza partite in mezzo non aggiunge righe.
- Pagine del 5 e del 6 aperte nell'app: tema chiaro e scuro, desktop e
  telefono, con gli screenshot.
