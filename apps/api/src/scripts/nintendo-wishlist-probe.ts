import { readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';

import { parseCurl } from '../lib/curl';

// Misura: la wishlist dell'account Nintendo si legge? Dal My Nintendo Store
// (`store.nintendo.com/api/wishlist/v2/getWishlist`), rotta interna del sito,
// non documentata. **Non scrive niente.**
//
//   pnpm --filter api nintendo:wishlist-probe /percorso/assoluto/del/file [--dry]
//
// **ATTENZIONE: senza `--dry` manda UNA richiesta a Nintendo con le credenziali
// del tuo account** (i cookie, cioè la sessione web intera, o il bearer). Non
// lanciarlo senza averlo concordato e non ripeterlo «per sicurezza»: un giro
// basta. Con `--dry` legge il cURL, stampa l'analisi e non manda niente.
//
// Come si prepara, nel browser dove sei già dentro l'account:
//
//  1. apri la wishlist (sul negozio o nella pagina dell'account) con gli
//     strumenti di sviluppo sulla scheda Rete;
//  2. trova la richiesta a `getWishlist`, clic destro → Copia → Copia come
//     cURL (bash);
//  3. incollalo in un file **fuori da git**, e passane il percorso assoluto.
//
// Prima di mandare, tutto si controlla in locale: è un curl, va a
// `store.nintendo.com` e solo lì, e ha cookie o `authorization`. Non stampa mai
// i valori di cookie, header e token: i nomi, e di quelli che sono un JWT
// emittente, destinatario e scadenza, per capire quale login vuole. Di
// `origin` e `referer` stampa host e percorso, che dicono quale pagina chiama.

const ALLOWED_HOST = 'store.nintendo.com';
// Lasciati a fetch: li calcola lui, e `zstd` non lo decomprime.
const DROPPED_HEADERS = new Set(['content-length', 'accept-encoding', 'te']);

// pnpm lancia lo script dentro `apps/api`: un percorso relativo partirebbe da lì.
const file = process.argv[2];
const dry = process.argv.includes('--dry');
if (!file || !isAbsolute(file)) {
  console.error(
    'Serve il percorso assoluto del file col cURL. Nessuna richiesta fatta.',
  );
  process.exit(1);
}

function stop(message: string): never {
  console.error(`${message} Nessuna richiesta fatta.`);
  process.exit(1);
}

const command = await readFile(file, 'utf8').catch(() =>
  stop(`Non leggo ${file}.`),
);
let parsed: ReturnType<typeof parseCurl>;
try {
  parsed = parseCurl(command);
} catch (error) {
  stop(`Il file non è un cURL: ${(error as Error).message}.`);
}

const target = new URL(parsed.url);
if (target.protocol !== 'https:' || target.hostname !== ALLOWED_HOST)
  stop(
    `L'indirizzo (${target.hostname}) non è ${ALLOWED_HOST}: le credenziali non escono altrove.`,
  );
if (!parsed.cookie && !parsed.headers.authorization)
  stop('Nel cURL non ci sono né cookie né authorization.');

const method = parsed.method ?? (parsed.body ? 'POST' : 'GET');

/** Di un JWT, emittente, destinatario e scadenza: mai il token. */
function jwtInfo(raw: string) {
  const value = decodeURIComponent(raw).replace(/^Bearer\s+/i, '');
  const parts = value.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1]!, 'base64url').toString(),
    ) as { iss?: unknown; aud?: unknown; exp?: unknown; typ?: unknown };
    const minutes =
      typeof payload.exp === 'number'
        ? Math.round((payload.exp * 1000 - Date.now()) / 60_000)
        : null;
    return `JWT iss=${String(payload.iss)} aud=${String(payload.aud)}${payload.typ ? ` typ=${String(payload.typ)}` : ''} scade fra ${minutes ?? '?'} minuti`;
  } catch {
    return null;
  }
}

const SECRET_KEY = /token|cookie|session|auth|email|password|id$/i;
const short = (value: unknown): unknown => {
  if (typeof value === 'string')
    return value.length > 80 ? `${value.slice(0, 80)}…` : value;
  if (Array.isArray(value)) return value.slice(0, 3).map(short);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [
        key,
        SECRET_KEY.test(key) ? '(nascosto)' : short(inner),
      ]),
    );
  return value;
};

const cookies = parsed.cookie
  .split(';')
  .map((pair) => pair.trim())
  .filter(Boolean)
  .map((pair) => {
    const at = pair.indexOf('=');
    return { name: pair.slice(0, at), value: pair.slice(at + 1) };
  });

const page = (value: string | undefined) => {
  if (!value) return '—';
  try {
    const url = new URL(value);
    return `${url.hostname}${url.pathname}`;
  } catch {
    return '(non è un indirizzo)';
  }
};

