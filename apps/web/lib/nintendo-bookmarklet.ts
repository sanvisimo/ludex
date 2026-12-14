// Il preferito col codice che porta la wishlist del My Nintendo Store a
// PileCue (`plans/nintendo-wishlist.md`). Gira sulla pagina del negozio, dove il
// browser ha i cookie: PileCue non può leggerla da sé, e il server non riceve
// mai i cookie, solo nsuid e date.

const STORE_HOST = 'store.nintendo.com';
const HASH_KEY = 'nintendo-wishlist';
const NSUID = /^70\d{12}$/;
const MAX_ITEMS = 1000;

/** Dove il preferito riporta: la pagina delle librerie, con le voci nel frammento. */
export const NINTENDO_WISHLIST_RETURN_PATH = '/account/libraries';

export type NintendoBookmarkletMessages = {
  /** Cliccato fuori dal negozio. */
  wrongPage: string;
  /** Il negozio ha rifiutato: non si è entrati. */
  notLoggedIn: string;
  /** Tutto il resto: la rete, una risposta che non si capisce. */
  failed: string;
};

/**
 * L'indirizzo `javascript:` del preferito. Le stringhe entrano con
 * `JSON.stringify`, e tutto il codice è codificato come un indirizzo: un `%`
 * o un apice in un messaggio non lo rompono.
 */
export function nintendoBookmarklet({
  origin,
  accountId,
  messages,
}: {
  origin: string;
  accountId: string;
  messages: NintendoBookmarkletMessages;
}) {
  const s = JSON.stringify;
  const back = `${origin}${NINTENDO_WISHLIST_RETURN_PATH}#${HASH_KEY}=`;
  const code = `(async()=>{
if(location.hostname!==${s(STORE_HOST)}){alert(${s(messages.wrongPage)});return}
let r;try{r=await fetch('/api/wishlist/v2/getWishlist',{method:'POST',headers:{'Content-Type':'application/json'}})}catch(e){alert(${s(messages.failed)});return}
if(r.status===401||r.status===403){alert(${s(messages.notLoggedIn)});return}
let d;try{d=r.ok?(await r.json()).data:null}catch(e){d=null}
if(!d||!Array.isArray(d.items)){alert(r.ok?${s(messages.failed)}:${s(messages.notLoggedIn)});return}
const i=d.items.filter(x=>x&&x.product&&x.product.category===0).map(x=>[String(x.product.id),x.created_at||null]);
location.href=${s(back)}+encodeURIComponent(JSON.stringify({a:${s(accountId)},n:!!d.has_next_page,i}));
})();void 0`;
  return `javascript:${encodeURIComponent(code.replaceAll('\n', ''))}`;
}

export type NintendoWishlistFromBrowser = {
  accountId: string;
  nintendo: {
    items: { nsuid: string; addedAt: string | null }[];
    hasNextPage: boolean;
  };
};

/**
 * Le voci nel frammento dell'indirizzo, se ci sono e hanno senso. Il server le
 * riverifica: questo è solo per non chiamarlo con un frammento qualsiasi.
 */
export function readNintendoWishlistHash(
  hash: string,
): NintendoWishlistFromBrowser | null {
  const prefix = `#${HASH_KEY}=`;
  if (!hash.startsWith(prefix)) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(decodeURIComponent(hash.slice(prefix.length)));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const { a, n, i } = raw as { a?: unknown; n?: unknown; i?: unknown };
  if (typeof a !== 'string' || !a || !Array.isArray(i)) return null;
  const items = i.slice(0, MAX_ITEMS).flatMap((entry) => {
    if (!Array.isArray(entry)) return [];
    const [nsuid, addedAt] = entry as unknown[];
    if (typeof nsuid !== 'string' || !NSUID.test(nsuid)) return [];
    return [
      {
        nsuid,
        addedAt:
          typeof addedAt === 'string' && addedAt.length <= 40 ? addedAt : null,
      },
    ];
  });
  return { accountId: a, nintendo: { items, hasNextPage: n === true } };
}
