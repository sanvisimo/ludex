# Ordine di sviluppo

Parte della documentazione in `docs/`, spostata dal CLAUDE.md della radice. Gli altri file: [modello-dati](modello-dati.md), [import-librerie](import-librerie.md), [negozi](negozi.md), [ordine-sviluppo](ordine-sviluppo.md), [scelte-scartate](scelte-scartate.md).

## Ordine di lavoro dei passi che restano

I numeri degli step sono nomi, non una sequenza: compaiono nei piani, nei
commenti e nei messaggi dei commit, e non si rinumerano. Quello che resta si fa
in quest'ordine (deciso il 09/10/2026, aggiornato il 16/10, il 18/10, il 19/10,
il 21/10, il 22/10, il 16/11, l'11/12 e il 14/12), e l'ordine è anche quello della
[roadmap](../apps/web/lib/roadmap.ts) pubblica:

1. **Rilascio — fatto l'08/11/2026**: un server stabile al posto del mini PC
   e l'app aperta a tutti, senza Cloudflare Access; con la verifica dell'email,
   il recupero della password e login e registrazione da stabilizzare. Non ha
   un numero: non è una feature ma il passaggio da ambiente di prova a
   servizio. Piano in `plans/rilascio.md`.
2. **Wrapped e tempi di gioco — in corso dall'11/12/2026**, davanti al mobile
   su decisione dell'utente: lo storico delle ore, dai negozi e a mano, e
   degli stati, e il riepilogo dell'anno che lo legge (`plans/wrapped.md`).
   Guarda indietro come le statistiche da tracker qui sotto, ed entra lo
   stesso: lo storico delle ore serve anche al 13.
   **Wishlist Nintendo — fatta il 14/12/2026**, anticipata davanti al mobile
   su decisione dell'utente: un pezzo della 15e, la wishlist del My Nintendo
   Store portata da un preferito del browser e aggiornata a mano
   (`plans/nintendo-wishlist.md`).
   **Mobile — in corso dal 16/11/2026**: un'app nuova, con le sue schermate
   (`plans/mobile.md`), riprende dopo.
   **Filtro «Serie» — fatto il 28/12/2026**, anticipato dal 13a su richiesta
   dell'utente: non dipende dall'AI (`plans/serie.md`).
3. **13a e 13b — AI**: la base (provider, embedding, profilo) e
   l'assistente in sola lettura. Analisi di fornitori e costi, fatta in
   anticipo (18–22/10/2026), in `plans/13-ai.md`.
4. **I prerequisiti del 13c**, utili anche senza AI: un tag a tutti i giochi
   di un filtro. Le playlist aperte (15f A) sono **fatte dal 30/10/2026**,
   `plans/15f-playlist-aperte.md`; `criticMax`, con la fonte del voto e il
   tempo HLTB della durata, è **anticipato il 23/11/2026** su richiesta
   dell'utente e **fatto l'11/12/2026**, `plans/filtri-durata-critica.md`.
5. **13c — le azioni** dell'assistente, con la scheda di conferma.
6. **Dopo**, secondari rispetto a «cosa gioco adesso»: la 15f B (playlist
   pubbliche) e il catalogo con i filtri (parte B di
   `plans/pagine-categoria.md`). Restano idee, fuori dall'ordine, Meta Quest
   (9g, fermo: manca chi ha un visore), le piattaforme dell'utente
   (`plans/piattaforme-dell-utente.md`) e i numeri che aprono un filtro.

