# L'app mobile

**Stato: in corso dal 16/11/2026**, piano scritto il 22/10/2026. Anticipato
prima del 13 su decisione dell'utente (vedi
[ordine-sviluppo](../docs/ordine-sviluppo.md)): l'aspetto grafico c'è già, e
per decidere bastano i filtri del backlog. **Lo step 13** serve solo per «cosa
gioco adesso» (M3), che lo aspetta: le altre schermate non dipendono da lui.

## Cosa c'è oggi

- `apps/mobile` è uno scheletro: Expo SDK 57, una schermata con i quindici
  componenti di `@repo/ui` ([App.tsx](../apps/mobile/App.tsx)). Niente
  navigazione, niente login, niente API, niente `eas.json`.
- Il login è Better Auth col **cookie**
  ([client.ts](../packages/auth/src/client.ts)): React Native non ha un
  cookie jar affidabile.
- Il client oRPC del web ([orpc.ts](../apps/web/lib/orpc.ts)) conta su
  `credentials: 'include'`, che su React Native non basta.
- I testi stanno in `apps/web/messages/{it,en}.json`, con `use-intl`.
- **OpenCritic**: pubblicare su un App Store richiede il piano commerciale e
  il credito nella descrizione. Testo e dubbi aperti in
  [apps/api/CLAUDE.md](../apps/api/CLAUDE.md), sotto «Termini d'uso della
  chiave».

## I lotti

### M0 · Decisioni prima del codice — chiuso il 16/11/2026

1. **OpenCritic**: l'app mostra ciò che l'API restituisce, come il web
   (`SHOW_OPENCRITIC` sta sul server). Prima di pubblicare su uno store si
   decide se comprare il piano o spegnerlo. Da chiedere a OpenCritic in ogni
   caso: se F-Droid conta come «App Store».
2. **Distribuzione**: l'**APK dal nostro sito**, che non è un App
   Store. Poi, secondo la risposta di OpenCritic: F-Droid, Play Store,
   App Store (TestFlight prima). Costi: Apple Developer 99 $/anno, Google
   Play 25 $ una volta. F-Droid compila lui dal sorgente (niente EAS) e
   accetta solo dipendenze libere: niente Google Play Services, quindi niente
   push via FCM. Le dipendenze Expo di oggi sono libere.
   **iOS** si prova senza Mac e senza iPhone come si può; poi l'app la provano
   gli amici con l'iPhone. Se serve, si cerca un Mac.
3. **Le schermate della prima versione**: accesso e registrazione, backlog
   come lista a schede, pagina del gioco, playlist e wishlist; «cosa gioco
   adesso» arriva col 13 (M3). Restano sul web: admin, import CSV, crediti,
   roadmap, informativa e condizioni (queste come link al sito).

### M1 · Fondamenta

- **Build e API**: `eas.json`, e `EXPO_PUBLIC_API_URL` per l'indirizzo
  dell'API, dichiarata anche in `globalEnv` di `turbo.json`.
- **Navigazione con Expo Router**, bottom tab: Backlog · Playlist · Wishlist ·
  Account. L'assistente del 13 non è una tab (vedi M3). Wireframe in
  [mobile-m1.excalidraw](mobile-m1.excalidraw).
- **Login** col plugin `@better-auth/expo`: `expo()` sul server, `expoClient`
  con `expo-secure-store` sul client, lo schema dell'app nei
  `trustedOrigins`. È l'unico punto in cui il mobile tocca `packages/auth`.
- **oRPC**: un `RPCLink` che manda il cookie di `authClient.getCookie()`,
  più TanStack Query come sul web.
- **Testi**: `use-intl` anche qui, con **file di messaggi propri** in
  `apps/mobile`: le schermate sono diverse, e lo sono anche i testi.

