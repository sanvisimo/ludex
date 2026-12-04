import type { UserSettings } from '@repo/contracts';
import { db, schema } from '@repo/db';
import { eq } from '@repo/db/orm';

/** Le preferenze dell'utente, coi default per chi non ne ha mai cambiata una. */
export async function getUserSettings(userId: string): Promise<UserSettings> {
  const row = await db.query.userSettings.findFirst({
    where: eq(schema.userSettings.userId, userId),
  });
  if (row) return toSettings(row);

  return { locale: null };
}

/**
 * Scrive solo i campi che arrivano.
 *
 * Upsert: la prima preferenza cambiata è anche quella che crea la riga.
 */
export async function updateUserSettings(
  userId: string,
  changes: Partial<UserSettings>,
): Promise<UserSettings> {
  // Un campo presente ma `undefined` non è un cambiamento: senza filtrarlo, una
  // richiesta vuota creerebbe la riga per niente.
  const clean = Object.fromEntries(
    Object.entries(changes).filter(([, value]) => value !== undefined),
  ) as Partial<UserSettings>;
  if (Object.keys(clean).length === 0) return getUserSettings(userId);

  const [row] = await db
    .insert(schema.userSettings)
    .values({ userId, ...clean })
    .onConflictDoUpdate({
      target: schema.userSettings.userId,
      set: { ...clean, updatedAt: new Date() },
    })
    .returning();

  return toSettings(row!);
}

function toSettings(
  row: typeof schema.userSettings.$inferSelect,
): UserSettings {
  return { locale: row.locale };
}
