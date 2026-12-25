# apps/web

> **Modifica questo `AGENTS.md`, non il `CLAUDE.md`.** Il `CLAUDE.md` contiene solo `@AGENTS.md` e serve a Claude Code, che con il puntatore importa questo file.

Le regole dei componenti stanno in [packages/ui/AGENTS.md](../../packages/ui/AGENTS.md).

**Come si costruisce sul web.** `apps/web` è TanStack Start su Vite, e il
compilatore di Tamagui è un plugin di Vite (`@tamagui/vite-plugin`) in
`apps/web/vite.config.ts`. Tre cose di quella config che non si indovinano:

- **gli alias li scriviamo noi**, non il plugin (`disableResolveConfig`):
  `react-native` → `react-native-web` e l'SVG delle icone, per nome nudo. Quelli
  del plugin puntano ai build CommonJS, che sul server non trovano `module`.
- **Tamagui sul server passa da Vite** (`ssr.noExternal`): lasciato a Node,
  importerebbe il `react-native` vero, in Flow. `react-native-web` invece resta
  a Node.
- **la config impacchettata** finisce in `apps/web/.tamagui/` (ignorata da git)
  e da lì risolve `@tamagui/core` e `@tamagui/web`, per questo devDependency di
  `apps/web`. Senza, la build passa lo stesso ma l'ottimizzazione salta in
  silenzio: si vede solo dall'errore nel log.
- **il CSS dei temi è un file** (`outputCSS`, `src/tamagui.generated.css`,
  ignorato da git e scritto dal plugin sia in build sia in sviluppo),
  collegato da `__root.tsx`. Nella build il provider non lo inserisce più
  inline: erano 377 KB in ogni HTML, che spingevano i meta delle anteprime
  oltre quanto legge WhatsApp. In sviluppo lo inserisce ancora, ed è normale.
- **gli `@tamagui/*` stanno alla radice del repo** (`publicHoistPattern` in
  `pnpm-workspace.yaml`): il compilatore di Tamagui 3 li fa caricare a Node per
  nome dalla radice dell'app, e senza la build si ferma su «Cannot find module
  '@tamagui/sheet'».

La build (`vite build`) produce un gestore `fetch` in `dist/server/server.js`,
e in produzione lo serve `srvx` (`pnpm --filter web start`). Le liste nella
query string sono separate da virgole e non in JSON, per `stringifySearch` in
`apps/web/src/router.tsx`.

**`/backlog` tiene tutto nell'URL** (`apps/web/lib/backlog-filter.ts`): i
filtri, l'ordinamento, la vista (`view`: griglia di default, poi righe e compatta), la pagina
(`page`) e quanti giochi per pagina (`size`, di default 14: il numero _chiesto_,
vedi sotto).
Ogni `setFilter` riporta a pagina 1 e non
lascia voci nella cronologia; `goToPage` sì, perché «indietro» deve tornare
alla pagina di prima. Una pagina oltre la fine torna alla prima e non
all'ultima: con `count(*) over()` e nessuna riga restituita il server risponde
`total: 0`, e l'ultima non la sa.

**La vista compatta del backlog usa TanStack Table v9** (`useTable`, con la
sola `rowSortingFeature` e `meta` tipizzati in `tableFeatures`), in
`components/backlog-views.tsx`, condivisa con le playlist a filtro.
Colonne, celle e header derivano dalle stesse definizioni, con layout Tamagui
e visibilità responsive via CSS. Ordinamento controllato dall'URL,
`manualSorting` e nessuna paginazione nella tabella: il server ordina l'intero
risultato prima di paginarlo, mai solo le righe caricate. Le playlist mostrano l'ordine salvato
salvo override nell'URL; cliccare un header non riscrive la playlist.
«Voto» distingue voto personale e critica nel menu, senza mescolare le scale.

**Test del web**: `pnpm --filter web test`. Vitest in Node, solo la logica pura di
`lib/` (conversioni dei filtri, numeri per pagina, ore giocate): niente DOM e
nessun componente, che si provano a occhio. Non carica `vite.config.ts`, quindi
né il compilatore di Tamagui né il plugin di TanStack Start. Una logica nuova in
`lib/` porta il suo `*.test.ts` accanto.

**Quanti giochi per pagina seguono le colonne** (`lib/page-size.ts`,
`components/grid-columns.tsx`): un multiplo delle colonne che si vedono, così ogni
pagina finisce a riga piena e non solo l'ultima. Il menu offre colonne × 1, 2, 5,
10, 15, 20 righe; `size` nell'URL è il numero chiesto e la pagina lo porta al
multiplo più vicino (`snapPageSize`), quindi un link con `size=14` su 3 colonne
chiede 15. Cose che non si indovinano:

- **Le colonne si misurano, non si calcolano**: `GridProbe` è una griglia vuota,
  invisibile e fuori dal flusso, con lo stesso `GRID_TEMPLATE` della griglia vera,
  e `useGridColumns` ne legge le colonne risolte dal browser. Serve una sonda e
  non la griglia vera perché questa compare con la prima risposta, che dipende
  proprio da quanti giochi chiedere. Una griglia `auto-fill` senza figli ha comunque
  le sue colonne (provato in Chrome). La lista **non chiede finché non ha
  misurato**, o farebbe due richieste.
- **Le viste righe e compatta** hanno una colonna sola, e usano il passo di una
  griglia larga (7): stessi numeri nel menu, senza pagine di un'altra misura.
- **Ridimensionare la finestra** (o cambiare vista) fino a cambiare il numero
  per pagina rilegge la lista, e `useReanchorPage` porta la pagina a quella che
  tiene in vista il primo gioco di prima (`reanchorPage`). Aspetta che le colonne
  siano misurate, o il passaggio dal numero provvisorio a quello vero sembrerebbe
  una scelta di chi guarda. Costa una richiesta in più, con la pagina vecchia.
  Una scelta dal menu riporta a pagina 1 e non passa di qui.