**Stato di M1 (16/11/2026)**: scritto, da provare su un telefono.
Type-check, lint e bundle Android (`expo export`) passano, e i test dell'API
pure. Fatto: `eas.json` (`preview` per l'APK, `production`), le tre
`EXPO_PUBLIC_*` (API, sito, Turnstile), lo schema `pilecue` e gli id
`com.pilecue.app`, il plugin `expo()` sul server con `pilecue://` ed `exp://`
nei `trustedOrigins` (`exp://` solo in sviluppo dal 23/12/2026: in produzione
Expo Go non accede), accesso, registrazione, «controlla la posta», le
quattro tab (tre segnaposto) e Account. Lo scheletro con i componenti
(`App.tsx`) non c'è più: il banco del design system è Storybook.

Il 16/11 l'app è passata all'**SDK 58** (React Native 0.88, React 19.3 in
tutto il repo) e a Better Auth 1.7, che ha tolto il cast del plugin Expo.

**23/11/2026: il giro su Android funziona**, nell'emulatore e con la chiave
di prova di Turnstile: registrazione, link di verifica, accesso (la riga in
`session`, user agent `okhttp`) ed Esci, che la cancella. In sviluppo serve:

- nel `.env` `EXPO_PUBLIC_TURNSTILE_SITE_KEY` (senza, il widget non c'è ma
  il server chiede il CAPTCHA) ed `EXPO_PUBLIC_WEB_URL=http://localhost:8085`:
  con l'IP di WSL il `callbackURL` della registrazione non è fra i
  `trustedOrigins`;
- `adb reverse tcp:8085`, perché nell'emulatore `localhost` è il telefono:
  lo fa `pnpm dev`, che ora avvia anche Metro
  (`apps/mobile/scripts/adb-reverse.mjs`), se l'emulatore è già acceso;
- `--clear` a Metro dopo aver cambiato una `EXPO_PUBLIC_*`: vengono dal
  `.env` della radice, che Expo non sorveglia, e la cache tiene il valore
  vecchio.

**Turnstile nella WebView con la chiave vera funziona** (25/11/2026, con
l'APK della build nostra): Cloudflare accetta l'origine dichiarata con
`baseUrl`.

**EAS (23/11/2026)**: `eas init` fatto (progetto `pilecue/ludex`), la chiave
pubblica di Turnstile, ora in `apps/mobile/.env.production`. Il piano gratuito ha una coda lenta (la
prima build è rimasta in coda più di mezz'ora) e la firma la tiene Expo:
**EAS resta solo per le prove**, e per iOS finché non c'è un Mac (si decide
a M6). Le build che si distribuiscono le facciamo noi, che è anche la strada
di F-Droid.

#### Build Android nostra

**25/11/2026: la build gira**, in WSL, 14 minuti la prima volta. L'APK
(`versionCode` 1, `0.1.0`) è firmato con la nostra chiave (`apksigner`: `CN=PileCue`,
SHA-256 `b0f3300f…5facf4`) e nel bundle ci sono `https://pilecue.com` e la chiave vera
di Turnstile, nessun valore di sviluppo. Installato sull'emulatore, il giro
contro `pilecue.com` funziona (punto 7). Visto strada facendo:

- l'APK pesa 100 MB perché porta quattro ABI (arm64, armv7, x86, x86_64):
  per il sito (M6) va diviso per ABI o almeno tolte le due x86, che servono
  solo agli emulatori;
- `prebuild` avvisa che `userInterfaceStyle: automatic` su Android chiede
  `expo-system-ui`: senza, il tema scuro di sistema non arriva all'app.

1. **Strumenti in WSL**: il JDK (c'è il 21; React Native indica il 17, si
   prova col 21 e si scende solo se Gradle protesta) e gli Android
   command-line tools in `~/Android/Sdk`, con `ANDROID_HOME` nel profilo
   (`~/.bashrc`). Platform e build-tools li scarica Gradle alla prima build;
   l'NDK no, perché i command-line tools nuovi (la CLI `android`) non
   scrivono più le licenze e Gradle lo rifiuta: si installa a mano con
   `android sdk install "ndk;<versione>"`, quella che chiede l'errore.
2. **Il progetto nativo si genera, non si versiona**: `expo prebuild -p
android --clean` rigenera `apps/mobile/android/`, che va in `.gitignore`.
   Le modifiche native passano da `app.json` e dai config plugin, mai a mano
   in quella cartella.
3. **La chiave è nostra**: `keytool -genkeypair` in
   `~/.pilecue/pilecue-release.jks`, fuori dal repo, con una copia di
   sicurezza: persa la chiave, un APK nuovo non si installa sopra il vecchio.
   Percorso, alias e password in `~/.gradle/gradle.properties`. Un config
   plugin nostro (`apps/mobile/plugins/with-release-signing.js`) aggiunge al
   `build.gradle` generato la firma di release che legge quelle proprietà:
   senza, la release esce non firmata, e non si installa. La chiave di EAS
   non si usa, quindi l'APK di EAS non va distribuito.
4. **I valori di produzione** in `apps/mobile/.env.production`, versionato:
   sono URL e la chiave pubblica di Turnstile, niente di segreto. Expo lo
   legge da solo nella build di release; lo script di build non passa il
   `.env` della radice, i cui valori di sviluppo vincerebbero sul file. Da
   `eas.json` si tolgono gli `env`, così la fonte è una.
5. **La versione** sta in `app.json`, `MAJOR.MINOR.PATCH`, ed è l'unico
   numero da alzare: il `versionCode` lo ricava `app.config.ts`
   (`MAJOR·10000 + MINOR·100 + PATCH`, 0.1.0 → 100), perché un `versionCode`
   che non cresce non si installa come aggiornamento. Si alza a ogni APK
   distribuito, non a ogni build: PATCH per le correzioni, MINOR per un lotto
   (M2 sarà la 0.2.0), la 1.0.0 alla prima pubblicazione su uno store (M6).
   Ogni APK distribuito ha il suo tag git, `mobile-v<versione>`. In
   `eas.json` `appVersionSource` è `local`.
6. **Lo script**: `pnpm build:android` dalla radice, cioè `expo prebuild
-p android --clean` e poi `./gradlew assembleRelease` in `android/`. L'APK
   esce in `android/app/build/outputs/apk/release/`.
7. **Verifica**: `apksigner verify --print-certs` mostra la nostra chiave;
   l'APK si installa sull'emulatore con `adb install` e si rifà il giro
   (registrazione, link, accesso, Esci) contro `pilecue.com`, con Turnstile
   vero.

Dopo, non in questo lotto: la build nella CI di GitHub (i runner Ubuntu
hanno già JDK e SDK, ma la chiave andrebbe nei secret: sarebbe la prima
credenziale di firma su GitHub, da decidere) e l'APK sul sito (M6).

**Info (25/11/2026)**: in Account la riga «Info ›» apre una schermata con
la versione (`0.1.0 (100)`, da `expo-constants`) e i link a informativa e
condizioni, che da Account si sono spostati lì.

### M2 · Backlog e pagina del gioco

Lista a schede, filtri in un bottom sheet, voto al volo e stato.

**Struttura approvata il 25/11/2026** (wireframe Excalidraw in chat). Nessun
cambio all'API: bastano `backlog.list`, `filterOptions`, `setStatus`,
`update` e `games.bySlug`.

1. **Backlog**: conteggio, ricerca per nome, «Filtri (n)» e «Ordina»
   (aggiunti, nome, durata, voto, uscita, nei due versi). Una scheda per
   gioco: copertina, titolo, piattaforme e negozio, durata HLTB, stato come
   etichetta, voto. Scorrendo carica altri 50, niente pagine. Stati vuoto,
   caricamento ed errore come sul web.
2. **Filtri in un foglio dal basso**: stato, piattaforma, durata (cursore),
   negozio e abbonamento; «Azzera» e «Mostra n». Tag, voto, critica, anno,
   tipo e nascosti restano sul web. I filtri durano finché l'app è aperta.
3. **Pagina del gioco**, rifatta il 25/11 sui commenti (v2, «com'è il
   sito»): immagine che sfuma con la copertina sovrapposta, titolo, anno e
   tipo; fascia personale con stato e voto; HLTB in tre riquadri (storia,
   extra, 100%); tutti i voti della critica per fonte, col giudizio e il
   nome che porta alla fonte (OpenCritic lo vuole); le copie per intero
   (negozio, piattaforma, account, supporto, ore, ultima volta) con
   **Modifica**, **Nascondi** e **Rimuovi**; generi e temi; immagini;
   descrizione; altre versioni. **Modifica resta nell'app**: note, tag,
   categorie, copie (togliere e aggiungere).
4. **Voto al volo**: la pressione lunga su una scheda apre un piccolo
   foglio con stato e voto.

Fuori da M2: aggiungere un gioco, gioco a caso, salvare una playlist,
nascosti; wishlist e playlist sono M4.

**25/11/2026, componenti condivisi e tutti i filtri** (sui commenti alla v2:
«perché riscrivere la pagina quando quella del sito funziona»). I pezzi della
pagina del gioco stanno in `packages/ui/src/components/game-detail.tsx` e li
usano web e mobile: `DetailPanel`, `LinkRow`, `DurationTiles`,
`CriticScoreBadge`, `CriticScoreRow`, `CopyTile`, `RatingStars`. Prendono
testi e dati semplici; un link è `href` sul web e `onOpen` su native. Il web
ha perso le sue copie (`critic-score-badge.tsx`, `rating-stars.tsx`) ed è
rimasto uguale a vederlo. Il foglio dei filtri ha **tutti** i filtri del
pannello del web, nello stesso ordine, e l'ordinamento le sue nove voci.

**25/11/2026, scritto e guardato nell'emulatore** (tema chiaro e scuro).
Cose che il codice ha insegnato:

- **dentro un foglio di Tamagui su native non c'è il contesto di
  use-intl**: il foglio passa da un portale. I testi si calcolano fuori e
  arrivano come props (`useStatusLabels`, `useRatingLabels`);
- **Hermes non ha `Intl.PluralRules`**: niente plurali ICU nei messaggi del
  mobile, due chiavi (`countOne`, `countOther`);
- **il tasto indietro di Android non chiude un foglio**: lo fa
  `useBackToClose`, o esce dalla schermata col foglio aperto;
- **`fill="currentColor"` non riempie un'icona su native**: il colore va
  letto dal tema;
- **`SelectTrigger` è alto 32 anche su native**, mentre `Button` e `Input`
  sono 44: nel mobile gli si passa l'altezza. Da correggere in
  `packages/ui`, ma quella modifica fa partire un deploy;
- l'URL delle copertine IGDB è copiato in `apps/mobile/lib/game-format.ts`:
  il mobile non importa il web.

### M3 · «Cosa gioco adesso»

La chat dell'assistente del 13, che porta a una vista filtrata del backlog.
Dove sta il suo ingresso (un pulsante o un campo nel Backlog) si decide qui.
Aspetta il 13.

### M4 · Playlist e wishlist

Le stesse del web. **Struttura approvata il 25/11/2026** (wireframe in
chat), in due PR: **M4a Playlist**, poi **M4b Wishlist**. Nessun cambio
all'API.

1. **Tab Playlist**: «Nuova playlist» (scelta a mano), poi «Scelte a mano»
   e «Filtri salvati» a fasce: nome, numero, copertine che scorrono con lo
   stato sopra, come le card del sito.
2. **Playlist aperta**: ricerca e ordine, le schede del Backlog con la
   pressione lunga (stato e voto; nelle scelte a mano anche sposta su/giù e
   togli, col numero davanti). «Aggiungi giochi» nelle scelte a mano. Menu
   ⋯: rinomina, condividi (il foglio del telefono), elimina; a filtro anche
   «Modifica filtri», che apre il Backlog con quei filtri.
3. **Tab Wishlist**: «Nuova lista», «Le mie liste» e «Dai negozi» a fasce.
4. **Lista aperta**: «Ce l'ho» (chiede la piattaforma) e «Togli»; quelle
   dai negozi senza «Togli» e con «Aggiorna wishlist», le voci da
   sistemare sul sito.
5. **Pagina del gioco**: «Aggiungi a playlist» con le spunte; il cuore
   della wishlist per i giochi non tuoi. **Backlog**: «Salva come
   playlist» in fondo ai filtri.

Come in M2, ciò che serve a web e mobile va in `packages/ui`: la card con
copertina delle fasce e la fascia che scorre. Il trascinamento per
riordinare resta fuori: sul telefono «sposta su/giù».

**M4a Playlist, 26/11/2026: scritto e provato nell'emulatore** (chiaro e
scuro): fasce, playlist a filtro e scelta a mano, menu ⋯ («Modifica filtri»,
elimina; rinomina e condividi scritti ma non provati per non toccare le
playlist vere), sposta e togli, «Aggiungi giochi», «Salva come playlist»,
«Aggiungi a playlist». La card con copertina è `CoverCard` in `packages/ui`,
usata anche dalla home del web (rimasta uguale). Cose che l'emulatore ha
insegnato:

- **un campo di testo dentro uno `Sheet` di Tamagui non regge la tastiera
  su Android**: il foglio si chiudeva e il testo finiva nel campo sotto. Il
  nome si scrive in un `Modal` di React Native (`NameSheet`), che mette lui
  il fuoco al campo (`onShow`): `autoFocus` lì non arriva;
- **un foglio lasciato aperto restava a galla sopra le altre schermate**:
  sta in un portale. Ogni schermata chiude i suoi lasciandola
  (`useCloseOnBlur`);
- **«Modifica filtri» usa `router.dismissTo('/backlog')`**: con `navigate`
  la playlist restava aperta sotto, e «indietro» ci tornava;
- lo stato dei filtri sta alla radice (`BacklogViewProvider` in
  `app/_layout.tsx`), perché la playlist, fuori dalle tab, ci scrive.

**M4b Wishlist, 26/11/2026: scritto e provato nell'emulatore** (scuro;
le card e le fasce sono quelle di M4a, già viste in chiaro): tab a fasce con
«Le mie liste» e «Dai negozi» (icona del negozio, «N da sistemare»), lista
aperta con «Ce l'ho» e «Togli» (le liste di negozio senza «Togli»), il
pannello «Wishlist» nella pagina di un gioco che non hai. «Ce l'ho» è un
foglio a sole scelte (piattaforme tue prima, le altre a richiesta; negozio e
supporto facoltativi): niente campi di testo, per la tastiera. Non provati:
la conferma di «Ce l'ho», «Togli», rinomina ed elimina, per non toccare le
liste vere, e **«Aggiorna wishlist»**, che su Steam farebbe una richiesta al
negozio (l'account è fermo dal 05/10, lotto 9f).

**M4 chiuso il 03/12/2026**: l'utente l'ha detto pronto.

**Dopo M4: la barra in basso sempre visibile** (chiesto il 26/11/2026,
**chiuso il 03/12/2026**: l'utente l'ha detto pronto; PR #173). Spariva su
pagina del gioco, Modifica, playlist aperte e Info, che stavano nella pila
della radice, sopra le tab. Il piano:

- ogni tab ha la sua pila: i gruppi `(tabs)/(backlog)`, `(playlist)`,
  `(wishlist)`, `(account)`, ciascuno con un suo `Stack`;
- pagina del gioco e Modifica condivise fra le tab con i percorsi condivisi
  di Expo Router (`(backlog,playlist,wishlist)/games/[slug]`): aperto dalle
  Playlist, il gioco resta nella tab Playlist e «indietro» torna lì;
- playlist aperte e «Aggiungi giochi» nella tab Playlist, Info in Account;
- toccare la tab in cui si è torna alla sua prima schermata (da verificare);
- Modifica da modale a schermata normale, così anche lì la barra resta;
- «Modifica filtri» resta com'è: porta alla tab Backlog con quei filtri.

Gli indirizzi (`/games/[slug]`, `/playlist/[id]`…) non cambiano.

**03/12/2026: scritto e provato nell'emulatore** (scuro, e chiaro su Info e
pagina del gioco). Backlog, Playlist e Wishlist condividono un layout solo,
`app/(tabs)/(backlog,playlist,wishlist)/_layout.tsx`, che fa da pila a
ciascuna; Account ha il suo. La barra resta su pagina del gioco, Modifica,
playlist e liste aperte, «Aggiungi giochi» e Info; il gioco si apre nella tab
da cui lo apri, senza cambiare i `router.push` (Expo Router sceglie la rotta
del gruppo in cui sei); toccare la tab attiva torna alla prima schermata; con
la tastiera aperta la barra si nasconde. «Modifica filtri» è ora
`router.navigate('/backlog')`: `dismissTo` cerca nella pila in cui sei, e
`/backlog` non c'è più. Cose che l'emulatore ha insegnato:

- **ogni pila va ancorata alla sua prima schermata**
  (`unstable_settings.anchor`): senza, la tab Account apriva Info. Nel
  layout condiviso l'ancora è per gruppo, col nome senza parentesi
  (`backlog: { anchor: 'backlog' }`);
- **il layout condiviso dichiara solo la prima schermata della sua tab**,
  dal `segment` che riceve: dichiarare le altre due fa avvisare Expo Router
  che non esistono.

**03/12/2026, commento dall'uso**: lasciato il Backlog con un gioco aperto,
ci si tornava sul gioco e non sulla lista. **Ogni tab che si lascia torna
alla sua prima schermata** (deciso con l'utente: tutte le tab, non solo il
Backlog); la prima schermata resta montata, quindi scorrimento e filtri
restano. `popToTopOnBlur` della barra non funziona qui: cerca la pila della
tab in `route.state`, che Expo Router 58 non riempie. Lo fa un `tabPress`
in `app/(tabs)/_layout.tsx` con `router.dismissAll()`, mentre la tab che si
lascia è ancora quella attiva; «Modifica filtri», che lascia la tab Playlist
senza toccare la barra, chiama `dismissAll` prima di `navigate`. Provato
nell'emulatore su Backlog, Playlist e «Modifica filtri».

#### Prima di M5: le cose aperte — chiuso il 03/12/2026 (PR #174)

Deciso il 03/12/2026: prima di M5 si chiudono le cose rimaste aperte,
tranne l'APK e la build. L'APK finale si fa a M5 pronto; la build su GitHub
si analizza in M6.

- **`SelectTrigger` alto 44 su native**, in `packages/ui/src/components/select.tsx`
  (32 sul web, invariato). Tolti i `height={44} minH={44}` che lo forzavano in
  Backlog, Modifica, playlist e lista dei desideri. Tocca `packages/ui`, ma
  sul web non cambia niente (anche il ghost del Button è diverso solo su
  native): nessuna build Chromatic, che le storie le fotografa nel browser.
- **`expo-system-ui`** aggiunto: rende il colore di sfondo del tema anche
  sotto la vista React. In Expo Go non si vede: **si verifica sull'APK di M5**.
- **Azioni mai provate**, provate nell'emulatore sul DB di sviluppo con
  oggetti usa e getta «Prova», poi cancellati:
  - playlist: crea, rinomina, condividi (il foglio si apre col link
    `/shared/`), elimina con conferma;
  - lista dei desideri: crea, aggiungi un gioco dalla pagina del gioco,
    «Ce l'ho» (va nel backlog con la copia e lascia la lista), «Togli»,
    rinomina, elimina;
  - pagina del gioco: «Nascondi» e «Mostra», «Rimuovi» con conferma;
  - «Aggiorna wishlist» esclusa: chiede a Steam, e l'account è fermo dal 05/10.
- **Due guasti trovati e corretti**:
  - **i bottoni `ghost` con un'etichetta non rispondevano su native**
    («Togli», «Altre piattaforme…», «Nascondi»): il colore del testo che
    cambia alla pressione fa perdere l'`onPress`. Ora su native il testo resta
    fisso e il ritorno lo dà lo sfondo; il web non cambia. I ghost di sola
    icona funzionavano già;
  - **eliminare una lista dei desideri lasciava la pagina aperta per
    secondi**: l'aggiornamento ricaricava anche la lista appena eliminata, e i
    tentativi ripetuti sull'errore ritardavano il ritorno. Ora si aggiorna
    solo l'elenco, come per le playlist.
- **Link diretto a un gioco a progetto chiuso**: si apre il gioco con la
  barra, nella tab Backlog, e «indietro» porta alla lista. Con Expo Go del
  tutto chiuso l'intent atterra sulla home del telefono (limite di Expo Go):
  la prova vera a freddo è sull'APK di M5.

### M5 · Collegare i negozi con la WebView

Quello che il mobile sblocca ([negozi](../docs/negozi.md), in apertura): la
WebView legge da sola l'URL su cui si atterra e lo passa alla mutazione che
c'è già, senza copia-incolla. Da **misurare negozio per negozio**, e ogni
prova su un account vero si annuncia prima.

**Piano approvato il 03/12/2026**, branch `feat/mobile-m5`. **Rivisto il
04/12/2026** dopo il primo wireframe: dentro anche Steam e Xbox, il nome
dell'account e «Rinomina».

**Perché la WebView e non il sito**: dopo il login il negozio non torna né al
sito né all'app. Il `redirect_uri` è quello del client ufficiale, e uno nostro
è rifiutato (misurato: GOG `redirect_uri_mismatch`). Sul web per questo si
incolla; sul telefono copiare l'URL dalla barra, un link `npf…://` o un JSON
dalla pagina è scomodo o impossibile. La WebView è l'unico modo di leggerlo
senza farlo copiare.

**L'API non cambia.** `accounts.loginUrl` rende l'indirizzo da aprire,
`accounts.link` prende «quello che hai sotto mano», e i parser del server
accettano già sia l'URL di atterraggio sia il JSON della pagina
(`parseGogAuthCode`, `parseNpsso`, `parseEaToken`…). La WebView porta lo
stesso valore che sul web l'utente incolla. `react-native-webview` c'è già
(il captcha). Steam e Xbox usano le procedure che usa il sito
(`steamLogin.token`, `xboxLogin.start`/`status`), e `accounts.rename` c'è.

Cosa prende l'app, negozio per negozio:

| Negozio  | Cosa prende                                                                                           |
| -------- | ----------------------------------------------------------------------------------------------------- |
| GOG      | l'indirizzo di atterraggio, `embed.gog.com/on_login_success?…`                                        |
| Amazon   | l'indirizzo di atterraggio, col codice                                                                |
| Nintendo | il link `npf…://auth#session_token_code=…`: la WebView lo ferma, niente clic destro                   |
| Epic     | il JSON che la pagina mostra                                                                          |
| EA       | il JSON di `accounts.ea.com/connect/auth`, dopo il login su ea.com                                    |
| PSN      | il JSON di `ssocookie`, dopo il login su playstation.com                                              |
| Steam    | il profilo da un campo (`link`), o il JSON di `ajaxgetasyncconfig` dopo il login (`steamLogin.token`) |
| Xbox     | niente WebView: il codice di `xboxLogin.start`, confermato su microsoft.com/link nel browser          |

Il QR di Steam su mobile non serve: andrebbe inquadrato con l'app Steam dello
stesso telefono.

I passi:

1. **Wireframe prima del codice** (Excalidraw): Account, Librerie, la scelta
   del negozio, la WebView coi suoi stati, Steam e Xbox.
   [mobile-m5.excalidraw](mobile-m5.excalidraw) (si apre trascinandolo su
   excalidraw.com), anche in [PNG](mobile-m5.png).
2. **Librerie**: la schermata nell'Account, con le schede degli account,
   «Aggiorna», «Ricollega», «Rinomina» (il foglio del nome delle playlist) e
   «Gestisci sul sito».
3. **La WebView del collegamento**: apre `loginUrl`, riconosce l'atterraggio,
   chiama `link`. Se qualcosa non va dice cosa fare («entra prima su
   ea.com»); se va, torna a Librerie con l'import già partito.
4. **I negozi uno alla volta**: GOG, Amazon, Nintendo (leggono l'indirizzo),
   poi Epic, EA, PSN, Steam col token (leggono la pagina), Steam col profilo
   e Xbox col codice. **Ogni prova è un login vero su un account
   dell'utente: si annuncia e si fa insieme.** Da misurare se il login
   accetta una WebView: Google la rifiuta sempre («Entra con Google» su Epic
   non funzionerà), Sony ed EA potrebbero chiedere un captcha. Su Steam una
   prova sola, poi si aspetta (vedi i blocchi del 9f). Un negozio che non
   passa resta sul sito, con un link, e si scrive qui.
5. **L'APK finale**, su un build di release: i login nella WebView,
   `expo-system-ui` e il link diretto a freddo (vedi «Prima di M5»).

**04/12/2026, passi 2 e 3 scritti e guardati nell'emulatore** (Librerie,
scelta del negozio, WebView, Steam, Xbox; chiaro e scuro), senza login veri:
la WebView di GOG si apre sul suo login, la scelta Xbox si ferma prima di
«Ottieni il codice». L'emulatore ha insegnato che **Hermes non ha
`Intl.PluralRules` né `Intl.RelativeTimeFormat`**: un `plural` di ICU esce
come chiave e `relativeTime` come data grezza. Quindi il numero di account
sceglie la forma in codice (tre chiavi) e l'ultimo aggiornamento è una data
assoluta («Aggiornato il 3 dic 2026, 13:03»). L'`IntlProvider` ora riceve il
fuso del telefono, senza il quale use-intl avvisa a ogni data. La lettura negozio per negozio sta in
`apps/mobile/lib/store-login.ts`: gli indirizzi dei login di EA, PSN e Steam
e il momento in cui il login è «finito» sono ipotesi da misurare al passo 4.
Due differenze dal wireframe:

- «Ricollega» compare solo su un account da ricollegare, come sul web; EA
  ha «Reimporta» (la WebView di nuovo) al posto di «Aggiorna»;
- Xbox: niente «Copia» accanto al codice, che vorrebbe `expo-clipboard`, una
  dipendenza nuova da approvare. Il codice si legge e si scrive a mano
  (aggiunto il 15/12, vedi sotto).

**Passo 4, login veri** (uno alla volta, in Expo Go sull'emulatore):

- **GOG, 04/12/2026: funziona.** Ricollegato l'account già presente: la
  WebView ha fermato `on_login_success?code=`, il server ha aggiornato la
  stessa riga (token nuovo, nome tenuto, nessun doppione) e accodato
  l'import, finito in un minuto (451 in libreria, 438 risolti, 13 da
  sistemare come prima). La scheda è passata da sola da «Importazione in
  corso» alla data nuova.
- **Amazon, 04/12/2026: funziona.** La WebView ha fermato
  `openid.oa2.authorization_code=` col serial giusto (lo `state`). L'account
  @yahoo.it era stato scollegato prima della prova, quindi il collegamento ha
  creato una riga nuova con lo stesso id Amazon: import di 99 giochi, e i 56
  che esistevano solo su quell'account sono tornati nel backlog.
- **Nintendo, 04/12/2026: funziona.** Dopo «Select this account» la
  WebView ha fermato `npf…://auth#session_token_code=` prima che Android
  provasse ad aprirlo (`originWhitelist` a `*`, poi `onShouldStartLoadWithRequest`
  che rende `false`). Stessa riga di ottobre aggiornata; import di 45 giochi
  (16 digitali, 29 fisici), 35 risolti, 10 da sistemare.
- **Epic, 04/12/2026: funziona.** È il primo negozio che legge la pagina:
  dopo il login la WebView apre `id/api/redirect`, il testo iniettato ha
  l'`authorizationCode` e parte una sola volta. Stessa riga di ottobre
  aggiornata (credenziali fino al 06/12); import in un paio di minuti, per i
  79 cercati per nome: 769 in libreria, 690 risolti, 79 da sistemare.
- **EA, 04/12/2026: funziona, al secondo giro.** Il primo login non è
  arrivato al server (nessuna chiamata nel log) e la WebView è tornata a
  «Sign in»; riprovando, `connect/auth` ha dato l'`access_token`, stessa
  riga di ottobre aggiornata e import di 44 giochi, 41 risolti, 3 da
  sistemare. Rifatto da zero (dati di Expo Go cancellati, quindi senza
  sessione EA nella WebView): login, token, un solo import. Il primo
  fallimento non si è ripetuto. Gli import doppi del log erano collegamenti
  diversi: in Redis ogni job EA ha il suo orario.
- **PSN, 04/12/2026: corretto l'avvio, login da provare su un telefono.**
  Senza sessione Sony la WebView si arrendeva subito: il login apriva
  `my.account.sony.com/`, che è un 404, e la regola lo prendeva per «login
  fatto». Ora parte da `/central/management/`, che porta a
  `/sonyacct/signin/`, e la schermata torna su `ssocookie` solo dopo aver
  visto una pagina di login. Il login di Sony però si ferma dopo l'email
  («The connection to the server timed out») anche in Chrome
  sull'emulatore: non è l'app. Da rifare sull'APK, al passo 5.
- **PSN, 09/12/2026: fuori dalla WebView, col copia e incolla.** Superato il
  15/12: PSN si collega sul sito (vedi «APK sul telefono, 15/12/2026»), e
  `link/psn.tsx` è stato tolto. Sull'APK
  la passkey non parte: Proton Pass riempie l'email (un campo normale) ma
  non la passkey, che in una WebView Android non arriva al password manager
  per un sito altrui, e Sony ripiega sul QR. Con la password Sony manda un
  link via email, che si apre nell'app della posta e verifica la sua
  sessione, non la nostra. Ora `link/psn.tsx` fa tre passi: il login di Sony
  in una scheda del browser vero (`expo-web-browser`), la pagina `ssocookie`
  nella stessa scheda, e il testo copiato incollato in un campo. Il server
  non cambia: `accounts.link` accetta già il JSON o il solo npsso. L'app
  controlla il testo prima di mandarlo, perché un npsso mancante dal server
  torna come errore generico. **Da provare** sull'APK con la passkey.
- **Steam, 04/12/2026: il token nella WebView non va, passato al QR, che
  funziona.** Senza sessione `ajaxgetasyncconfig` fa un 302 alla home di
  Steam: la schermata non portava al login e, dopo, non ricaricava la pagina
  perché l'indirizzo era quello di partenza (corretto: cambiare pagina
  ricarica sempre, al login si va una volta, alla pagina del valore si torna
  una volta dopo aver visto il login; vale per EA e PSN). Ma dentro la
  WebView, da entrati, quell'indirizzo è la pagina HTML dei punti, anche con
  lo user agent desktop e anche letto con una `fetch`: il token non arriva.
  Quindi la famiglia passa dal QR del server (`steamLogin.start`/`status`,
  `link/steam-login.tsx`): «Apri nell'app Steam» apre `qrUrl`, sotto il QR
  da inquadrare con un altro telefono. Provato inquadrando dal telefono:
  sanvisimo (804 giochi, famiglia 279 copie) e sanvitest collegati.
  «Apri nell'app Steam» è da provare sull'APK, al passo 5. Tornando su
  Librerie le date erano ancora le vecchie, giuste riaprendo la schermata.
  Causa probabile, corretta il 09/12: il server segnava `done` prima di
  accodare l'import, e il client che rileggeva gli account in quell'istante
  non li trovava `syncing` e non aspettava la fine. Ora `done` arriva dopo
  l'accodamento, in `steam-login.ts` e `xbox-login.ts`. Da riprovare col
  login Steam al passo 5.
