import { passkeyClient } from '@better-auth/passkey/client';
import { startRegistration } from '@simplewebauthn/browser';
import { adminClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';

import { CURRENT_PASSWORD_HEADER } from './passkey-header';

export const authClient = createAuthClient({
  baseURL: process.env.PUBLIC_API_URL ?? 'http://localhost:3005',
  plugins: [adminClient(), passkeyClient()],
});

export const { signIn, signUp, signOut, useSession } = authClient;

type RegistrationOptions = Parameters<
  typeof startRegistration
>[0]['optionsJSON'];

/**
 * Aggiunge una passkey. Non è `authClient.passkey.addPasskey` perché quella
 * non lascia mettere un'intestazione sulla prima chiamata, dove il server
 * controlla la password: scoprirla sbagliata dopo vorrebbe dire una passkey
 * già salvata nel gestore e sconosciuta a noi.
 *
 * Gli errori del server si lanciano col loro codice; quelli del browser
 * (chi annulla, la passkey che c'è già) sono i `WebAuthnError` di
 * SimpleWebAuthn, col loro.
 */
export async function addPasskey(password: string) {
  const options = await authClient.$fetch<RegistrationOptions>(
    '/passkey/generate-register-options',
    {
      method: 'GET',
      headers: { [CURRENT_PASSWORD_HEADER]: encodeURIComponent(password) },
    },
  );
  if (options.error) throw options.error;

  const response = await startRegistration({ optionsJSON: options.data });

  const verified = await authClient.$fetch('/passkey/verify-registration', {
    method: 'POST',
    body: { response },
  });
  if (verified.error) throw verified.error;
}
