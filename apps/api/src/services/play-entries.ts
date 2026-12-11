import { db, schema } from '@repo/db';

export type PlaytimeBefore = {
  playtimeMinutes: number | null;
  lastPlayedAt: Date | null;
};

export type PlaytimeAfter = {
  id: string;
  backlogId: string;
  playtimeMinutes: number | null;
  lastPlayedAt: Date | null;
};

/**
 * Scrive nello storico ciò che un import ha cambiato nelle ore di una copia.
 *
 * - Una copia che il totale non l'aveva: il totale intero, **senza giorno**.
 *   Sono ore giocate prima che PileCue le vedesse, in giorni che non si sanno.
 * - Una copia il cui totale è salito: la differenza, nel giorno dell'ultima
 *   partita se il negozio l'ha spostata in avanti, altrimenti oggi. Con
 *   l'aggiornamento ogni sette giorni, la partita del 31 dicembre letta il 3
 *   gennaio resta nell'anno giusto. Un'ultima partita ferma è quella che
 *   l'import aveva già: datare lì le ore nuove le metterebbe prima dell'import
 *   precedente.
 * - Un totale uguale o sceso: niente. Sceso vuol dire un negozio che ha
 *   ricontato, e le ore già scritte restano.
 *
 * La differenza si fa sul valore che la copia aveva, non sulla somma delle
 * righe: una correzione a mano dello storico non viene annullata dall'import
 * dopo.
 */
export async function recordPlaytimeChanges(
  before: Map<string, PlaytimeBefore>,
  after: PlaytimeAfter[],
  now = new Date(),
) {
  const rows = after.flatMap(
    (copy): (typeof schema.playEntries.$inferInsert)[] => {
      const total = copy.playtimeMinutes;
      if (total === null || total <= 0) return [];

      const copiaPrima = before.get(copy.id);
      const prima = copiaPrima?.playtimeMinutes ?? null;
      if (prima === null) {
        return [{ ...base(copy), day: null, minutes: total }];
      }
      if (total <= prima) return [];

      const ultima = copy.lastPlayedAt;
      const spostata =
        ultima !== null &&
        ultima <= now &&
        (copiaPrima?.lastPlayedAt == null || ultima > copiaPrima.lastPlayedAt);
      const giorno = spostata ? ultima : now;
      return [{ ...base(copy), day: dayOf(giorno), minutes: total - prima }];
    },
  );

  if (rows.length > 0) await db.insert(schema.playEntries).values(rows);
}

function base(copy: PlaytimeAfter) {
  return {
    backlogId: copy.backlogId,
    ownershipId: copy.id,
    source: 'store' as const,
  };
}

function dayOf(date: Date) {
  return date.toISOString().slice(0, 10);
}