**Le playlist** (`/playlist` e `/playlist/$id`, step 15a) sono i filtri di
`/backlog` salvati con un nome: la query gira a ogni apertura. L'elenco è come
la home, una fascia di card per playlist (20 al massimo, una query per fascia),
e il nome porta alla playlist aperta. L'ordine è quello scelto dall'utente
(«Sposta su» e «Sposta giù» nel menu ⋯, o trascinando la fascia, `playlists.move`
con `direction` o `position`); le nuove vanno in fondo. **Le fasce si trascinano
dall'intestazione** (`SortableBands`, `components/sortable-bands.tsx`), dentro la
loro sezione, con la maniglia ⠿ davanti al nome per la tastiera; le card della
fascia no, perché scorrono di lato e sono già link. Lo stesso in `/wishlist`, dentro
«Le mie liste» e dentro «Dai negozi».
Si creano **solo**
da `/backlog`, col bottone «Salva come playlist» (`save-playlist-dialog.tsx`),
che compare con almeno un filtro acceso e, su un nome già preso, offre di
sostituire. Cose che non si indovinano:

- **Cosa si salva** è `toPlaylistQuery` di `lib/backlog-filter.ts`: criteri e
  ordinamento, **non** la pagina, la vista, `size` né `hidden`. Li toglie lo
  schema (`PlaylistQuerySchema`), non un elenco di esclusioni.
- **Lo stato sta in due modi.** Una playlist senza `status` non filtra per
  stato, mentre `/backlog` senza `status` nell'URL esclude `excluded`: quindi
  `playlistSearch` (da playlist a URL, per «Modifica filtri») scrive tutti gli
  stati.
- **«Modifica filtri» porta con sé la playlist**: `/backlog?playlist=<id>`
  (`playlistSearch(query, id)`). Non è un criterio e non conta fra i filtri
  accesi: serve al dialogo «Salva come playlist», che parte dal nome di quella
  playlist e, se il nome resta quello, la aggiorna invece di segnalare un
  conflitto. Cambiando nome si crea una playlist nuova.
- **`/playlist/$id` tiene nell'URL `view`, `page`, `size` e la vista di chi
  guarda**: la ricerca (`q`) e l'ordine (`sort`, `direction`), che coprono
  quelli salvati senza cambiarli (`validatePlaylistSearch`). I filtri sono
  quelli salvati, e si cambiano passando da `/backlog` e sostituendo. `sort` e
  `direction` non perdono il valore uguale al default di `/backlog`, perché il
  default è quello della playlist: la pagina toglie ciò che coincide con lei.
  Ricerca e tendina dell'ordine sono in `components/list-controls.tsx`, le
  stesse di `/backlog`.
- **Le card sono quelle di `/backlog`**, con gli stessi gesti: `ManagedEntries`
  (`components/entry-list.tsx`) le monta in tutte e due le pagine, coi dialoghi
  di modifica e rimozione. Una azione nuova nel menu di una card va lì.
- **Una playlist si rilegge dopo ogni mutazione**, da un punto solo: la
  `MutationCache` in `components/providers.tsx` invalida `playlists.get`. Una
  mutazione nuova non deve saperne niente.
- **I tag mancanti** (cancellati dal vocabolario) la playlist li ignora e li
  dice con un avviso: lo conta il server (`missingTags`).

**Le playlist scelte a mano** (`/playlist/curated/$id`, 15f, `plans/15f-playlist-aperte.md`)
stanno in `/playlist` con quelle a filtro, in due sezioni («Scelte a mano»
prima, «Filtri salvati» dopo), e nascono lì con «Nuova playlist»
(`CuratedNameDialog`). Sono giochi scelti uno per uno, nell'ordine voluto, anche
quelli del backlog; la card porta il numero (`HomeCard` con `rank`). Cose che non
si indovinano:

- **Si riordina con dnd-kit** (`@dnd-kit/core` e `sortable`), **prendendo tutta
  la card** col mouse (dopo 4 pixel, così un clic resta un clic) o col dito (dopo
  200 ms, così uno scorrimento veloce scorre), e **solo dentro la pagina** che si
  vede: per un'altra pagina ci sono «Sposta su / giù» e «Sposta alla posizione…»
  nel menu ⋯ della card. **La tastiera passa dalla maniglia** ⠿ sotto la card
  (Spazio, frecce, Spazio), perché la card contiene due link e non può essere un
  bottone: i gestori di dnd-kit si dividono, `onKeyDown` alla maniglia e il resto
  al `<li>`. Il clic che arriva al rilascio si ferma (`justDragged`), o aprirebbe
  la scheda; sul `<li>` niente trascinamento nativo di link e immagini e niente
  menu della pressione lunga del telefono. Gli annunci per lo screen reader sono
  in `curated.dnd`. Al rilascio la pagina mostra
  subito il nuovo ordine (`reorderPage` in `lib/curated-order.ts`) e torna com'era
  se il server dice di no. `DndContext` prende un `id` da `useId`, o gli
  `aria-describedby` non tornano all'idratazione. **Con la ricerca non si trascina**
  e la maniglia non c'è; il numero resta quello della lista intera.
- **`position` viene dal server**, da 0 e senza buchi, anche con la ricerca: «Sposta
  giù» guarda il numero di giochi della lista intera (`curatedPlaylists.list`), non
  `total`, che con la ricerca conta solo i trovati.
- **«Aggiungi giochi»** (`curated-add-dialog.tsx`) è la ricerca della barra
  (`useGameSearch`) in un dialogo che resta aperto; dice «già al n. 12» con
  `curatedPlaylists.positions`, e un risultato IGDB diventa un gioco al clic, come
  nella ricerca.
- **Sulla scheda del gioco** «Aggiungi a playlist» (`CuratedPlaylistControl`) sta
  in una riga sua per tutti i giochi, tuoi o no; le spunte come il menu della
  wishlist. Il cuore non guarda queste liste. **Nel menu ⋯ delle card** del
  backlog (`EntryActions`, quindi anche le playlist a filtro) e delle scelte a
  mano c'è «Aggiungi a playlist…», che apre le stesse spunte in un dialogo
  (`CuratedPlaylistsDialog`): il menu non ha sottomenu.
- **Il link** è lo stesso `/shared/$token`: `SharedPlaylist.kind` dice se è una
  playlist a filtro o una scelta a mano, e quest'ultima ha i numeri e niente «Usa
  questi filtri». `ShareForm` prende `kind`.
- **Si rileggono dalla `MutationCache`** come le liste: una card porta lo stato e
  il cuore, che cambiano da qualunque mutazione.

