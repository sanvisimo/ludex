# Anteprime dei link

**Approvato l'11/12/2026, chiuso l'11/12/2026.** Branch `feat/anteprime-link`, da `origin/main`.

Un link a PileCue incollato in WhatsApp o Telegram mostrava solo il dominio:
la pagina non ha i meta Open Graph, e i dati delle pagine si caricano nel
browser, quindi il server non sa nemmeno il nome del gioco.

## Passi

1. **Un'anteprima di base per ogni link.** In `__root.tsx`: `og:site_name`,
   `og:title`, `og:description`, `og:type`, `og:locale`, `og:image` e
   `twitter:card` (`summary_large_image`). L'immagine è un PNG 1200×630 in
   `public/`, generato una volta dagli SVG del marchio. Gli indirizzi
   dell'immagine sono assoluti, da `WEB_URL`.
2. **Le anteprime delle tre pagine pubbliche**, con un loader che chiede al
   server solo ciò che serve ai meta:
   - Wrapped condiviso: «Il 2026 di _nome_ in PileCue», i numeri dell'anno,
     l'artwork del più giocato;
   - pagina del gioco: il nome, l'inizio della descrizione, l'artwork o la
     copertina;
   - playlist condivisa: il nome, quanti giochi, la prima copertina.

Le pagine condivise restano `noindex`: le anteprime si generano lo stesso.

Fuori: un'immagine disegnata apposta per ogni Wrapped (servirebbe un motore di
disegno sul server).

## Verifiche

Lint e tipi; l'HTML servito in locale letto con lo user agent di WhatsApp. La
prova in WhatsApp solo dopo il deploy.

## Dopo il deploy

In WhatsApp nessuna anteprima, anche su un link nuovo: nell'HTML il titolo e i
meta arrivavano dopo 378 KB, perché `TamaguiProvider` scriveva il CSS dei temi
in un `<style>` che React 19 porta in cima all'`<head>`, e WhatsApp legge solo
l'inizio della pagina. Corretto in `fix/anteprime-head` con `outputCSS` del
plugin di Vite: il CSS è un file in cache, i meta arrivano a circa 8 KB e
l'HTML della home passa da 500 a 130 KB.

L'immagine di base, poi: WhatsApp ne mostra un quadrato al centro, e il
wordmark largo 860 px usciva tagliato («ileCue»). La nuova è una pila di
copertine col nome sotto, tutta dentro il quadrato centrale, in JPEG
(47 KB: WhatsApp tende a scartare le immagini oltre i 300 KB). Scartate, perché
troppo simili all'anteprima di Steam, le versioni col logo su un muro di
copertine. Il lotto è chiuso: la roadmap lo segna fatto.
