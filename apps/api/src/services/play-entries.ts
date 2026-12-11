import { db, schema, type Db } from '@repo/db';
import { and, eq } from '@repo/db/orm';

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

/**
 * Una copia confluisce in un'altra, sulla stessa riga o su un altro gioco
 * (fusione di due giochi, copie spostate da un admin): le sue righe la
 * seguono.
 *
 * Delle righe dei negozi resta lo storico di una copia sola, quella il cui
 * totale sopravvive (`keepFrom`): l'import dopo fa la differenza su quel
 * totale, e tenere tutti e due gli storici conterebbe le stesse ore due volte.
 * Le righe a mano restano tutte.
 *
 * Senza una copia di arrivo (un rifiuto l'ha fermata) le righe passano al
 * gioco e basta: le ore giocate restano.
 */
export async function absorbCopyEntries(
  executor: Pick<Db, 'update' | 'delete'>,
  fromOwnershipId: string,
  to: { backlogId: string; ownershipId: string | null },
  keepFrom: boolean,
) {
  if (to.ownershipId !== null) {
    await executor
      .delete(schema.playEntries)
      .where(
        and(
          eq(schema.playEntries.source, 'store'),
          eq(
            schema.playEntries.ownershipId,
            keepFrom ? to.ownershipId : fromOwnershipId,
          ),
        ),
      );
  }
  await executor
    .update(schema.playEntries)
    .set({
      backlogId: to.backlogId,
      ownershipId: to.ownershipId,
      updatedAt: new Date(),
    })
    .where(eq(schema.playEntries.ownershipId, fromOwnershipId));
}