**Il pannello dei filtri** (`FilterPanel`, nel drawer di `/backlog`) ha in cima,
solo sotto `sm`, la stessa ricerca della barra, che lì il drawer copre; poi
l'ordinamento, solo sotto `md` perché sul desktop è nella toolbar, poi
«Mai giocato» come spunta semplice fuori dalle sezioni, poi una
sezione per criterio: stato, piattaforme, store, abbonamenti, tipo, genere
(le etichette di `games.genre_labels`), attributi, tag, durata, il mio voto, **voto critica**, uscita. Lo stato ha le stesse sei
spunte dei bottoni in barra, sulla stessa selezione. In fondo «Mostra N giochi»
chiude il drawer; durante la richiesta è disabilitato e dice che sta aggiornando.
La ricerca e i filtri si applicano subito: questo bottone chiude, non applica.

**Gli slider hanno anche i campi numerici** (`RangeFilter`, `NumberField`):
«Da» e «A». Sopra lo slider, la durata ha la tendina del tempo HLTB
(`durationBasis`) e il voto critica quella della fonte (`criticSource`,
OpenCritic solo se `filterOptions.showOpenCritic`): qualificano l'intervallo,
non contano fra i filtri accesi e vanno al server solo con l'intervallo
acceso. Il campo si applica **uscendo o con
Invio**, non a ogni tasto: scrivere «2000» passa da «2», che un campo con gli
estremi in testa riscriverebbe a «1970» sotto le dita. Vuoto vuol dire «nessun
limite», come la maniglia all'estremo (100 ore di massimo comprese); il testo si
porta al passo e agli estremi dello slider (`lib/range-input.ts`, con i suoi
test), e la virgola vale come il punto. «Salva come playlist» sta anche in fondo
al pannello: il dialogo vive nella pagina (`SavePlaylistDialog`), perché il
pannello smonta ciò che ha dentro quando si chiude, e il clic chiude il pannello
prima di aprirlo.

**Il dado** (`RandomGameDice`, 15c e la sua estensione) sta nel guscio, fisso in
basso a destra; nel backlog e nelle due pagine playlist è invece il bottone
«Scegli per me» nell’intestazione (`labelled`), e il dado flottante compare
solo quando quel bottone esce dalla vista scorrendo (un `IntersectionObserver`
sul bottone, con i 72 px della barra del desktop tolti in alto).
Apre la scheda di un gioco a caso (`games.random`, pubblica). Su
`/backlog` pesca dal filtro della pagina, su una playlist (a filtro o scelta a
mano) dalla playlist intera, senza la ricerca della pagina (`playlistId`: i
criteri li legge il server), sulla scheda di un gioco pescato dà il
successivo dello stesso giro, altrove pesca da tutto il backlog; da anonimi dal
catalogo. Nella vista dei nascosti non c'è. Il giro sta nell'URL della scheda,
piatto come quello di `/backlog`: un seme e i soli criteri, o il seme e
`playlist` (`validateRandomSearch`, `randomSearch` e `toRandomFilter` in
`lib/backlog-filter.ts`). Dove si è il dado lo
legge **al clic** da `router.state.location`, non dalle rotte montate: un secondo
tiro mentre la scheda di prima carica ancora le troverebbe ferme alla pagina di
partenza, e ripartirebbe con un seme nuovo. Con nessun candidato il server rende
`null` e basta un avviso.

**Le ore giocate nel backlog** sono un tempo solo con l'orologio, quello della
copia giocata più di recente (`latestPlaytime` in `lib/playtime.ts`, mostrato da
`PlayedTime`): in una riga secondaria etichettata nei fatti di griglia e righe,
separata dalla durata HLTB, e in una colonna della
compatta da `md`. Le altre copie, con le date, sono nella scheda del gioco.

**Le liste a mano** (`/wishlist` e `/wishlist/$id`, step 15b) sono come le
playlist ma con giochi scelti: una fascia per lista, e la lista aperta con ricerca,
ordine (data di aggiunta, nome, uscita, durata, voto della critica), «per pagina» a
multipli delle colonne e, sotto ogni card, «Ce l'ho» (`AddGameDialog` con un
`trigger` suo: il dialogo del backlog, che chiede la piattaforma) e «Togli» (con
«Annulla»). Si aggiunge dalla scheda del gioco, **solo se non è nel backlog**
(`WishlistControl`): senza liste il primo «aggiungi» ne crea una che si chiama
«Wishlist». **Il cuore** (`WishlistHeart`, in `HomeCard`) sta sulle card dei giochi che non
hai nel backlog, da loggati: vuoto aggiunge alla prima lista (con «Annulla»), pieno
toglie se il gioco sta in una lista sola e apre il menu delle liste se ne ha più.
Lo dice `HomeGame.wishlisted`; la lista aperta e le fasce di `/wishlist` lo spengono
(`showWishlist={false}`). La card sono due link alla stessa scheda e un bottone
sovrapposto: un bottone non sta dentro un link. `SortSelect` prende `keys` per offrire solo gli ordini di una
lista, e le mutazioni invalidano le liste dalla `MutationCache`, perché un gioco
che entra nel backlog da qualunque strada esce dalle liste.

**Le wishlist dei negozi** (step 15e) stanno nelle stesse pagine delle liste a mano,
con alcune differenze che non si indovinano:

- **`/wishlist`** ha due sezioni («Le mie liste», «Dai negozi») **solo se ci sono
  tutte e due**: lo spostamento vale dentro il proprio gruppo, e il server le ordina
  così. Una lista di negozio ha l'icona del negozio e l'etichetta «N da sistemare»
  (`Wishlist.unresolved`, voci nascoste escluse). In cima, `StoreImportNotices`: una
  riga per ogni account che importa o il cui ultimo import è fallito — al primo import
  la lista non esiste, e senza quella riga la pagina sarebbe vuota —, e mentre uno
  importa non si mostra «Nessuna lista».
