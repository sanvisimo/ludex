// Si può collegare la famiglia Steam con nome utente e password, approvando
// nell'app Steam dello stesso telefono? Il QR sul telefono non si inquadra, e
// il link `s.team/q/…` apre l'app senza fare nulla (provato il 09/12/2026).
//
// **Fa un login vero sull'account di chi lo lancia**, che scrive lui la
// password: Steam ha già bloccato l'account dell'utente tre volte dopo delle
// prove. Una prova sola, concordata. Stessa sessione del QR (`WebBrowser`, lo
// stesso user agent), così misura il login che userebbe il server.
// Non scrive nel DB e non stampa né la password né i token.

import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';

import {
  EAuthSessionGuardType,
  EAuthTokenPlatformType,
  EResult,
  LoginSession,
} from 'steam-session';

import { STEAM_LOGIN_USER_AGENT } from '../external/steam-auth';

/** La password senza eco: readline la stamperebbe mentre la si scrive. */
function askHidden(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') {
          stdin.off('data', onData);
          stdin.setRawMode(false);
          stdin.pause();
          stdout.write('\n');
          resolve(value);
          return;
        }
        if (char === '\u0003') {
          stdin.setRawMode(false);
          reject(new Error('interrotto'));
          return;
        }
        if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
        else value += char;
      }
    };
    stdin.on('data', onData);
  });
}

const guardName = (type: EAuthSessionGuardType) =>
  EAuthSessionGuardType[type] ?? String(type);

const rl = createInterface({ input: stdin, output: stdout });
const accountName = (await rl.question('Nome utente Steam: ')).trim();
rl.close();
const password = await askHidden('Password (non si vede): ');

const session = new LoginSession(EAuthTokenPlatformType.WebBrowser, {
  userAgent: STEAM_LOGIN_USER_AGENT,
});

const done = new Promise<void>((resolve) => {
  session.on('authenticated', async () => {
    console.log(`\nAutenticato: SteamID ${session.steamID.getSteamID64()}.`);
    try {
      const cookies = await session.getWebCookies();
      const secure = cookies.some((c) => c.startsWith('steamLoginSecure='));
      console.log(
        `Cookie web: ${cookies.length}, steamLoginSecure ${secure ? 'presente' : 'ASSENTE'}` +
          ' (è da lì che il server prende il token della famiglia).',
      );
    } catch (error) {
      console.log(
        'getWebCookies fallito:',
        error instanceof Error ? error.message : error,
      );
    }
    resolve();
  });
  session.on('timeout', () => {
    console.log('\nTempo scaduto: nessuna approvazione arrivata.');
    resolve();
  });
  session.on('error', (error: Error & { eresult?: EResult }) => {
    const code =
      error.eresult === undefined ? '' : ` (${EResult[error.eresult]})`;
    console.log(`\nErrore da Steam${code}: ${error.message}`);
    resolve();
  });
});

try {
  const started = await session.startWithCredentials({
    accountName,
    password,
  });
  if (!started.actionRequired) {
    console.log('Nessuna conferma richiesta.');
  } else {
    const actions = started.validActions ?? [];
    console.log(
      'Steam chiede una di queste: ' +
        actions
          .map((a) => guardName(a.type) + (a.detail ? ` (${a.detail})` : ''))
          .join(', '),
    );
    const device = actions.some(
      (a) => a.type === EAuthSessionGuardType.DeviceConfirmation,
    );
    const code = actions.find(
      (a) =>
        a.type === EAuthSessionGuardType.DeviceCode ||
        a.type === EAuthSessionGuardType.EmailCode,
    );
    if (device) {
      console.log("Approva la richiesta nell'app Steam (scheda Steam Guard).");
    } else if (code) {
      const rl2 = createInterface({ input: stdin, output: stdout });
      const guardCode = (await rl2.question('Codice Steam Guard: ')).trim();
      rl2.close();
      await session.submitSteamGuardCode(guardCode);
    }
  }
} catch (error) {
  const eresult = (error as { eresult?: EResult }).eresult;
  console.log(
    `Login rifiutato${eresult === undefined ? '' : ` (${EResult[eresult]})`}:`,
    error instanceof Error ? error.message : error,
  );
  process.exit(1);
}

await done;
session.cancelLoginAttempt();
process.exit(0);
