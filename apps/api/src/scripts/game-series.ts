import '../env';

import { backfillGameSeries } from '../services/game-series';

// Aggiunge le serie IGDB ai giochi arricchiti prima che si chiedessero, e a
// ogni serie l'elenco dei suoi giochi.
//
//   pnpm --filter api igdb:series

const report = await backfillGameSeries();

console.log(
  `${report.candidates} giochi senza serie, ${report.found} noti a IGDB, ` +
    `${report.written} con una serie adesso; ` +
    `${report.seriesFilled} serie riempite coi loro giochi`,
);

process.exit(0);