- **La lista aperta** non ha «Togli» (si allinea al negozio) e non ha «Ce l'ho» se il
  gioco è già nel backlog, dove la card porta il suo stato (`readOnly` in
  `WishlistCard`). Ha «Aggiorna wishlist» (`useSyncWishlist`, la stessa mutazione della
  scheda), lo stato dell'ultimo import sotto il titolo (`StoreListStatus`) e, se ci sono
  voci non riconosciute, una barra che apre `WishlistUnresolvedDialog`: «Collega…»
  (`IgdbMatch`, come per gli scarti della libreria) e «Nascondi»; le nascoste sono sotto
  «Mostra le nascoste» e si rimettono con «Ripristina». `WishlistMenu` guarda `store`: si
  rinomina, si sposta e si **elimina** (dialogo con un testo suo; non mentre l'import gira).
- **La scheda dell'account** ha il cuore accanto al ↻ (Steam, GOG, PSN, Nintendo, Xbox, non sulle schede
  da ricollegare) e `StoreWishlistRow`: «in importazione…», l'errore col suo perché
  (`useWishlistErrorText`, un punto solo), o «Wishlist · N giochi» col link e «aggiornata X
  fa». Il badge «Signed in» di Steam sta nel posto sotto l'intestazione.
- **Xbox chiede il link della wishlist una volta** (`xbox-wishlist-dialog.tsx`): il
  cuore senza link salvato (`hasWishlistLink`) apre il dialogo, che controlla il link
  con `parseXboxWishlistLink` prima di mandarlo; «Cambia il link della wishlist» sta
  nel menu ⋯, e sotto l'errore `bad_link` della riga. Nintendo e Xbox numerano i
  passi con `WishlistStep`.
- **Gli eventi.** L'evento `wishlist` rilegge le liste e gli account. Sul `finished`
  `useLiveUpdates` rilegge gli account (saltando la cache) e dice l'esito con un avviso, **anche
  per gli aggiornamenti automatici**; se l'account risulta ancora «in importazione» è un tentativo
  che BullMQ riprova e non dice niente.

**Le playlist condivise** (`/shared/$token`, step 15d) sono **pubbliche**, sotto
`_app` e fuori da `_private`: le apre chiunque abbia il link, anche da anonimo,
con `noindex, nofollow`. Il server manda il nome e i giochi come li mostra il
catalogo, i filtri senza i tag e lo stato di _chi guarda_; il proprietario non
compare e nemmeno l'API lo restituisce. La pagina ha la paginazione e il
«per pagina» (multipli delle colonne, entro il tetto della rotta, 140, come
`/backlog`): chi apre non cerca né riordina. «Usa
questi filtri sul mio backlog» apre `/backlog` con `playlistSearch(query)`; da
anonimi porta all'accesso con `?next=` e torna qui. Chi condivide usa «Condividi…»
nel menu ⋯ (`ShareForm`): il dialogo dice cosa esce _prima_ di creare il link, e il
link sta in uno stato locale del modulo, non nel `shareToken` dell'elenco.

Sette cose che le schermate devono sapere, perché si scoprono solo a vederle:

- **un link che sembra un bottone è `ButtonLink`** (`apps/web/src/components`), non
  `<Button render={<Link />}>`: su un `styled()` di Tamagui un `render` con un
  componente passa al link le props di stile grezze, e il link esce nudo.
- **le view di Tamagui non si restringono** (`flex-shrink: 0`, come su React
  Native): un campo al 100% accanto a un bottone lo spinge fuori. Ci va `flex={1}`.
- **la config vuole le abbreviazioni**: `shrink`, non `flexShrink`; `grow`, non
  `flexGrow`. Le media query sono clausole come in Tailwind:
  `display="none md:flex"`.
- **`flex={1}` in una colonna ha base 0**, e dove l'altezza la decide il
  contenuto — una riga di griglia — Chrome la calcola da lì: schede alte pochi
  pixel. Per crescere senza schiacciare ci va `grow={1}`.
- **`flex={1}` in una fila che sotto una soglia diventa colonna** ha lo
  stesso problema: base 0, altezza zero, e il contenuto esce e copre ciò che
  viene dopo. Ci va `flexBasis: 'auto'` nella stessa media query che gira la
  fila.
- **una media query su un componente di `@repo/ui` si risolve a runtime**, e
  server e browser scrivono due classi diverse: l'idratazione non torna. Va su
  un `XStack` o `YStack` intorno, come fa il guscio.
- **Tailwind convive fino alla fine dello step 12**, sui `div` delle schermate e
  mai sui componenti di `@repo/ui`: gli stili di Tamagui stanno fuori da ogni
  layer, quelli di Tailwind 4 dentro, e vince sempre Tamagui. Una classe su un
  componente sparisce in silenzio.

**Il web è su TanStack Start**, deciso prima del 12b e fatto nel 12b: web e
mobile condividono i componenti, non le rotte, e il grosso del progetto —
`/backlog` e il guscio — su telefono è per forza un'altra schermata. Il conto e
le ragioni sono nel piano del 12a, il passaggio nel piano del 12b.

**Il guscio** è il layout `_app` (`apps/web/src/routes/_app.tsx`), che avvolge
tutte le rotte tranne accesso e registrazione: quelle stanno sotto `_guest`, a
pagina piena, con «Password dimenticata» e «Nuova password» (rilascio,
`plans/rilascio.md`). `_guest` porta al backlog chi è già dentro, tranne su
`/reset-password`: il link dell'email si apre anche dove si è entrati. Cose che
non si indovinano:

- **la registrazione non apre una sessione**: si entra dal link dell'email.
  Lo stesso link parte di nuovo a ogni accesso tentato con la password giusta.
- **tutti i link delle email arrivano a `/email-link`** (`_app.email-link.tsx`,
  pubblica: un link si apre anche dove non si è entrati), che legge `step`
  (`signup`, `change-confirmed`, `change-done`) ed `error`, che aggiunge
  Better Auth sul link scaduto. `step` lo scrive il web nell'URL di ritorno;
  quello del secondo link del cambio email lo riscrive il server
  (`packages/auth/src/email-links.ts`), perché Better Auth riusa l'URL del
  primo. Il reset della password ha le sue pagine e torna a `/login?reset=true`.
- **il CAPTCHA è `useCaptcha`** (`components/captcha.tsx`, Cloudflare
  Turnstile) su accesso, registrazione e recupero: il token va nelle
  `headers` della chiamata a Better Auth e vale una volta, quindi `reset()`
  dopo ogni invio. Senza `PUBLIC_TURNSTILE_SITE_KEY` non c'è, ed è così in
  sviluppo.
