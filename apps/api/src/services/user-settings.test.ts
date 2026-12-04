import { db, schema } from '@repo/db';
import { beforeEach, describe, expect, it } from 'vitest';

import { createUser } from '../../test/factories';
import { getUserSettings, updateUserSettings } from './user-settings';

describe('preferenze utente', () => {
  let userId: string;

  beforeEach(async () => {
    userId = await createUser();
  });

  it('senza riga rende i default, e non la crea', async () => {
    await expect(getUserSettings(userId)).resolves.toEqual({ locale: null });
    expect(await db.select().from(schema.userSettings)).toHaveLength(0);
  });

  it('la prima modifica crea la riga, le successive la aggiornano', async () => {
    await expect(updateUserSettings(userId, { locale: 'en' })).resolves.toEqual(
      { locale: 'en' },
    );
    await expect(updateUserSettings(userId, { locale: 'it' })).resolves.toEqual(
      { locale: 'it' },
    );

    expect(await db.select().from(schema.userSettings)).toHaveLength(1);
    await expect(getUserSettings(userId)).resolves.toEqual({ locale: 'it' });
  });

  it('una richiesta senza cambiamenti non scrive niente', async () => {
    await updateUserSettings(userId, { locale: undefined });
    expect(await db.select().from(schema.userSettings)).toHaveLength(0);
  });
});
