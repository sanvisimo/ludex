# Intestazioni di sicurezza

**Stato: fatto** (23/12/2026), da rilasciare. In produzione non ce n'era
nessuna, né sulle pagine né sull'API.

- **Pagine**: un middleware in [start.ts](../apps/web/src/start.ts), con i
  valori in [security-headers.ts](../apps/web/src/security-headers.ts). Gli
  script scritti nella pagina passano con un nonce diverso a ogni risposta.
- **API**: `secureHeaders` di Hono in [server.ts](../apps/api/src/server.ts).
- **HSTS**: su Cloudflare, per `pilecue.com` e `pilecue.it`, un mese. Copre
  anche i reindirizzamenti e i file statici. A 12 mesi dal 20/01/2027.

## Le decisioni

- Immagini da qualunque indirizzo https: le copertine arrivano dai negozi, e
  un elenco di domini si romperebbe quando uno cambia.
- Stili nella pagina permessi: li usano Tamagui e React.
- In sviluppo la CSP non copre gli script, perché Vite ne inserisce di suoi.

## Da sapere

- **Con uno `start.ts` proprio, Start smette di aggiungere la protezione CSRF**
  delle server function: `createCsrfMiddleware` va elencato a mano.
- Zod prova `Function('')` per sapere se può compilare i suoi schemi: la CSP lo
  blocca, lui se ne accorge e continua senza. È l'unico blocco che si vede
  nell'uso normale, e non va «risolto» permettendo `unsafe-eval`.
- Un servizio nuovo che carica script, `iframe` o chiamate da un altro dominio
  va aggiunto alla CSP, o in produzione non parte e in sviluppo sì.

## Verificato

Build di produzione in Chromium: home, trailer di YouTube, Turnstile, accesso
con password e con passkey, esportazione, tema, pagine dell'account. Uno script
inserito nella pagina, un `onerror` e uno script esterno non partono; l'`iframe`
da un altro sito resta vuoto; una server function chiamata da un altro sito
risponde 403.

Da rifare su `pilecue.com` dopo il rilascio: Cloudflare può inserire script suoi.