console.log(`\nrichiesta:  ${method} ${target.hostname}${target.pathname}`);
if (target.search)
  console.log(`parametri:  ${[...target.searchParams.keys()].join(', ')}`);
console.log(`origin:     ${page(parsed.headers.origin)}`);
console.log(`referer:    ${page(parsed.headers.referer)}`);
if (parsed.body) {
  let body: string;
  try {
    body = JSON.stringify(short(JSON.parse(parsed.body)));
  } catch {
    body = 'non è JSON';
  }
  console.log(`corpo:      ${parsed.body.length} caratteri, ${body}`);
} else console.log('corpo:      nessuno');
console.log('header:');
for (const [name, value] of Object.entries(parsed.headers)) {
  const info = jwtInfo(value);
  console.log(
    `  ${name}${name === 'authorization' ? ` (${value.split(' ')[0]}, ${value.length} caratteri)` : ''}${info ? ` — ${info}` : ''}`,
  );
}
console.log(`cookie (${cookies.length}):`);
for (const cookie of cookies) {
  const info = jwtInfo(cookie.value);
  console.log(
    `  ${cookie.name} (${cookie.value.length} caratteri)${info ? ` — ${info}` : ''}`,
  );
}

if (dry) {
  console.log('\n--dry: nessuna richiesta fatta.');
  process.exit(0);
}

const headers = Object.fromEntries(
  Object.entries(parsed.headers).filter(([name]) => !DROPPED_HEADERS.has(name)),
);
console.log(
  `\n→ una richiesta a Nintendo, ${parsed.cookie ? 'coi cookie' : 'senza cookie'}${parsed.headers.authorization ? ', con authorization' : ''}`,
);
const response = await fetch(parsed.url, {
  method,
  headers: parsed.cookie ? { ...headers, cookie: parsed.cookie } : headers,
  body: parsed.body || undefined,
  redirect: 'manual',
  signal: AbortSignal.timeout(20_000),
});
const text = await response.text();
console.log(
  `HTTP ${response.status}, ${response.headers.get('content-type') ?? '?'}, ${text.length} caratteri`,
);

// Della durata dei cookie rimandati dicono gli attributi, non il valore.
const setCookies = response.headers.getSetCookie();
if (setCookies.length) console.log(`set-cookie (${setCookies.length}):`);
for (const line of setCookies) {
  const [pair = '', ...attributes] = line.split(';').map((part) => part.trim());
  const at = pair.indexOf('=');
  const name = pair.slice(0, at);
  const value = pair.slice(at + 1);
  const kept = attributes.filter((attribute) =>
    /^(expires|max-age|domain|path)=/i.test(attribute),
  );
  const info = jwtInfo(value);
  console.log(
    `  ${name} (${value.length} caratteri)${kept.length ? ` ${kept.join('; ')}` : ' di sessione'}${info ? ` — ${info}` : ''}`,
  );
}
if (!response.ok) {
  console.log(text.slice(0, 300));
  process.exit(1);
}

let body: unknown;
try {
  body = JSON.parse(text);
} catch {
  console.log('Non è JSON:', text.slice(0, 300));
  process.exit(1);
}

/** La forma di un valore: le chiavi, e degli array la lunghezza. */
function shape(value: unknown, depth = 0): string {
  if (Array.isArray(value))
    return `array(${value.length})${value.length ? ` di ${shape(value[0], depth + 1)}` : ''}`;
  if (value && typeof value === 'object') {
    if (depth > 2) return '{…}';
    return `{ ${Object.entries(value)
      .map(([key, inner]) => `${key}: ${shape(inner, depth + 1)}`)
      .join(', ')} }`;
  }
  return typeof value;
}

console.log(`\nforma: ${shape(body)}`);
const data = (body as { data?: Record<string, unknown> }).data;
const items = Array.isArray(data?.items)
  ? (data.items as { product?: { category?: unknown; id?: unknown } }[])
  : null;
if (!data || !items) {
  console.log('Nessun elenco `data.items`.');
  process.exit(0);
}
console.log(
  `total: ${String(data.total)}, has_next_page: ${String(data.has_next_page)}, voci in questa pagina: ${items.length}`,
);
const byCategory = new Map<string, string[]>();
for (const item of items) {
  const category = String(item.product?.category);
  const ids = byCategory.get(category) ?? [];
  ids.push(String(item.product?.id));
  byCategory.set(category, ids);
}
for (const [category, ids] of byCategory)
  console.log(
    `  category ${category}: ${ids.length} voci, per esempio ${ids.slice(0, 3).join(', ')}`,
  );
