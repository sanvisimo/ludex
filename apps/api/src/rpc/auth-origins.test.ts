import { afterEach, describe, expect, it, vi } from 'vitest';

// Le origini fidate decidono anche dove può tornare il link del recupero
// password, che porta il token: `exp://` in produzione lo consegnerebbe a
// qualunque server Expo. Si guarda `isTrustedOrigin` e non la risposta della
// richiesta, perché con `NODE_ENV=test` Better Auth salta quel controllo.

async function trusts(authUrl: string, url: string) {
  vi.stubEnv('BETTER_AUTH_URL', authUrl);
  vi.resetModules();
  const { auth } = await import('@repo/auth');
  return (await auth.$context).isTrustedOrigin(url);
}

describe('origini fidate', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('in produzione rifiuta exp:// e accetta l’app installata', async () => {
    const url = 'https://api.esempio.test';
    expect(await trusts(url, 'exp://altro-server')).toBe(false);
    expect(await trusts(url, 'pilecue://reset-password')).toBe(true);
  });

  it('in sviluppo accetta exp://', async () => {
    const url = 'http://localhost:3005';
    expect(await trusts(url, 'exp://192.168.1.2:8081')).toBe(true);
  });
});