- **Steam sul telefono, 09/12/2026: password al posto del QR.** Sull'APK
  «Apri nell'app Steam» apre l'app su Steam Guard e non fa nulla: Steam
  approva un QR solo inquadrandolo, e il QR sullo stesso telefono non si
  inquadra. Provato il login con nome utente e password
  (`steam:password-probe`, su sanvitest, dalla rete di casa): Steam chiede
  l'approvazione nell'app o il codice, e i cookie della famiglia arrivano come
  col QR. Scelto quello: `link/steam-login.tsx` è un modulo (nome, password,
  poi approvazione o codice), il server ha `steamLogin.password` e
  `steamLogin.code`, il QR resta sul sito. La password non si salva.
  Provato lo stesso giorno sull'emulatore, col server di sviluppo: sanvitest
  collegato, import finito, e Librerie al ritorno aveva già la data nuova (la
  correzione di `done` regge). Dal server di produzione, con l'APK dopo il
  merge della PR #177: funziona, e Steam mostra nell'app il controllo
  dell'accesso insolito, come per il QR del sito. Quindi la nota su Amsterdam
  sta ora nella schermata d'attesa, dove il controllo compare, e non più sotto
  il modulo; e «Preferisci il codice QR?» ha il link al sito. Riprovato
  dall'utente il 15/12/2026 sull'APK col server di produzione: funziona.
