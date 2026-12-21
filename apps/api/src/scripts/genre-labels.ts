import '../env';

import {
  backfillGenreLabels,
  countGamesWithoutLabels,
} from '../services/genre-labels';

// Riempie `genre_labels` sui giochi arricchiti prima della colonna.
//
//   pnpm --filter api igdb:genres [quanti]
//
// IGDB 500 id per richiesta, Steam 100 appid per richiesta, anonimo. Serve al
// primo giro: da lì in avanti le scrive l'enrichment, che passa comunque.

const limit = Number(process.argv[2] ?? 1000);
const report = await backfillGenreLabels(limit);

console.log(
  `${report.candidati} giochi senza etichette, ${report.trovati} noti a IGDB, ` +
    `${report.scritti} scritti`,
);

const restano = await countGamesWithoutLabels();
if (restano > 0) console.log(`ne restano ${restano}: rilancia per continuare`);

process.exit(0);
