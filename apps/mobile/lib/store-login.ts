import type { LinkableStore } from '@repo/contracts';

/**
 * I negozi che si collegano con la WebView. Xbox ha un codice e Steam il QR del
 * server: nessuno dei due è un login da leggere.
 */
export type WebViewStore = Exclude<LinkableStore, 'xbox' | 'steam'>;

export const webViewStores: WebViewStore[] = [
  'gog',
  'amazon',
  'nintendo',
  'epic',
  'ea',
  'psn',
];

/**
 * Come si legge, in una WebView, il valore che sul web l'utente incolla.
 *
 * `landing`: il login finisce su un indirizzo che contiene già il valore
 * (GOG, Amazon, Nintendo). Lo si ferma lì e si manda l'indirizzo intero.
 *
 * `page`: il valore è il testo di una pagina (Epic, EA, PSN). Si apre
 * l'indirizzo di `loginUrl`; se la pagina non ha il valore perché la WebView non
 * è entrata nel negozio, si apre `login`, e appena l'indirizzo dice che il login
 * è finito (`loggedIn`) si torna alla pagina.
 */
export type StoreLogin =
  | { kind: 'landing'; match: (url: string) => boolean }
  | {
      kind: 'page';
      isPage: (url: string) => boolean;
      login: string | null;
      loggedIn: (url: URL) => boolean;
      // Il testo contiene un valore vero, non l'errore reso a chi non è entrato.
      ready: (text: string) => boolean;
    };

const hasValue = (key: string) => (text: string) =>
  new RegExp(`"${key}"\\s*:\\s*"[^"]+"`).test(text);

export const storeLogins: Record<WebViewStore, StoreLogin> = {
  gog: {
    kind: 'landing',
    match: (url) =>
      url.startsWith('https://embed.gog.com/on_login_success') &&
      url.includes('code='),
  },
  amazon: {
    kind: 'landing',
    match: (url) => url.includes('openid.oa2.authorization_code='),
  },
  // «Select this account» porta a `npf…://auth#session_token_code=…`, che
  // nessun browser apre: la WebView lo ferma prima.
  nintendo: {
    kind: 'landing',
    match: (url) => url.startsWith('npf') && url.includes('session_token_code'),
  },
  // `loginUrl` è già il login, col ritorno su `id/api/redirect`.
  epic: {
    kind: 'page',
    isPage: (url) =>
      url.startsWith('https://www.epicgames.com/id/api/redirect'),
    login: null,
    loggedIn: () => false,
    ready: hasValue('authorizationCode'),
  },
  // `loginUrl` è la pagina del token, che vale solo dopo il login su ea.com.
  ea: {
    kind: 'page',
    isPage: (url) => url.startsWith('https://accounts.ea.com/connect/auth'),
    login: 'https://www.ea.com/login',
    loggedIn: (url) =>
      url.hostname === 'www.ea.com' && !url.pathname.startsWith('/login'),
    ready: hasValue('access_token'),
  },
  // `loginUrl` è `ssocookie`, che vale solo dopo il login su Sony.
  psn: {
    kind: 'page',
    isPage: (url) =>
      url.startsWith('https://ca.account.sony.com/api/v1/ssocookie'),
    // La radice di `my.account.sony.com` è un 404: il login parte dalla pagina
    // dell'account.
    login: 'https://my.account.sony.com/central/management/',
    loggedIn: (url) =>
      url.hostname === 'my.account.sony.com' &&
      !url.pathname.includes('signin'),
    ready: hasValue('npsso'),
  },
};

export function isWebViewStore(store: string): store is WebViewStore {
  return (webViewStores as string[]).includes(store);
}

export function parseUrl(url: string) {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}