- **Xbox, 04/12/2026: funziona.** Scelte, «Ottieni il codice», conferma su
  microsoft.com/link: stessa riga aggiornata e import di 128 giochi, 102
  risolti, 15 da sistemare. Commento dell'utente: **i toast si leggono poco
  e male**, da sistemare in questo lotto.
- **Toast, 04/12/2026: sistemati.** Erano testo nudo: `@tamagui/toast` 3 è
  solo il comportamento, e la pelle di `tamagui` ha i colori della v6. Ora
  `Toaster` (`packages/ui`) disegna una scheda sua (fondo `surface`, bordo,
  icona per tipo) e accetta `offset`; su mobile sta sopra la barra delle
  schede, a area sicura + 49 + 12. Guardati sull'emulatore e nella storia
  in Chromium, chiaro e scuro, telefono e desktop.
- **APK sul telefono, 15/12/2026** (provato dall'utente, server di
  produzione): Steam, Epic, GOG e Amazon funzionano. **PSN no**: il login di
  Sony nella WebView non arriva in fondo. Dal browser del telefono invece il
  collegamento sul sito va tutto, tranne che al passo 1 mancava il link al
  login di Sony. Quindi **PSN ed EA passano dal sito** (`isWebStore` in
  `lib/store-login.ts`): nella scelta del negozio, in «Ricollega» e in
  «Reimporta» aprono `/account/libraries` nel browser, con l'icona del link
  esterno. EA nella WebView funzionava, ma aveva lo stesso giro (prima il
  login, poi la pagina del token) ed è andato al sito con PSN. Sul web il passo
  1 di tutti e due ha ora il pulsante del login (`signIn` in
  `apps/web/lib/link-guide.ts`), e il segnaposto del campo di Epic, PSN ed
  EA, che usciva come chiave grezza (le graffe del JSON lette come ICU), si
  legge con `raw`. Nella WebView resta la sola lettura della
  pagina di Epic: il giro «login e ritorno alla pagina» serviva solo a loro ed
  è stato tolto.