- **gli URL di ritorno sono assoluti** (`window.location.origin`): li apre
  l'API, che sta su un'altra origine, e li controlla con `trustedOrigins`.

`AppShell` è **una barra sola** e un footer, senza barra laterale. Il logo porta
sempre alla home. Da `md` il link Backlog è esplicito per chi è collegato;
Settings raccoglie tema e lingua per utenti e ospiti (`SettingsDropdown`).
L’avatar mantiene playlist, wishlist, account, librerie collegate, admin se
previsto e uscita. Da anonimi ci sono «Accedi» e «Registrati». Sotto `md`
navigazione e preferenze restano nel foglio dell’avatar o in `GuestSheet`.
La barra resta visibile, con un separatore: **in alto da `md` (72 px), in basso
sotto (56 px)**, dove arriva il pollice e i menu le si aprono sopra. La posizione la
sceglie il CSS, non JavaScript, come ogni forma del guscio: leggere la
larghezza darebbe un primo render sbagliato da correggere all'idratazione. Sul
telefono la pagina le lascia sotto la sua altezza (`BAR_HEIGHT`). `BackToTop` è la freccia che riporta in
cima: compare dopo un'altezza di finestra di scorrimento, sopra il dado. Tutti e
due stanno in un contenitore fisso del guscio, in basso a destra, che sul
telefono sta sopra la barra. Due pezzi che una pagina nuova
usa:

- **`Page`** (`apps/web/src/components`): `<main>`, larghezza massima,
  titolo, sottotitolo e azioni. Una pagina non scrive più il suo contenitore.
  `hero` sta sopra, larga quanto la finestra: è l'immagine del gioco.
- **`takeLinkClick`**: la regola dei modificatori (nuova scheda, tasto
  centrale) per ogni `<a href>` che naviga nell'app, `ButtonLink` compreso.

**La home** (`/`, 12e, rivista in `plans/revisione-web.md`) è il catalogo a fasce, **uguale per tutti**: da
loggati cambia solo l'etichetta dello stato sulle card dei giochi tuoi, e i
tuoi nascosti ci sono. Le fasce le sceglie il server (`games.home`,
`apps/api/src/services/home.ts`), comprese la rotazione del giorno e i tre
generi; la pagina le mostra nell'ordine in cui arrivano e non ne mostra una
vuota. I pezzi sono in `apps/web/components/home-band.tsx`. La riga che
scorre con le frecce è `ScrollRow` (`components/scroll-row.tsx`), la stessa
dei giochi legati nella pagina del gioco; nella home le frecce ci sono solo
da `md` (`arrowsFromMd`). Il voto sulle card, qui come nel backlog, è
`criticScore`, che **non è mai OpenCritic** (vedi
[apps/api/AGENTS.md](../api/AGENTS.md)).

Le `HomeCard` condivise con ricerca e liste hanno copertina a filo, superficie
`surface`, titolo con due righe riservate e metadati sotto; il voto è nella
riga dei metadati su una base distinta, con l’anno più discreto e una clessidra
per HLTB. Lo stato resta sulla copertina (`CornerLabel floating`, opaco e
staccato di 8 px dal bordo) e cuore/ranking conservano i
loro comandi. Le fasce usano 200 px, 160 sotto `sm`; con `fill` la card segue
la cella. Nel backlog la griglia usa un minimo di 176 px, che si riduce alla
metà del contenitore sui telefoni: la sonda e la griglia hanno sempre lo stesso
`GRID_TEMPLATE` e gap. Le card non hanno una scritta «Stato»: in fondo ci sono
solo il pulsante con l’icona e il menu ⋮, con i rispettivi nomi accessibili.

**Lo spazio banner** (`SiteBanner`, `components/site-banner.tsx`) sta nella home
da loggati e in `/backlog`, e mostra un banner alla volta. Quale e fino a quando
lo dice l'elenco in `lib/banners.ts`: un banner nuovo è una voce lì, con un id
mai usato, e il suo contenuto nello `switch` di `SiteBanner`. Le date sono
all'ora locale di chi guarda, e `until` è il primo giorno in cui non si vede più.
La X ricorda l'id nel `localStorage` (`banner-dismissed`): un id nuovo ricompare
anche a chi ha chiuso quello di prima. Il Wrapped di ogni anno è una voce sua.

**La ricerca globale** (12f) cerca nel catalogo intero, non nel backlog, in
tre blocchi: **«Nel tuo backlog»**, solo da loggati (`games.find` con
`inBacklog: true`, senza pagine, fino a 60); **«In Ludex»**, gli altri
(`games.find` con `inBacklog: false`, pubblica, con lo stato di chi guarda: le
due metà non si sovrappongono); e, **solo da loggati**, quelli IGDB che Ludex non ha ancora
(`games.findOnIgdb`, che consuma il rate limit delle nostre credenziali). Un
risultato IGDB diventa una riga di `games` **al clic** (`games.fromIgdb`), mai
mentre si cerca: le righe di `games` non si cancellano. I pezzi sono in
`components/game-search.tsx`; il campo con la tendina è `SearchField` di
`@repo/ui`. La tendina ha dieci posti: prima il tuo backlog, poi il resto di
Ludex, e IGDB riempie quelli che restano, chiesto dopo e solo se ne restano. In barra il
campo sta da `md`; sotto c'è un'icona che porta a `/search`, la pagina con tutti i risultati: griglia con la card della home, a
pagine da 30, testo e pagina nell'URL come il backlog. Su `/search` la barra non
ha il campo, perché la pagina ha il suo. La scrittura aspetta 300 ms prima di
chiedere: IGDB regge quattro richieste al secondo per tutto il server.

