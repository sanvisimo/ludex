import { parseCurl } from '../lib/curl';

// La wishlist del My Nintendo Store, da una rotta interna del sito, non
// documentata (`plans/nintendo-wishlist.md`). Si legge solo coi cookie della
// sessione del negozio, che l'utente copia dal browser: non sono un token
// dell'account Nintendo, e il login della 9d non li dà.

const STORE_HOST = 'store.nintendo.com';
const WISHLIST_URL = `https://${STORE_HOST}/api/wishlist/v2/getWishlist`;
const TIMEOUT_MS = 15_000;

/** Perché il cURL incollato non va bene, per dirlo nel dialog. */
export type NintendoCurlProblem = 'not_curl' | 'wrong_host' | 'no_cookie';

export class NintendoCurlError extends Error {
  constructor(readonly reason: NintendoCurlProblem) {
    super(`Il cURL della wishlist Nintendo non va bene: ${reason}`);
    this.name = 'NintendoCurlError';
  }
}

/** La sessione del negozio è scaduta, o il sito ha rifiutato la richiesta. */
export class NintendoStoreSessionError extends Error {
  constructor(status: number) {
    super(`My Nintendo Store: HTTP ${status}`);
    this.name = 'NintendoStoreSessionError';
  }
}

/**
 * La wishlist ha più di una pagina. Il sito non chiede mai la seconda (con 43
 * articoli fa una chiamata sola), quindi non sappiamo come si chiede: meglio
 * fermarsi che allineare la lista a metà, che toglierebbe le voci mancanti.
 */
export class NintendoWishlistTooLongError extends Error {
  constructor() {
    super('La wishlist Nintendo ha più di una pagina');
    this.name = 'NintendoWishlistTooLongError';
  }
}

/** Ciò che serve del cURL: i cookie, e il browser che li ha. */
export type NintendoStoreSession = { cookie: string; userAgent: string | null };

/**
 * Dal cURL «Copia come bash» della richiesta a `getWishlist` tiene solo i
 * cookie e lo user agent. Il resto del comando non si usa: l'indirizzo e il
 * metodo sono i nostri, e i cookie non escono verso un altro host.
 */
export function parseNintendoStoreCurl(pasted: string): NintendoStoreSession {
  let parsed: ReturnType<typeof parseCurl>;
  try {
    parsed = parseCurl(pasted);
  } catch {
    throw new NintendoCurlError('not_curl');
  }
  let host: string;
  try {
    host = new URL(parsed.url).hostname;
  } catch {
    throw new NintendoCurlError('not_curl');
  }
  if (host !== STORE_HOST) throw new NintendoCurlError('wrong_host');
  if (!parsed.cookie.trim()) throw new NintendoCurlError('no_cookie');
  return {
    cookie: parsed.cookie,
    userAgent: parsed.headers['user-agent'] ?? null,
  };
}

/** Una voce della wishlist: l'nsuid europeo e quando è entrata. */
export type NintendoWishlistItem = { nsuid: string; addedAt: Date | null };

type WishlistResponse = {
  data?: {
    has_next_page?: boolean;
    items?: Array<{
      created_at?: string;
      product?: { category?: number; id?: string | number };
    }>;
  };
};

/**
 * La wishlist dell'eShop europeo. Ogni gioco compare due volte, come nsuid
 * (`category: 0`) e come prodotto del negozio (`category: 4`): si tengono solo
 * le prime.
 */
export async function fetchNintendoWishlist(
  session: NintendoStoreSession,
): Promise<NintendoWishlistItem[]> {
  const response = await fetch(WISHLIST_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Origin: `https://${STORE_HOST}`,
      Cookie: session.cookie,
      ...(session.userAgent ? { 'User-Agent': session.userAgent } : {}),
    },
    redirect: 'manual',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // Una sessione scaduta, Akamai o la coda di Queue-it: per l'utente è la
  // stessa cosa, ricopiare il cURL da una pagina aperta adesso.
  if (
    response.status === 401 ||
    response.status === 403 ||
    (response.status >= 300 && response.status < 400)
  )
    throw new NintendoStoreSessionError(response.status);
  if (!response.ok)
    throw new Error(`My Nintendo Store wishlist: HTTP ${response.status}`);

  let body: WishlistResponse;
  try {
    body = (await response.json()) as WishlistResponse;
  } catch {
    throw new NintendoStoreSessionError(response.status);
  }
  if (!body.data || !Array.isArray(body.data.items))
    throw new Error('My Nintendo Store wishlist: risposta senza data.items');
  if (body.data.has_next_page) throw new NintendoWishlistTooLongError();

  return body.data.items.flatMap((item): NintendoWishlistItem[] => {
    const id = String(item.product?.id ?? '');
    if (item.product?.category !== 0 || !/^70\d{12}$/.test(id)) return [];
    const addedAt = item.created_at ? new Date(item.created_at) : null;
    return [
      {
        nsuid: id,
        addedAt: addedAt && !Number.isNaN(addedAt.getTime()) ? addedAt : null,
      },
    ];
  });
}
