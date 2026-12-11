# La fascia «Sugli scaffali di tutti» in home

**Stato: chiuso l'11/12/2026.** Roadmap: `homeMostOwned` a «fatto».

## Perché

La seconda fascia della home era «Ultimi aggiunti» (`latest`): i giochi in
ordine di ingresso nel catalogo, cioè l'ordine in cui qualcuno li ha
importati. Dice poco a chi guarda. Al suo posto i giochi che più persone
hanno nel backlog: una fascia che racconta il catalogo di PileCue.

## Cosa si fa

- **La query** (`apps/api/src/services/home.ts`): per gioco, le righe di
  `backlog` (una per gioco e utente, quindi i possessori), solo i giochi
  giocabili. Ordine: possessori, poi voto della critica (nulli in fondo), poi
  id. Nascosti ed esclusi contano: sono comunque posseduti.
- **Soglia di 3 possessori** (`MIN_OWNERS`). La home la vede anche chi non ha
  un account: con pochi utenti, senza soglia la fascia mostrerebbe la libreria
  di una persona sola. Sotto la soglia la fascia è vuota, e la home non la
  mostra.
- **Il nome**: `kind` `mostOwned`; «Sugli scaffali di tutti» / «On everyone's
  shelf». La card non mostra il conteggio.
- **L'informativa** (`apps/web/lib/legal.ts`, IT ed EN): la home mostra quanti
  utenti hanno un gioco, solo come totale e mai chi.
- **Roadmap**: in corso adesso, fatta quando l'utente dice che è pronta.

## Verifiche

- `pnpm --filter api test`: l'ordine per possessori e la soglia.
- `pnpm lint`, `pnpm check-types`.
- Screenshot della home in chiaro e scuro, desktop e telefono.