**La pagina del gioco** (`/games/$slug`, lo slug di `games`, vedi
[modello-dati](../../docs/modello-dati.md)) ha i suoi pezzi in
`apps/web/components/game-page.tsx`: la hero compatta (320 px desktop, minimo
240 su mobile), che `Page` mette sopra il contenitore a tutta larghezza,
la fascia personale con stato, voto al volo, numero di copie e ore giocate, la gallery,
durata e critica col dialog «Dettagli», il pannello copie/note/tag (una fonte
senza voto resta fra i voti, con «nessun voto» e il nome come link), la card «Links»
(`StoreLinks`): in cima il sito ufficiale, poi i negozi (`game.storeLinks`, un
link per negozio: il nostro da `storeGameUrl` in `@repo/contracts`, e dove manca
quello di IGDB), poi itch, App Store e Google Play, e Wikipedia in fondo
(`game.websites`); le file dei giochi legati. Il layout web è in
`components/game-page.css`: da `lg` (1024 px) due colonne, sul telefono un solo
DOM nell'ordine durata/critica → gallery/descrizione → copie/link → correlati,
dopo la fascia personale. Nessun controllo duplicato per le due larghezze.
Nella fascia il conteggio porta a `#game-copies`, con focus sulla sezione e
spazio per l'header. I possessi completi sono solo nel pannello Copie: nome
del negozio e piattaforma espliciti, account/abbonamento e dati per copia,
note/tag e azioni separati. I link hanno superfici cliccabili: sito ufficiale
in testa, negozi a due colonne (una sotto 360 px), Wikipedia in fondo.
Un gioco appena nato (id IGDB, dati non ancora arrivati, creato da
meno di 2 minuti) mostra lo skeleton con «Sto recuperando i dati da IGDB…» e
si rilegge ogni 5 secondi; oltre, la pagina com'è (`isEnriching`). **Le file dei
giochi legati** sono tre, «Gioco principale», «Altre versioni» e «Giochi simili»,
e dove va il padre lo decide il tipo (`splitRelated`, `lib/related-games.ts`):
di un'espansione o un DLC è il gioco principale, di un remake, un remaster,
un'edizione estesa o un port è la prima delle altre versioni. In «Altre versioni»
ogni copertina dice che versione è, con un badge (`showKind`). Lo stato usa
`CornerLabel floating compact`, con ellissi e testo completo al passaggio,
per le copertine da 104 px. Si aprono con la
regola della ricerca: in catalogo sono un link, fuori
catalogo da loggati un bottone che li crea (`useOpenIgdbHit`), da ospiti
niente; attenuati se non sono tuoi. **I badge** — generi e temi, il tipo, le
tue categorie e i tuoi tag, e le etichette di genere, prima di tutti e senza i generi IGDB con
lo stesso nome — portano a `/backlog` con quel criterio acceso
(`BadgeLink`, `useBacklogHref`): da loggati, e generi, temi e tipo solo se sono
fra le voci del pannello dei filtri, o il link aprirebbe una lista vuota.
Nelle card di `/backlog` restano semplici, perché stanno dentro il link della
card.

**La pagina account** (`/account`) è un layout, `_app.account.tsx`, con quattro
sezioni che sono rotte figlie: `profile`, `libraries`, `needs-attention`, `hidden`.
`/account` da solo rimanda al profilo (`replace`). Il menu è `AccountNav`: una
colonna da `md`, una riga che scorre sotto, un `YStack` solo che cambia
direzione col CSS. Cose che non si indovinano:

- **I numeri nel menu** (`useAccountCounts`) contano le voci da sistemare e i
  nascosti — questi ultimi sono **voci d'import più giochi nascosti dal backlog**,
  perché la sezione li mostra insieme. La query dedicata `imports.counts` non
  carica gli elenchi: i doppioni contano per prodotto. Zero non si scrive.
- **Il profilo** raggruppa dati personali, sicurezza (password e passkey), sessioni attive e
  gestione dati; l’eliminazione resta separata in fondo. Usa Better Auth dal client (`updateUser`, `changePassword`,
  `listSessions`, `revokeSession`, `revokeOtherSessions`), non oRPC: le chiavi
  di query sono a mano (`['auth', 'sessions']`). L'ora delle sessioni è quella
  dell'**accesso**, perché Better Auth aggiorna la sessione al più una volta al
  giorno. «Esporta» scarica un JSON preparato dal server
  (`accountData.export`, senza token), e «Cancella» chiama `authClient.deleteUser`
  **con la password**: il server la pretende, e rifiuta l'ultimo admin
  (`LAST_ADMIN`). Step 16, fatto.
- **Le passkey** si aggiungono con `addPasskey` di `@repo/auth/client`, non con
  quella di Better Auth: la password va nella prima chiamata, che il server
  controlla prima che il gestore salvi qualcosa. Reimpostare la password le
  toglie tutte. Le ragioni sono in [plans/passkey.md](../../plans/passkey.md).
- **Le librerie** sono una griglia `repeat(auto-fill, minmax(min(100%, 300px), 1fr))`, una
  scheda per **account** (due account Amazon sono due schede), due colonne
  nel contenuto desktop e una sul telefono. La scheda ha **sei
  posti fissi** — intestazione, login Steam, stato, wishlist, gesti, nota — su sei
  righe della griglia con `subgrid`: ogni posto è alto quanto il più alto della sua
  riga di schede, quindi stato, wishlist e ↻ stanno alla stessa altezza anche dove
  una scheda ha la wishlist e quella accanto no. Un posto vuoto c'è lo stesso, senza
  spazio sopra. `STORE_BRAND` è in `lib/store-brand.ts`.
  Il ↻ gira con `Spinner` mentre quell'account importa.
- **Gli scarti d'import hanno copertina e link al negozio**, e vengono dall'import:
  `unresolved_imports.image_url` e `store_page`, riscritti a ogni reimport (vedi
  [import-librerie](../../docs/import-librerie.md)). Su Steam la copertina la
  compone `storeCoverUrl` dall'appid, e vince quella che l'import scrive dove
  quell'indirizzo non c'è (i giochi nuovi). Un'immagine che non si carica prova
  `storeCoverFallbackUrl` (su Steam l'orizzontale, che hanno anche i giochi
  ritirati), poi cade sul riquadro con l'icona del negozio (`UnresolvedCover`), e
  l'icona accanto al nome è il link alla pagina dove un link c'è. Le righe già in
  tabella la prendono al prossimo import.
- **Da sistemare** ha due tab nell'URL (`?tab=duplicates`): «Non riconosciute»
  e «Possibili doppioni». `imports.reviewPage` filtra e pagina sul server:
  10 voci o prodotti iniziali per pagina, mai un gruppo spezzato. Una ricerca che trova
  una voce di un prodotto ne include l'intero gruppo non nascosto.
