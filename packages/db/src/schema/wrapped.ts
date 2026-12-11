import { integer, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import { user } from './auth';
import { timestamps } from './timestamps';

/**
 * Il link pubblico del Wrapped di un anno (`plans/wrapped.md`): uno per utente
 * e anno. Il Wrapped non si salva, si calcola all'apertura, quindi il link
 * mostra sempre i numeri di adesso. Togliere la riga revoca il link.
 */
export const wrappedShares = pgTable(
  'wrapped_shares',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    year: integer('year').notNull(),
    token: text('token').notNull().unique(),
    ...timestamps,
  },
  (table) => [
    uniqueIndex('wrapped_shares_user_year_idx').on(table.userId, table.year),
  ],
);
