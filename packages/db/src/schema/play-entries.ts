import { playEntrySourceValues } from '@repo/contracts/vocabulary';
import {
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

import { backlog, ownerships } from './backlog';
import { timestamps } from './timestamps';

export const playEntrySource = pgEnum(
  'play_entry_source',
  playEntrySourceValues,
);

/**
 * Lo storico del tempo di gioco: quanto, e in che giorno.
 *
 * I negozi danno un totale che cresce (`ownerships.playtimeMinutes`), e
 * l'import lo sovrascrive. Qui resta la differenza fra un import e l'altro,
 * che è ciò che serve per sapere quanto si è giocato in un anno
 * (`plans/wrapped.md`).
 *
 * Le ore di un gioco sono la somma delle sue righe, e ogni riga si corregge:
 * anche quelle dei negozi.
 */
export const playEntries = pgTable(
  'play_entries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    backlogId: uuid('backlog_id')
      .notNull()
      .references(() => backlog.id, { onDelete: 'cascade' }),
    // `set null`: la copia può andarsene (account scollegato, abbonamento
    // finito), le ore giocate restano.
    ownershipId: uuid('ownership_id').references(() => ownerships.id, {
      onDelete: 'set null',
    }),
    // Nullo = il totale che il negozio aveva già al primo import, giocato
    // prima di PileCue in giorni che non si sanno: conta nelle ore del gioco e
    // in quelle di nessun anno.
    day: date('day', { mode: 'string' }),
    minutes: integer('minutes').notNull(),
    source: playEntrySource('source').notNull(),
    ...timestamps,
  },
  (table) => [
    index('play_entries_backlog_id_idx').on(table.backlogId),
    index('play_entries_ownership_id_idx').on(table.ownershipId),
    check('play_entries_minutes_positive', sql`${table.minutes} > 0`),
  ],
);