- **Nascosti** usa `imports.hiddenPage`: filtra, unisce giochi e voci di import,
  ordina per data e id e poi pagina. Nessun limite complessivo di 100 giochi.
  `?kind=dlc` sceglie il tab; senza `kind` si apre il primo con risultati.
  I giochi tornano al backlog, gli import ritornano fra i «da sistemare».
- **Le pagine delle due liste** sono nell'URL (`page`); cambiando tab, ricerca
  o negozio si torna a pagina 1. Il server corregge una pagina oltre l'ultima
  (anche dopo mutazioni), e la rotta aggiorna l'URL con `replace`. Conteggi
  filtrati indipendenti dal limite e ordine stabile in caso di nomi/date uguali.
  `AccountSectionHeader` e `AccountListFooter` sono condivisi dalle sezioni.
  Il footer usa `ListPagination`, comune anche a backlog, playlist, wishlist
  e liste condivise; compone pagine, selettore e riepilogo. Nell’account `size`
  offre 10/25/50/100 ed è conservato nell’URL, con reset alla prima pagina
  quando cambia. Le griglie mantengono i propri multipli e limiti.
- **Una barra di scorrimento non si ottiene con `overflow: scroll`**: su Windows
  disegna sempre i nastri grigi, anche quando non servono. Per una riga che scorre
  c'è `Tabs`, o `overflowX: 'auto'` con `scrollbarWidth: 'none'`.
- **Provarla con Playwright**: la pagina tiene aperta una connessione per gli
  eventi, quindi `networkidle` non scatta mai; si aspetta un selettore. L'accesso
  si fa con una `POST /api/auth/sign-in/email` dal contesto del browser: il cookie
  è per host e non per porta, quindi vale anche sul web. Un utente nuovo entra
  solo dopo il link di verifica, che si legge da Mailpit
  (`http://localhost:8035/api/v1/messages`).
- **Il cambio email** è un dialogo di `ProfileDetails`: due link, il primo
  all'indirizzo di adesso e il secondo a quello nuovo, tutti e due verso
  `/email-link`. Un indirizzo già di un altro account Better Auth lo accetta
  in silenzio (non dice chi è iscritto): l'avviso parte per email
  all'indirizzo di adesso, dall'hook in `packages/auth/src/index.ts`.
- **La scheda delle donazioni** (`SupportCard`) sta in fondo alla colonna
  della roadmap e sotto il menu dell'account, solo da `md`; come la voce del
  footer, c'è solo se `supportUrl` (`lib/credits.ts`) non è `null`. È nostra e
  non il widget della piattaforma, che porterebbe script e cookie di terzi.
- **Steam ha un corpo suo nel dialogo «Aggiungi libreria»** (`steam-link.tsx`): il
  login col QR sopra, il profilo sotto, e il nome facoltativo condiviso. Il QR è
  `steam-qr-panel.tsx`: lo chiede all'apertura e interroga `status` ogni due
  secondi, e **chiudere il pannello smette di chiedere**. La scheda dice se
  l'account ha il login (`hasLogin`) e il menu ha «Accedi con Steam» e «Togli il
  login». Un import fallito **non arriva alla schermata**, per questo il profilo
  privato si controlla al collegamento e l'avviso sta nel dialogo.
- **Xbox ha un corpo suo nel dialogo «Aggiungi libreria»** (9e,
  `xbox-link.tsx`): **prima le scelte, poi il codice**, perché il server le
  salva insieme al token. Le scelte sono `xbox-choices.tsx` — piattaforme, Game
  Pass e, sempre visibile, lo slider della soglia dei minuti —, lo
  stesso componente di «Impostazioni dell'import» (`xbox-settings-dialog.tsx`),
  che le riscrive **senza un login** e rilancia l'import. Il codice è
  `xbox-code-panel.tsx`, con la forma del QR di Steam: lo chiede all'apertura,
  interroga `status` ogni due secondi, e chiuderlo smette di chiedere. La scheda
  mostra fino a due piattaforme come badge, oltre il numero con i nomi nel
  suggerimento; la soglia si vede solo nelle impostazioni.
- **La soglia «conta come giocato»** (`plans/soglia-giocato.md`) sta nel
  collegamento di Steam, PSN, Nintendo ed EA (con una nota: EA dà i tempi dei
  soli giochi recenti), **prima** dei modi di accedere (come
  le scelte di Xbox), e nelle «Impostazioni dell'import» della scheda
  (`played-threshold-dialog.tsx`), che la salvano e la applicano subito senza
  rilanciare l'import. Casella e slider sono `played-threshold.tsx`, il cui
  slider usano anche le scelte di Xbox. Su un ricollegamento non si chiede:
  resta quella che c'è.
- **L'import da CSV** (10, `components/csv-import.tsx`) è un riquadro sotto le
  schede delle librerie, non una scheda: un file non è una libreria. Il dialogo
  ha tre passi — istruzioni e file, anteprima con le spunte
  (`csvImport.preview`, allargato oltre i 720), resoconto — e il tag del file lo
  compone il client (`lib/import-tag.ts`). Il CSV d'esempio sta in
  `public/ludex-import-example.csv`, e un test dell'API controlla che si legga.
- **EA si importa una volta sola** (9c, `isOneShotStore`): la sua scheda ha
  «Importa di nuovo» al posto del ↻, che apre il modulo del ricollegamento sulla
  stessa riga per incollare un token nuovo, e non ha l'interruttore «Auto».
  `accounts.sync` su EA risponde `BAD_REQUEST`.
- **Tailwind resta** in `store-link-form.tsx` e `unlink-account-dialog.tsx`: i
  dialoghi dell'account non sono ancora tutti riscritti.

**La sezione admin** (`/admin`, 11a) ha la cornice dell'account ma **fluida**
(`maxW="100%"`: le sezioni sono tabelle), e rimanda via chi non ha `role = 'admin'`: è comodità, la sicurezza vera la fa il
middleware `admin` sul server. Il link «Admin» sta nel menu dell'avatar, e
«Apri nell'admin» sulla pagina di ogni gioco, solo per gli admin. Sei
sezioni, rotte figlie: `missing`, `unresolved`, `reported`, `platforms`, `users`, `usage`, più la
scheda admin di un gioco, `/admin/games/$slug`. «Apri un gioco», la ricerca nel
catalogo, sta nell'intestazione. I pezzi stanno in `components/admin/`. Cose
che non si indovinano:

