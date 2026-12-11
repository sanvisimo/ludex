import { index, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';

import { backlog, backlogStatus } from './backlog';

/**
 * Quando lo stato di un gioco è cambiato, e da cosa a cosa: serve a sapere
 * cosa si è finito in un anno (`plans/wrapped.md`).
 *
 * **La scrive un trigger**, non il codice (migration 0074): lo stato lo
 * scrivono sette punti diversi (modifica dell'utente, nascita della riga,
 * import da CSV, soglia del «giocato», fusione dei giochi), e uno scritto
 * domani non deve potersene dimenticare. Il trigger scrive solo quando lo stato
 * cambia davvero, e alla nascita della riga con `from_status` nullo.
 */
export const backlogStatusChanges = pgTable(
  'backlog_status_changes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    backlogId: uuid('backlog_id')
      .notNull()
      .references(() => backlog.id, { onDelete: 'cascade' }),
    fromStatus: backlogStatus('from_status'),
    toStatus: backlogStatus('to_status').notNull(),
    changedAt: timestamp('changed_at').defaultNow().notNull(),
  },
  (table) => [
    index('backlog_status_changes_backlog_id_idx').on(table.backlogId),
  ],
);
