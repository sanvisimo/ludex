import { auth, CURRENT_PASSWORD_HEADER } from '@repo/auth';
import { db, schema } from '@repo/db';
import { like } from '@repo/db/orm';
import { describe, expect, it } from 'vitest';

import { signUpVerified } from '../../test/factories';

// Le regole nostre sulle passkey. La firma vera la verifica il plugin, e serve
// un browser: qui sta ciò che un cambio di configurazione potrebbe spegnere.

const PASSWORD = 'pàssword-di-prova-🎮';

function askOptions(headers: Headers, password?: string) {
  const all = new Headers(headers);
  if (password !== undefined)
    all.set(CURRENT_PASSWORD_HEADER, encodeURIComponent(password));
  return auth.api.generatePasskeyRegistrationOptions({ headers: all });
}

describe('aggiungere una passkey', () => {
  it('senza la password giusta non comincia', async () => {
    const { headers } = await signUpVerified('uno@esempio.test', PASSWORD);
    const refused = { body: { code: 'INVALID_PASSWORD' } };
    await expect(askOptions(headers)).rejects.toMatchObject(refused);
    await expect(askOptions(headers, 'sbagliata')).rejects.toMatchObject(
      refused,
    );
  });

  it('con la password chiede impronta, volto o PIN', async () => {
    const { headers } = await signUpVerified('uno@esempio.test', PASSWORD);
    const options = await askOptions(headers, PASSWORD);
    expect(options.authenticatorSelection).toMatchObject({
      residentKey: 'required',
      userVerification: 'required',
    });
  });
});

it('reimpostare la password toglie le passkey, solo le sue', async () => {
  const one = await signUpVerified('uno@esempio.test', PASSWORD);
  const two = await signUpVerified('due@esempio.test', PASSWORD);
  await db.insert(schema.passkey).values(
    [one, two].map(({ userId }) => ({
      id: `passkey-${userId}`,
      userId,
      publicKey: 'chiave',
      credentialID: `credenziale-${userId}`,
      counter: 0,
      deviceType: 'multiDevice',
      backedUp: true,
    })),
  );

  await auth.api.requestPasswordReset({ body: { email: 'uno@esempio.test' } });
  const [row] = await db
    .select({ identifier: schema.verification.identifier })
    .from(schema.verification)
    .where(like(schema.verification.identifier, 'reset-password:%'));
  await auth.api.resetPassword({
    body: {
      token: row!.identifier.slice('reset-password:'.length),
      newPassword: 'password-nuova',
    },
  });

  const left = await db
    .select({ userId: schema.passkey.userId })
    .from(schema.passkey);
  expect(left).toEqual([{ userId: two.userId }]);
  // E si entra con la password nuova.
  await auth.api.signInEmail({
    body: { email: 'uno@esempio.test', password: 'password-nuova' },
  });
});