- **`AdminTable` usa TanStack Table v9** per colonne e righe e rende una
  tabella HTML. Le viste gestiscono filtri e paginazione via URL e API.
  I renderer delle celle conservano il focus quando le viste ricreano le
  definizioni delle colonne. Sotto la larghezza minima si scorre nel contenitore,
  anche da tastiera. `CellText` manda a capo anche gli ID lunghi.
- **Lo stato di una fonte è `StatusBadge`**, lo stesso verde/giallo/rosso nella
  scheda del gioco e nella lista dei dati mancanti. In «Found but empty» e
  «Fine as is» la lista **non ha bottoni**: non c'è niente da ritentare, e un id
  sbagliato si corregge dalla scheda del gioco. I bottoni di azione hanno
  l'icona (lucide, `@repo/ui/icons`); filtri e Annulla/Conferma no.
- **La ricerca IGDB è `IgdbPicker`**, una sezione e non un dialogo, che
  seleziona e non scrive: la conferma sta nel footer. `IgdbMatch` mette insieme
  picker e footer (`IgdbSelectionFooter`), con a fianco la voce di origine
  (`reference`): due colonne da 1024 px, una sotto, layout in
  `components/game-match.css`. La usano il dettaglio di uno scarto, il dialogo
  dell'account (`resolve-import-dialog.tsx`) e gli scarti della wishlist;
  `IgdbPickDialog` la avvolge per chi non ha una voce da mostrare. «Non è
  questo gioco» e «Segnala un errore» usano il picker da solo: il primo ha
  l'anteprima degli effetti prima della conferma, il secondo conferma con
  l'invio della segnalazione. La voce è `StoreEntryCard` (copertina
  ingrandibile, `CoverPreview`, nome del negozio, dettagli richiudibili con
  l'id copiabile, link); in «Segnala un errore» ce n'è una per copia spuntata,
  con l'id che `reports.myCopies` ricava dalla pagina del negozio, e la ricerca
  parte dal nome del negozio. Cambiare ricerca o filtro azzera la scelta.
- **«Inserisci id»** ha «Cerca», che usa il testo come nome sulla fonte, e
  «Salva ID» nel footer. Si salva un risultato scelto o un id/indirizzo
  incollato, solo dopo che `admin.sources.lookup` l'ha riconosciuto (un nome
  non passa); un id già di un altro gioco si salva lo stesso, con l'avviso.
  OpenCritic costa una delle 25 ricerche del giorno, e il dialogo lo dice
  prima.
- **«Piattaforme sbagliate»** (`/admin/platforms`, 9b,
  `platform-mismatches.tsx`) confronta le piattaforme importate con quelle su
  IGDB. La scheda «Eccezioni accettate» si apre con `?view=accepted` e consente
  di rimettere un caso in verifica. Il server usa `igdbPlatformNamer` per
  restituire gli stessi nomi nella lista, in `IgdbPicker` e nelle copie in
  testa a «Non è questo gioco».
- **«Utenti»** usa `q` e `page` nell’URL. La paginazione è lato server;
  una nuova ricerca riparte dalla prima pagina. Cambio ruolo e chiusura
  delle sessioni richiedono conferma dalla riga dell’account.
- **«Uso»** (`/admin/usage`, `plans/admin-uso.md`) apre gli indicatori
  principali e le viste Utenti e librerie, Catalogo e API e code. Le
  ultime due si salvano nell’URL con `view=catalog` e `view=operations`.
  I grafici Recharts (`DayBars`) usano i token del tema. I giorni sono UTC,
  come sul server. Quando Redis è indisponibile, gli altri indicatori
  rimangono consultabili.
- **Le copertine dei risultati di HLTB e Metacritic** arrivano dalla loro
  ricerca; quelle di OpenCritic no, e costerebbero il budget.

**Le pagine di servizio** — `/roadmap`, `/credits`, `/privacy`, `/terms` — stanno
sotto `_app` e sono pubbliche. Il loro link sta nel `Footer` di `app-shell.tsx`,
con la firma, e non nel menu. I dati dei crediti (servizi,
software, icone, indirizzo del sorgente, email di contatto) sono in
`lib/credits.ts`, e i testi di informativa e condizioni, in italiano e inglese,
in `lib/legal.ts`. **La roadmap** è una timeline sola (`_app.roadmap.tsx`): prima il futuro, poi il
fatto dal più recente. L'elenco è scritto a mano in `lib/roadmap.ts` — id, stato,
aree, mese — con i testi in `roadmap.items.<id>` nei due file dei messaggi. Il
colore è uno, il viola: gli stati si distinguono per come è riempito il pallino
e l'etichetta, mai per la tinta. **Segnalazioni e idee vanno alle issue di
GitHub** (`issuesUrl` in `lib/credits.ts`); la mail (`contactEmail`) resta solo
per informativa e condizioni, cioè per ciò che non può essere pubblico.
**I testi legali descrivono ciò che Ludex raccoglie davvero**:
cambiano le colonne di `user`, `session` o `store_accounts`, un cookie, un
fornitore, e va aggiornato il testo con la sua data. Un link che esce
dall'app è `ExternalLink`. Per OpenCritic vincolano anche le schermate, non solo
il worker: vedi [apps/api/AGENTS.md](../api/AGENTS.md).

Dall'identità, la parte che è del web:

- **`theme-color` sta nel `<head>` di `__root.tsx`** e non in `head()`: il
  router tiene una sola `meta` per `name`, e quella del tema chiaro spariva.

**Identità PileCue**: il Wordmark e la palette vengono da `@repo/ui`; i residui
Tailwind sono alias dei medesimi token in `src/globals.css`. Se dopo un cambio
agli styled condivisi l’estrattore conserva gli stili precedenti nei consumer,
riavviare il processo dev (il solo reload della pagina può non bastare).
I risultati della verifica sono in [docs/brand/pilecue/verification.md](../../docs/brand/pilecue/verification.md).

Il fallback 404 della radice usa `NotFoundPage`, con `AppShell`, `Page` e testi
IT/EN: un indirizzo inesistente deve conservare identità, tema e un link al catalogo.
Le tabelle admin hanno un punto di focus per scorrere con le frecce sul web stretto.
L’audit web completo è in [web-audit](../../docs/brand/pilecue/web-audit/README.md).
