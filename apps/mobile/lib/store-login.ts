import type { LinkableStore } from '@repo/contracts';

/**
 * I negozi che si collegano con la WebView. Xbox ha un codice e Steam il QR del
 * server: nessuno dei due è un login da leggere. EA e PSN passano dal sito:
 * dentro la WebView il login di Sony non arriva in fondo, e la loro pagina del
 * valore vale solo da entrati.
 */
export type WebViewStore = Exclude<
  LinkableStore,
  'xbox' | 'steam' | 'ea' | 'psn'
>;

export const webViewStores: WebViewStore[] = [
  'gog',
  'amazon',
  'nintendo',
  'epic',
];

export type WebStore = Extract<LinkableStore, 'ea' | 'psn'>;

export function isWebStore(store: string): store is WebStore {
  return store === 'ea' || store === 'psn';
}

/**
 * Come si legge, in una WebView, il valore che sul web l'utente incolla.
 *
 * `landing`: il login finisce su un indirizzo che contiene già il valore
 * (GOG, Amazon, Nintendo). Lo si ferma lì e si manda l'indirizzo intero.
 *
 * `page`: il valore è il testo della pagina su cui il login finisce (Epic).
 */
export type StoreLogin =
  | { kind: 'landing'; match: (url: string) => boolean }
  | {
      kind: 'page';
      isPage: (url: string) => boolean;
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
    ready: hasValue('authorizationCode'),
  },
};

export function isWebViewStore(store: string): store is WebViewStore {
  return (webViewStores as string[]).includes(store);
}
