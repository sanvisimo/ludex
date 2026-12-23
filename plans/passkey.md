# Passkey sul web

**Stato: fatto** (23/12/2026), da rilasciare. Accesso con passkey, in più rispetto alla
password e mai al suo posto. Il mobile è un lotto a parte.

## Cosa vede l'utente

- **Login**: «Accedi con una passkey» sotto il pulsante di sempre. L'email non
  serve.
- **Profilo**: due blocchi. «Sicurezza» con password e passkey, «Sessioni
  attive» con i dispositivi: insieme in una scheda sola avevano tutti lo stesso
  peso. Ogni passkey ha un menu con Rinomina e Rimuovi. Senza un nome scelto
  vale quello del gestore, se si fa riconoscere (`aaguid`); Apple non lo dice,
  e resta «Passkey».
- **«Aggiungi»** chiede la password attuale, poi passa al browser.

## Le decisioni

- **La password per aggiungerne una.** Con `freshAge: 0` una sessione rubata
  potrebbe registrare una passkey e restare dentro. La controlla un hook su
  `/passkey/generate-register-options`, con il limite dell'accesso (3 ogni 10
  secondi). Viaggia in un'intestazione: la chiamata è una GET, e nell'URL
  finirebbe nei log.
- **Impronta, volto o PIN obbligatori** (`userVerification: required`): il
  plugin di suo li chiede solo se ci sono.
- **Un'email quando se ne aggiunge una**, in italiano e in inglese.
- **Reimpostare la password toglie le passkey**, come già chiude le sessioni.
  Chi le usava deve riaggiungerle.
- **Un account sospeso** resta fuori: il blocco del plugin `admin` scatta alla
  creazione della sessione, comunque si entri.
- Niente CAPTCHA sull'accesso con passkey: non c'è una password da indovinare.

## Da sapere

- Una passkey vale per il dominio su cui è nata: quelle create su `localhost`
  non funzionano su `pilecue.com`.
- `better-auth` e `@better-auth/expo` passano alla 1.7.31, il minimo chiesto da
  `@better-auth/passkey`.
- La CLI di `pnpm auth:generate` chiede conferma prima di riscrivere lo schema:
  lanciata senza terminale resta ferma, e serve `--yes`.

## Il mobile, dopo

Il plugin Expo non crea passkey: servono un modulo nativo, un APK nuovo,
`assetlinks.json` su `pilecue.com` con la firma dell'app (e il file di Apple
per iOS), e l'origine `android:apk-key-hash:…` fra quelle accettate.
