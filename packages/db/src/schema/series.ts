import {
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

import { igdbAttributes } from './attributes';
import { timestamps } from './timestamps';

// I giochi di una serie secondo IGDB, per la pagina del gioco: anche quelli che
// nessuno possiede.
//
// Come `game_related`, tiene l'`igdbId` con nome e copertina e niente FK verso
// `games`: il gioco può non esserci, e la JOIN lo trova da sola quando entra.
// Sta per serie e non per gioco: Assassin's Creed è un elenco solo, non uno per
// ogni suo capitolo in catalogo.
export const seriesGames = pgTable(
  'series_games',
  {
    attributeId: integer('attribute_id')
      .notNull()
      .references(() => igdbAttributes.id, { onDelete: 'cascade' }),
    igdbId: integer('igdb_id').notNull(),
    name: text('name').notNull(),
    coverImageId: text('cover_image_id'),
    firstReleaseDate: timestamp('first_release_date'),
    ...timestamps,
  },
  (table) => [primaryKey({ columns: [table.attributeId, table.igdbId] })],
);
