import { pgTable, text } from 'drizzle-orm/pg-core';

import { user } from './auth';
import { timestamps } from './timestamps';

/**
 * Le preferenze dell'utente: una riga per utente, **e nessuna riga vuol dire
 * i default**.
 *
 * Non sono colonne su `user` per la stessa ragione di `store_accounts`:
 * `auth.ts` è generato e viene riscritto intero. E non sono `additionalFields`
 * di Better Auth, che le porterebbero nello schema generato e dentro ogni
 * sessione, dove una preferenza di import non ha niente da fare.
 *
 * Che l'assenza della riga valga i default è la scelta che conta: gli utenti
 * che c'erano prima di questa tabella non hanno bisogno di una migrazione dei
 * dati. La registrazione la crea comunque, per segnare la lingua, ma una riga
 * che manca resta valida. Chi legge deve quindi sempre ripiegare sul default — in SQL con `coalesce`, in
 * `getUserSettings` a mano — e i default stanno scritti **qui**, sulle colonne,
 * e da nessun'altra parte.
 */
export const userSettings = pgTable('user_settings', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  // La lingua delle email che partono senza una richiesta di chi le riceve,
  // come l'avviso a chi diventa admin: lì il cookie della lingua non c'è.
  // Nullo vuol dire mai saputa, e si ripiega sull'italiano come il web.
  locale: text('locale', { enum: ['it', 'en'] }),
  ...timestamps,
});
