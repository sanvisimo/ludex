# Attribuzione a IGDB

**Stato: in corso dal 03/12/2026.**

## Perché

Il 02/12/2026 Twitch ha mandato via DocuSign l'«IGDB API/Data Commercial Usage
Addendum», l'accordo commerciale che
[apps/api/CLAUDE.md](../apps/api/CLAUDE.md) dava per necessario se l'app si
monetizza. È gratuito, dura un anno con rinnovo automatico e chiede in cambio
l'attribuzione: su ogni pagina che usa dati IGDB deve esserci una dicitura
«simile e coerente con» _«Games metadata is powered by IGDB.com»_, con il link
a IGDB. L'obbligo resta anche dopo la fine dell'accordo, per i dati già
scaricati.

Oggi IGDB compare solo nella pagina Crediti.

## Cosa si fa

- **Testo**: «Powered by IGDB» in tutte e due le lingue, con «IGDB» come link
  a `https://www.igdb.com`: è «simile e coerente» con la frase del contratto.
  Prima era la frase intera, tradotta; cambiata dall'utente il 03/12/2026.
- **Web**: una riga nel `Footer` di
  [app-shell.tsx](../apps/web/src/components/app-shell.tsx), che sta su tutte
  le pagine `_app`. Le pagine `_guest` non mostrano dati IGDB.
- **Mobile**: non c'è un footer comune, quindi un componente `Credits`
  (firma, «Made with ♥» e «Powered by IGDB», come il footer web) in fondo
  alle schermate con dati dei giochi: backlog, pagina del gioco, elenco e
  dettaglio di playlist e wishlist, playlist curata, «Aggiungi giochi» e Info.
  L'interlinea è in pixel (`"16px"`): in Tamagui 3 un `lineHeight` numerico
  moltiplica il `fontSize`, e `16` dava righe di 192 px.
  Scartata la fascia fissa sopra le tab: occupa spazio sempre e non copre le
  schermate fuori dalle tab.
- La roadmap non cambia: è un obbligo, non una funzione.

## Verifiche

- `pnpm lint`, `pnpm check-types`, `pnpm --filter web test`.
- Screenshot del footer web in tema chiaro e scuro, desktop e telefono: fatti
  il 03/12/2026.
- Mobile: guardato dall'utente sul telefono il 03/12/2026, padding corretti
  su quello che si vedeva.
