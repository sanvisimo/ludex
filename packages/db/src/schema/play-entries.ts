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
 * Le ore e le partite di un gioco sono la somma delle sue righe. L'utente non
 * le sfoglia: corregge i totali dal dialogo «Modifica», e la differenza
 * diventa una riga `manual`.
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
    // Una differenza, non un totale: negativa quando l'utente abbassa il tempo
    // dal dialogo «Modifica».
    minutes: integer('minutes').notNull().default(0),
    // Le partite, che i negozi non danno: le scrive solo l'utente, anche loro
    // come differenza.
    sessions: integer('sessions').notNull().default(0),
    source: playEntrySource('source').notNull(),
    ...timestamps,
  },
  (table) => [
    index('play_entries_backlog_id_idx').on(table.backlogId),
    index('play_entries_ownership_id_idx').on(table.ownershipId),
    check(
      'play_entries_not_empty',
      sql`${table.minutes} <> 0 or ${table.sessions} <> 0`,
    ),
  ],
);