**Idea: i numeri che aprono un filtro** (10/11/2026, vista su GameCue, in
[competitors](competitors.md)). Non statistiche da tracker (totale, completati,
quanti nell'anno), che guardano indietro, ma pochi conteggi in `/backlog` che
portano a un filtro già impostato: «18 giochi sotto le 5 ore», «7 negli
abbonamenti che scadono», «42 da giocare su Switch». Sono conteggi SQL sui
filtri che esistono, senza AI. Se entra nell'ordine, prima proposta e
wireframe.

**Lavoro interno: la config v6 di Tamagui** (03/12/2026), fuori dall'ordine e
in una sessione sua. Oggi `packages/ui` usa `@tamagui/config/v5`, che in
Tamagui 3 è la config di compatibilità; i componenti di Tamagui leggono già i
nomi della v6 (`color-5`), e da qui vengono i warning «unknown color» in
sviluppo, senza effetti a vista. Costo misurato quel giorno: circa 1100 usi di
`colorN` da rinominare (i nostri 12 passi si tengono con `toV6Themes`), 165
token di spazio e raggio scritti come stringa da rimappare sul valore, perché
la scala diventa quella di Tailwind, e `bg` che passa da `backgroundColor` a
`background`. Poi screenshot chiaro e scuro su web e mobile, contrasti del
brand e i 318 snapshot di Chromatic. Non cambia niente per chi usa l'app: si fa
quando Tamagui dichiara la v5 deprecata o quando serve qualcosa che c'è solo
nella v6.

**Il mobile è anticipato il 16/11/2026**, su decisione dell'utente: passa
davanti a tutto il 13. L'aspetto grafico c'è già (`packages/ui`, condiviso col
web), e per decidere cosa giocare i filtri del backlog bastano. Solo «cosa
gioco adesso» (M3 del piano) aspetta il 13.

**La 15f A è anticipata il 28/10/2026**, su decisione dell'utente: comincia prima
del rilascio e di 13a e 13b, perché non dipende da nessuno dei due, ed è **fatta
il 30/10/2026**. Il resto dell'ordine non cambia. Piano in
`plans/15f-playlist-aperte.md`.

Rivisto il 22/10/2026, con l'analisi di hosting e fornitori arrivata lo stesso
giorno. Cosa è cambiato e perché:

- **i badge della pagina del gioco** (parte A delle pagine categoria) sono
  stati fatti subito, il 22/10: piccoli e senza dipendenze;
- **la 15f A, i tag in blocco e `criticMax` stanno prima del 13c** e non prima
  di tutto il 13: il 13c li usa (le playlist dei «10 migliori», «applica il
  tag», «sotto 60»), 13a e 13b no, e così «cosa gioco adesso» arriva prima;
- **le due parti pubbliche scendono dopo il mobile**: hanno senso solo con
  l'app aperta, e sono scoperta, non decisione;
- **server dell'app e fornitore dell'LLM restano scelte indipendenti**
  (`plans/rilascio.md`), quindi non si decidono insieme.

Le correzioni a mano sul mini PC (`plans/minipc-correzioni.md`) sono chiuse
dall'utente il 22/10/2026, prima del trasloco.

Gli abbonamenti (14) erano i primi della lista e sono **fatti dal
21/10/2026**, decisi e chiusi lo stesso giorno: vedi lo step 14 più sotto,
«Quando l'abbonamento finisce (14)» in [negozi](negozi.md) e
`plans/14-abbonamenti.md`.

Xbox (9e) era il primo della lista ed è **fatto dal 21/10/2026**: vedi lo step
9e più sotto, «Xbox (9e)» in [negozi](negozi.md) e `plans/9e-xbox.md`. Lo stesso
giorno gli abbonamenti sono saliti prima del rilascio.

L'import CSV (10), in corso insieme a Xbox dal 18/10, è **fatto dal
19/10/2026**: vedi lo step 10 più sotto e `plans/10-import-csv.md`.

Il 18/10/2026 Xbox è salita prima degli abbonamenti, in corso insieme al CSV,
ed è entrato il rilascio subito dopo i due.

Il gioco a caso dal filtro era il primo della lista ed è **fatto dal
16/10/2026**: il dado fisso in basso a destra, vedi l'estensione della 15c più
sotto e `plans/15c-gioco-a-caso-dal-filtro.md`.

I link della pagina del gioco erano i primi della lista e sono **fatti dal
16/10/2026**: il campo `websites` di IGDB su `games`, vedi
[modello-dati](modello-dati.md) e `plans/link-pagina-gioco.md`.

EA (9c) è **fatto dal 13/10/2026**, come importazione una tantum: vedi
`plans/9c-ea.md`. Il login che si rinnova da sé (quello dell'app desktop EA) è
da valutare a parte.

Le wishlist dei negozi (15e) erano la prima della lista e sono **fatte dal
13/10/2026**: vedi «Le wishlist dei negozi» in [negozi](negozi.md).

Steam con login (9f) e Nintendo (9d) sono segnati «fatti» nella roadmap pubblica dal
12/10/2026, dopo quattro giorni di prova sul mini PC senza blocchi (vedi «Il terzo
blocco» in [negozi](negozi.md)). Il link alle fonti senza voto nella pagina del gioco
è fatto (09/10/2026). La fusione di due giochi (11b) è fatta (12/10/2026): vedi
«11b» più sotto e `plans/11b-fusione.md`.

Il controllo degli import, cioè la libreria importata confrontata con quella
del negozio, è **chiuso il 16/10/2026** per tutte le librerie collegate:

- GOG ed Epic: confronto con Playnite, lotto 9a;
- PSN: confronto con Playnite, lotto 9b;
- Steam: confronto con Playnite, lotto 9f;
- EA e Nintendo: controllati a mano;
- Amazon: verificata.

Xbox (9e) è stato controllato a mano il 20/10/2026, con un foglio di revisione
del primo import (`plans/9e-xbox-revisione.csv`). Resta Meta Quest, che non è
ancora una libreria collegata.

1. **Registrazione e auth**
2. **Inserimento manuale + prima UI web** — `backlog` con possesso, piattaforme e
   stato di completamento. Include la **ricerca IGDB** per scegliere il gioco da
   una lista, dato che il DB parte vuoto. **Niente voto, tag o categorie: sono lo
   step 5.**
3. **Recupero dati esterni** — l'**enrichment** vero e proprio: una fonte alla
   volta, IGDB per prima. Introduce la pipeline BullMQ e il worker.
4. **Import libreria Steam** — la prima libreria automatica. Riusa la pipeline
   dello step 3, che deve già esistere e reggere il volume. Porta con sé la
   scrittura idempotente dei possessi (`ensureOwnership`): un gioco già nel
   backlog, aggiunto a mano su un'altra piattaforma, deve prendersi il possesso
   `(pc, steam)` senza duplicare la riga di backlog né toccarne lo stato.
5. **Modifica del gioco** — le cose che hanno senso solo insieme, perché sono la
   stessa schermata:
   - **campi personali**: voto, note, tag e categorie. Il voto è da mezza stella
     a cinque, nullo finché non si vota — "non votato" non è "votato male". Le
     note sono l'unico testo libero ammesso, e proprio perché sono testo non
     diventano un campo su cui filtrare. Insieme **chiuso** di campi
     strutturati: l'utente non aggiunge un campo suo, i valori dei tag sì.
   - **possessi**: le mutazioni oRPC che espongono la scrittura già scritta allo
     step 4. Fino a qui l'unico modo di aggiungere una piattaforma era cancellare
     la riga e rifarla. Nasce **solo aggiunta**, perché togliere un possesso non
     bastava a farlo sparire — il prossimo import lo ricreava — e il taglio che
     reggeva era solo lo scollegamento dell'account, che regge proprio perché
     toglie _anche_ la fonte che ricreerebbe la riga (vedi «Il possesso sa da
     quale account viene»). La rimozione è arrivata dopo, quando il supporto
     dentro la chiave l'ha resa necessaria: vedi «Togliere una copia».

     Si aggiunge anche **il supporto**, ed è l'unico campo del form che non è
     personale: dichiarare il disco è l'unico modo di non perderlo il giorno
     che il gioco entra nell'abbonamento, perché il negozio quel disco non lo
     vede. Lasciandolo vuoto la riga si fa adottare dal primo import; con la
     chiave del vincolo allargata, dichiararlo dove l'import vede solo un
     diritto digitale scrive una **seconda copia**. Vedi il supporto in «Import
     di librerie».

     Ed è qui che «solo aggiunta» ha smesso di reggere: con due copie per
     console una riga sbagliata — il disco prestato che l'import ha dedotto —
     non si sarebbe più tolta. Il gesto di rimozione non nasce in questo step,
     ma è il supporto dentro la chiave a renderlo necessario.

   Due cose che si erano immaginate qui e stanno **fuori**, ciascuna perché è uno
   step suo e non un campo in più nel form:
   - **copertina da SteamGridDB**, per non subire quella di IGDB. Va deciso anche
     di chi è la scelta: `games` è condivisa fra tutti gli utenti, quindi o è un
     override per utente su `backlog`, o il primo che sceglie decide per tutti.
   - **ri-collegamento a IGDB**: correggere l'`igdbId` di un gioco risolto male, o
     collegarne uno inserito a mano che senza `igdbId` non verrà mai arricchito.
     Non è una modifica personale ed è più di una UPDATE: `games.igdbId` è unique,
     quindi se l'id di destinazione esiste già bisogna **fondere due righe
     `games`** — con i loro backlog, possessi ed `external_ids` — e le due righe
     di backlog dello stesso utente, decidendo quale stato, quale voto e quali tag
     sopravvivono. È anche l'evento che riapre un `game_sources` in `not_found`.

     E non è solo `games.igdbId`: quando l'errore viene da un import la riga
     sbagliata è quella di `external_ids`, e finché resta lì togliere il gioco
     dal backlog non serve a niente — il prossimo import lo ricollega identico.
     Vedi «Un collegamento sbagliato non si disfa togliendo il gioco».

6. **Recupero HLTB**
7. **Filtraggio** — ricerca e filtraggio dei giochi, con possibilità di
   salvataggi.
8. **OpenCritic** — i voti della critica, e con loro **Metacritic**: sono la
   stessa schermata e lo stesso modello, e separarli avrebbe voluto dire
   scrivere due volte la stessa tabella. Porta `game_scores` (vedi sotto).
9. **Altre librerie** — gli altri negozi, in sei tempi. L'ordine non è per
   simpatia: è per quanto dura il credenziale e per quanto costa risolvere
   l'identità (vedi «Le altre librerie» sotto).
   - **9a — GOG, Epic, Amazon**: tutti PC, tutti un gesto solo che non si
     ripete. Qui si costruiscono i token cifrati, e la forma del provider si
     estrae da tre casi veri invece che da Steam più le ipotesi.
   - **9b — PSN**: prima console, ed è quella che ha smentito due delle sue
     tre premesse. La piattaforma per riga sì, ed è entrata nel modello. Il
     possesso «vero» no: **274 righe su 336 vengono da PS Plus**. E l'id
     risolvibile nemmeno — vedi «PSN» qui sotto. I **dischi fisici**, che fra
     gli acquisti non compaiono, entrano dall'elenco dei giocati
     (`service: other`) risolti per concept, e il possesso lo dice
     (`medium`). Il rinnovo entro dieci giorni, perché il collegamento non
     muoia da solo, lo fa l'aggiornamento automatico.
   - **9c — EA**: non un account collegato ma un'**importazione una tantum**:
     il token di `connect/auth` dura quattro ore e non si rinnova. **Fatto il
     13/10/2026**: piano e misure in `plans/9c-ea.md`.
   - **9d — Nintendo**: **due fonti** che si completano — le **Virtual Game Cards**
     (la libreria digitale, anche mai avviata) e lo **storico di gioco** (ciò che
     si è avviato, cartucce comprese, che diventano `medium: physical`). Login col
     codice nell'indirizzo di un pulsante che non si clicca, session token da due
     anni, risoluzione per nome. Vedi «Nintendo (9d)» in [negozi](negozi.md) e
     `plans/9d-nintendo.md`. **Rilasciato sul mini PC dal 06/10/2026**, per
     provarlo su un server attivo; rinnovi da server provati l'08 e l'11/10, senza
     blocchi, e segnato «fatto» nella roadmap il 12/10/2026. Resta non misurato
     il caso di molti utenti da un solo indirizzo: il rinnovo lo fa il server con
     due identità non nostre (l'app e il portale).
   - **9e — Xbox** — **fatto il 21/10/2026**, piano in `plans/9e-xbox.md`. Il
     login è il device code col client di xbox.com; posseduto è ciò che sta in
     Collections (comprato, o `games_with_gold`) più i 360 comprati, e tutto il
     resto giocato è `game_pass`. Ogni gioco prende una copia per ciascuna
     piattaforma spuntata su cui gira. Col Game Pass non attivo, Game Pass e
     Gold entrano come `played` e solo sopra una soglia di minuti scelta
     dall'utente. Vedi «Xbox (9e)» in [negozi](negozi.md).
   - **9f — Steam con login e Family**: il login Steam col QR **accanto** al
     solo profilo pubblico (le due cose sulla stessa riga), e con lui la
     libreria della famiglia. La domanda sul «gioco di tuo fratello» ha avuto la
     stessa risposta del PSN Plus: entra, marcato `steam_family`. **Fatto, e dal 06/10/2026
     rilasciato sul mini PC** per provarlo su un server attivo: Steam ha
     bloccato temporaneamente l'account dell'utente, e la prova serve a sapere
     se un login da server è accettato. **Dopo i tre blocchi, il QR come
     browser (`WebBrowser`) ha retto quattro giorni senza blocchi** sul mini PC, su
     due account; segnato «fatto» nella roadmap il 12/10/2026. Vedi «Il blocco
     dell'account» in
     [negozi](negozi.md) e il piano in `plans/9f-steam-login.md`.
10. **Import da CSV** — **fatto il 19/10/2026**, piano in
    `plans/10-import-csv.md`. In Librerie, «Importa da CSV»: un file con una
    riga per gioco, colonne riconosciute per nome (quelle di Playnite e di
    LaunchBox, in inglese e in italiano; obbligatorie solo nome e sorgente),
    a virgole o a tabulazioni. Prima di importare un'anteprima riga per riga,
    con le spunte per escludere. **Non è una libreria**: gli account interni
    (uno per negozio, `store_accounts.from_file`) non compaiono fra gli
    account. Stato, categorie e il tag «Importato il {data}» solo alla
    nascita, anche per gli scarti collegati a mano. Regole in
    [import-librerie](import-librerie.md#limport-da-csv-10). Restano aperte le
    righe console con più piattaforme (le Xbox di Playnite, saltate) e le
    forme dell'id di LaunchBox diverse da Ubisoft.
11. **Admin** — dove finisce ciò che nessun automatismo ha saputo chiudere.
    Diviso in due lotti:
    - **11a, fatto** (piano in `plans/11a-admin.md`). Il ruolo admin col
      plugin di Better Auth, e il primo admin con
      `pnpm --filter api admin:grant`. Una sezione `/admin` con quattro parti:
      **dati mancanti** (fonte per stato, con «Riprova» e «Inserisci id», anche
      su una fonte `ok` agganciata male; l'id scritto a mano è esente
      dall'unicità; «Non c'è» manda un `not_found` fra i giusti così, e un
      appid nuovo non lo riapre; «Va bene così» fa lo stesso con un trovato
      ma vuoto; «Riprova» annulla entrambi), **scarti** di tutti (collegare e nascondere per tutti),
      **segnalati** (le segnalazioni degli utenti, con la scheda admin del
      gioco e «Non è questo gioco», che ripunta un collegamento sbagliato) e
      **utenti** (ruolo, ban, sessioni). Sulla pagina del gioco, «Segnala un
      errore». Nel match per nome, a parità di titolo conta la piattaforma
      della voce: è il caso Toki, l'arcade agganciato al posto del remake.
    - **11b, la fusione di due righe `games`** — lo stesso gioco con due id,
      o uno senza `igdbId` e uno con —, con backlog, possessi, `external_ids`
      e le due righe di backlog dello stesso utente. **Fatta il 12/10/2026**
      (piano in `plans/11b-fusione.md`, codice in
      `apps/api/src/services/admin-merge.ts`). Parte da «Collega a IGDB» con
      un id già usato, e da «Fondi con…» sulla scheda admin del gioco, con
      un'anteprima utente per utente; non si disfa. Sopravvive il gioco con
      `igdbId`; chi aveva entrambe le righe ne ha una, con `excluded` che vince
      su ogni stato (altrimenti il più avanzato), il voto della riga modificata
      per ultima, le note unite, e tag, copie e rifiuti sommati. La riga
      assorbita si cancella, a cose spostate: il suo vecchio indirizzo dà 404.
      Le regole sono in `merge-rules.ts`, con i test.

    La riapertura _automatica_ di un `not_found` non sta qui: è enrichment, e
    la sua regola sta scritta lassù. Qui c'è solo ciò che va deciso da un umano.

12. **Ui** — layout e design dell'applicazione.
13. **AI** — layer di raccomandazione, scelta del provider LLM ed embedding.
14. **Gestione abbonamenti** — PS Plus, Game Pass e chi verrà. Nasce dal 9b,
    dove si è scoperto che l'abbonamento non è un caso di frontiera: su una
    libreria PSN vera è l'**81%** delle righe. Oggi quei giochi entrano in
    backlog e il possesso porta `ownerships.subscription` a dirlo; qui si
    decide cosa succede quando l'abbonamento **finisce**, che è l'unico momento
    in cui quelle righe cominciano a mentire.

    Le tre domande — si cancellano, si nascondono o restano «non più tuo»?
    chi se ne accorge? e il voto e i tag sopra? — hanno **risposta dal
    21/10/2026** (piano in `plans/14-abbonamenti.md`, regola e misure in
    «Quando l'abbonamento finisce (14)» di [negozi](negozi.md)):
    - **se ne accorge l'import successivo**: una copia da abbonamento che il
      negozio non elenca più è uscita. Niente controllo di `isPlus`;
    - una copia uscita **si cancella** se il gioco ha un'altra copia ancora
      tua, o se è l'ultima e la riga non ha dati dell'utente (con la riga di
      backlog); **resta «non più tua»** (`ownerships.subscription_ended_at`)
      se è l'ultima e la riga ha voto, note, tag o stato;
    - **voto e tag** sono quindi la condizione stessa: dove ci sono, la riga
      resta.

    Restano due limiti, scritti e accettati. Sony marca `PS_PLUS` tanto il
    gioco mensile riscattato quanto il catalogo Extra/Premium, e la differenza
    nessuna colonna può inventarla. E `PS_PLUS` può coprire un **disco**
    (_God of War_ 2018): non si chiede conferma prima di cancellare, perché un
    disco che si gioca ricompare fra i giocati come fisico — visto su PSN e su
    Nintendo. Non è misurato invece che Sony tolga i `PS_PLUS` dagli acquisti a
    Plus scaduto: se non lo fa, non esce niente.

15. **Playlist, wishlist e gioco a caso** — tre pezzi, nell'ordine 15a, 15b,
    15c. La 15b riusa la tabella della 15a; la 15c non dipende dalle altre due.

    **15a — Playlist** (aggiunta il 06/10/2026, **da fare per prima**). I filtri
    del backlog salvati con un nome. Le liste in homepage sono comode, e sarebbe
    bello che ogni utente potesse crearne di sue. Decisioni prese il
    06/10/2026:
    - **leggono il backlog** (non il catalogo), e sono **dinamiche**: una
      playlist è un `BacklogQuery` salvato con un nome, per utente, e la query
      gira a ogni apertura. Hanno **rotte loro**, non sono una vista di
      `/backlog`.
    - **il JSON è una colonna come le altre**, senza versione: un campo nuovo è
      opzionale e non rompe niente; rinominare o togliere un campo, o cambiare
      un valore di un enum, porta una migration che riscrive le playlist
      salvate. Altrimenti Zod scarta il campo in silenzio e la playlist
      mostrerebbe più giochi del previsto. I tag sono salvati per id: uno
      cancellato si ignora, e la playlist lo dice.
    - **la tabella viene per prima**: la wishlist (15b) la riusa come «lista
      con nome».

    **15b — Wishlist** (**costruita l'08/10/2026**, piano in
    `plans/15b-wishlist.md`). Più liste con nome, fatte a mano, separate da
    `backlog`: stanno in `playlists` col tipo `wishlist` (la `query` diventa
    facoltativa) e i giochi in `wishlist_items`, con solo il gioco e la data. Un
    gioco o è in una lista o è nel backlog: entrando nel backlog esce da tutte. Si
    aggiunge dalla scheda del gioco; `/wishlist` e `/wishlist/$id` come le
    playlist. L'arricchimento è quello di sempre, perché `games` è condivisa.

    **15c — Gioco a caso** (aggiunto il 07/10/2026). Un pulsante che porta alla
    scheda di un gioco preso a caso dal proprio backlog. Aiuta a rispondere a
    «cosa gioco adesso» senza ragionamento: la scelta è SQL, l'LLM non c'entra
    e non dipende dallo step 13. Decisioni prese il 07/10/2026:
    - **pesca fra i giochi dell'utente con stato `backlog` («da giocare») e non
      nascosti** (`hidden_at` nullo). Una procedura oRPC ne restituisce uno; il
      pulsante fa `navigate` alla scheda del gioco. Con il backlog vuoto non c'è
      niente da aprire: il pulsante è disabilitato o lo dice.
    - **sta nella toolbar di `/backlog`**, non in homepage: la home è il
      catalogo di tutti, uguale per tutti anche da anonimi, e non parla della
      libreria di chi guarda. Il punto preciso si fissa col wireframe, quando
      arriva lo step.
    - **ignora i filtri della pagina**. Pescare dentro i filtri attivi, o dentro
      una playlist, è un'estensione possibile ma lo lega a `BacklogQuery`: non
      è nel primo giro.

    **Fatto l'08/10/2026.** `backlog.random` rende `{ slug }` o `null` (un backlog
    senza giochi «da giocare» non è un errore), scelto da SQL con `random()`
    (`pickRandomBacklogGame`). Il bottone «Gioco a caso» sta fra le azioni in
    cima a `/backlog`, accanto a «Aggiungi gioco», e non nella barra dei filtri:
    è il gesto di «cosa gioco adesso», e lì si vede anche sul telefono, dove la
    barra è già piena. Non c'è nella vista dei nascosti. Con la lista vuota un
    avviso dice che non ci sono giochi da pescare.

    **Estensione: il gioco a caso dal filtro** (chiesta il 13/10/2026, prima
    nell'ordine di lavoro dal 16/10, **fatta il 16/10/2026**, piano in
    `plans/15c-gioco-a-caso-dal-filtro.md`). Il gioco a caso pesca dal **filtro
    selezionato** in `/backlog`, e dalla scheda del gioco pescato si **passa a un
    altro**, sempre dentro lo stesso filtro. Decisioni del 16/10:
    - **un dado fisso in basso a destra**, nel guscio, al posto del bottone nella
      toolbar; la freccia «torna su» gli sta sopra. Su `/backlog` pesca dal
      filtro, sulla scheda di un gioco pescato dà il successivo, altrove pesca da
      tutto il backlog; da anonimi dal catalogo, coi tipi giocabili della home.
      Nella vista dei nascosti non c'è.
    - **senza filtri pesca da ciò che la lista mostra**: tutti gli stati tranne
      `excluded`, mai i nascosti. Non è una regola del dado, è il default di
      `/backlog`.
    - **il salto non ripete**: i candidati sono mescolati da un seme
      (`md5(seme || id)`, come la rotazione della home) e il dado chiede il
      successivo del gioco su cui si è, ricominciando in fondo. Seme e criteri
      stanno nell'URL della scheda (`?seed=…&status=…`), niente sul server.
      `games.random` sostituisce `backlog.random`; il servizio è
      `services/random-game.ts`.

    **15d — Condivisione delle playlist** (aggiunta l'08/10/2026, **costruita lo
    stesso giorno**, piano in `plans/15d-condivisione.md`). Un link solo per due
    usi: una pagina pubblica, visibile a tutti, con i giochi di una playlist e
    le sole informazioni pubbliche del gioco; e il passaggio dei filtri a chi ha
    un account. Decisioni sulla privacy: dinamica, il proprietario non compare,
    nascosti ed `excluded` mai visibili, solo con il link e `noindex`.

    **15e — Wishlist dei negozi** (aggiunta il 10/10/2026, **fatta il
    13/10/2026**, piano in `plans/15e-wishlist-negozi.md`). Le wishlist di Steam
    (`IWishlistService/GetWishlist`, con la chiave o il login), di GOG
    (`embed.gog.com/user/wishlist.json`) e di PlayStation (`metGetStoreWishlist`, solo
    l'account autenticato), **misurate** prima di scrivere codice. Una **lista per
    account collegato**, di sola lettura e creata a richiesta (tipo
    `store_wishlist`, vedi [modello-dati](modello-dati.md)); le voci che l'import non
    riconosce stanno in `wishlist_unresolved` e si collegano a mano a IGDB o si
    nascondono. Il job è nella coda degli import, l'aggiornamento automatico rinfresca
    solo le liste che esistono, e la lista si può cancellare. Xbox non dovrebbe essere
    complessa e gli altri negozi si valutano di volta in volta. Dettagli in
    [negozi](negozi.md#le-wishlist-dei-negozi-15e). **Ancora da fare:** i test del
    router e della colla del worker, fuori dal lotto (sezione «Test rimandati» del
    piano).

    **15f A — Playlist aperte** (decisa il 22/10/2026, anticipata il 28/10,
    **fatta il 30/10/2026**, piano in `plans/15f-playlist-aperte.md`). Playlist
    di giochi scelti a mano, nell'ordine voluto (tipo `curated`, con la
    posizione su `wishlist_items`, vedi [modello-dati](modello-dati.md)), anche
    coi giochi del backlog. Si riempiono da una ricerca dentro la playlist, dalla
    scheda del gioco e dal menu delle card; si riordinano trascinando (dnd-kit) o
    dal menu, e si condividono col link delle playlist a filtro. Insieme,
    playlist e liste della wishlist si riordinano trascinando la fascia. La parte
    pubblica (15f B: trovarle, segnalarle, il nome di chi le fa) viene dopo il
    mobile.

16. **Cancellazione ed esportazione dell'account** — **fatto il 06/10/2026**
    (piano in `plans/16-cancellazione-esportazione.md`). L'utente elimina il
    proprio account e scarica i propri dati: i diritti di cancellazione e di
    portabilità del GDPR (artt. 17 e 20). Aggiunto in coda il 01/10/2026, dopo
    aver deciso la licenza (AGPL-3.0) e visto cosa raccogliamo: nome, email, la
    libreria e i token dei negozi. Com'è andata, sulle domande qui sotto:
    la cancellazione è `deleteUser` di Better Auth con la password pretesa da
    un hook, l'ultimo admin non si cancella, e `beforeDelete` cancella prima il
    backlog (la cascata passerebbe lo stesso, ma per l'ordine delle FK). Le
    domande originali:
    - **cosa si porta via la cancellazione.** Le FK dell'utente sono in
      cascade, ma `games` è condivisa: se ne vanno
      backlog, possessi, tag, account dei negozi e i loro token, e restano i
      giochi.
    - **cosa contiene l'esportazione**: backlog, possessi, voti, note, tag,
      senza i token. Dal 13/10/2026 anche le wishlist dei negozi (`storeWishlists`).
    - **la conferma passa dalla password.** `session.freshAge` è 0 (vedi
      `packages/auth`), quindi Better Auth non controlla più che la sessione
      sia recente: `delete-user` va chiamato **con** la password, e il server
      deve rifiutare la richiesta senza.
    - **fino ad allora** un'informativa privacy non può prometterli: o si
      scrive un indirizzo a cui chiedere, o questo step viene prima.

Ricerca ed enrichment sono due usi distinti di IGDB e non vanno confusi: lo step 2
cerca e salva id e titolo, in modo sincrono e senza coda; lo step 3 scarica i
metadata completi in job asincroni.

Poi: mobile — che non è solo un'altra interfaccia, perché una `WebView` nativa
sblocca i negozi che dal web non si possono collegare (vedi «Le altre librerie»).

Non anticipare step successivi: se una feature appartiene allo step 13, non
implementarla mentre si lavora sull'1.
