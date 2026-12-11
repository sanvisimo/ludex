# «In X pile» nella pagina del gioco

**Stato: chiuso l'11/12/2026.** Branch `feat/badge-pile`, da `main`.
Roadmap: `gameOwners` a «fatto».

## Perché

Richiesta dell'utente dell'11/12/2026: dire nella pagina di un gioco quante
persone lo hanno nel backlog. Lo stesso conteggio della fascia «Sugli scaffali
di tutti» della home ([home-piu-posseduti](home-piu-posseduti.md)).

## Cosa

- **API**: `GameDetail.owners`, il numero di righe di `backlog` del gioco
  (una per utente), nascosti ed esclusi compresi come in home. **Senza
  soglia**, per scelta dell'utente: da 1 in su il badge c'è. La soglia
  `MIN_OWNERS` (3) resta solo nella fascia della home, dove sceglie quali
  giochi mostrare. (Prima prova: nullo sotto i tre, deciso dal server.)
- **Web**: un badge a contorno con l'icona `Users` accanto al titolo, dopo il
  tipo di gioco: «In 12 pile». A contorno e non pieno, per non sembrare un
  genere o un tag.
- **Informativa**: la voce sul catalogo dice anche della pagina del gioco, e
  che la soglia dei tre vale per la home; con la data nuova.

## Verifiche

- Il caso nuovo in `games.test.ts`, lint e typecheck.
- La pagina vista in tema chiaro e scuro, desktop e telefono.