- **Xbox, 15/12/2026: il codice si copia.** Sul telefono il browser copre la
  schermata col codice, e per leggerlo bisognava chiuderlo e tornare indietro.
  Il pulsante ora copia il codice (`expo-clipboard`, approvato) e apre
  microsoft.com/link, dove si incolla. Provato sull'emulatore il 15/12: il
  codice incollato su Microsoft è quello dell'app. Resta da provare sull'APK
  la conferma vera.
- **Emulatore, 15/12/2026.** EA e PSN aprono il sito, «Entra su PlayStation»
  porta al login di Sony. Due cose viste:
  - **dopo l'accesso al sito si finiva sul backlog**, non su Librerie: il
    login navigava prima che Better Auth rileggesse la sessione (lo fa 10 ms
    dopo), la cornice dell'account la trovava vuota e rimandava al login, e
    `_guest` portava al backlog. Ora il login aspetta `refetch()` della
    sessione. Far rispettare `next` a `_guest` era l'altra strada, scartata:
    con un cookie scaduto avrebbe fatto un giro infinito fra account e login.
  - **in Expo Go, chiudendo il browser si torna alla home di Expo Go** e non
    all'app, anche con «Gestisci sul sito». Da guardare sull'APK.

Scelte fatte:

- **Librerie ridotta**: scollega, soglia «giocato», aggiornamento automatico,
  impostazioni Xbox e wishlist dei negozi restano sul sito, dietro «Gestisci
  sul sito». Su mobile si vede lo stato, si aggiorna, si collega, si
  ricollega e si rinomina.
- **Il nome**, facoltativo, si scrive prima di collegare e va in `label`.
- **La soglia «giocato»** parte spenta per i negozi che la usano, come sul
  web se non la si tocca; su Xbox si sceglie insieme alle piattaforme e al
  Game Pass, come sul sito (60 minuti di partenza).
- **Steam**: il profilo, o nome utente e password; il QR resta sul sito.
- **PSN ed EA**: sul sito, nel browser del telefono.
- **Roadmap invariata**: la voce «mobile» è già «in corso».

### M6 · Pubblicazione

Secondo M0.2: build, scheda dello store, privacy label, credito a OpenCritic
se l'app mostra i suoi dati.

## Metodo

Ogni schermata come dice il CLAUDE.md: proposta e wireframe Excalidraw
approvato, poi il codice.

## Fuori da questo piano

Notifiche push (per esempio `needs_reauth`), offline, widget. Si valutano
dopo la prima versione.
