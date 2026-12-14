import { readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';

import { parseCurl } from './curl';

// Misura: la wishlist dell'account Nintendo si legge? Dal My Nintendo Store
// (`store.nintendo.com/api/wishlist/v2/getWishlist`), rotta interna del sito,
// non documentata. **Non scrive niente.**
//
//   pnpm --filter api nintendo:wishlist-probe /percorso/assoluto/del/file
//
// **ATTENZIONE: manda UNA richiesta a Nintendo con i cookie del tuo account**,
// cioè la sessione web intera. Non lanciarlo senza averlo concordato e non
// ripeterlo «per sicurezza»: un giro basta.
//
// Come si prepara, nel browser dove sei già dentro l'account:
//
//  1. apri la wishlist sul sito con gli strumenti di sviluppo sulla scheda Rete;
//  2. trova la richiesta a `getWishlist`, clic destro → Copia → Copia come
//     cURL (bash);
//  3. incollalo in un file **fuori da git**, e passane il percorso assoluto.
//
// Prima di mandare, tutto si controlla in locale: è un curl, va a
// `store.nintendo.com` e solo lì, e ha i cookie. Non stampa mai i valori di
// cookie e header: dei cookie i nomi, e di quelli che sono un JWT emittente,
// destinatario e scadenza, per capire quale login vuole.
//
// Risponde a: (1) la richiesta del browser, rifatta da qui, risponde? (2) di
// che forma sono le voci (nsuid, titleId, nome, regione)? (3) quale cookie fa
// l'accesso, e se è un token dell'account Nintendo come quello del nostro
// login.

const ALLOWED_HOST = 'store.nintendo.com';
// Lasciati a fetch: li calcola lui, e `zstd` non lo decomprime.
const DROPPED_HEADERS = new Set(['content-length', 'accept-encoding', 'te']);

// pnpm lancia lo script dentro `apps/api`: un percorso relativo partirebbe da lì.
const file = process.argv[2];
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
    `L'indirizzo (${target.hostname}) non è ${ALLOWED_HOST}: i cookie non escono altrove.`,
  );
if (!parsed.cookie) stop('Nel cURL non ci sono cookie.');

const method = parsed.method ?? (parsed.body ? 'POST' : 'GET');

/** Di un JWT, emittente, destinatario e scadenza: mai il token. */
function jwtInfo(value: string) {
  const parts = decodeURIComponent(value).split('.');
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

const cookies = parsed.cookie
  .split(';')
  .map((pair) => pair.trim())
  .filter(Boolean)
  .map((pair) => {
    const at = pair.indexOf('=');
    return { name: pair.slice(0, at), value: pair.slice(at + 1) };
  });

console.log(`\nrichiesta:  ${method} ${target.hostname}${target.pathname}`);
console.log(
  `corpo:      ${parsed.body ? `${parsed.body.length} caratteri` : 'nessuno'}`,
);
console.log(`header:     ${Object.keys(parsed.headers).join(', ')}`);
console.log(`cookie (${cookies.length}):`);
for (const cookie of cookies) {
  const info = jwtInfo(cookie.value);
  console.log(
    `  ${cookie.name} (${cookie.value.length} caratteri)${info ? ` — ${info}` : ''}`,
  );
}

const headers = Object.fromEntries(
  Object.entries(parsed.headers).filter(([name]) => !DROPPED_HEADERS.has(name)),
);
console.log('\n→ una richiesta a Nintendo, coi cookie');
const response = await fetch(parsed.url, {
  method,
  headers: { ...headers, cookie: parsed.cookie },
  body: parsed.body || undefined,
  redirect: 'manual',
  signal: AbortSignal.timeout(20_000),
});
const text = await response.text();
console.log(
  `HTTP ${response.status}, ${response.headers.get('content-type') ?? '?'}, ${text.length} caratteri`,
);
const setCookies = response.headers.getSetCookie().map((c) => c.split('=')[0]);
if (setCookies.length) console.log(`set-cookie: ${setCookies.join(', ')}`);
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

/** Il primo array di oggetti, cercato in profondità: le voci della lista. */
function findItems(value: unknown): Record<string, unknown>[] | null {
  if (Array.isArray(value))
    return value.length && typeof value[0] === 'object'
      ? (value as Record<string, unknown>[])
      : null;
  if (value && typeof value === 'object')
    for (const inner of Object.values(value)) {
      const items = findItems(inner);
      if (items) return items;
    }
  return null;
}

const SECRET_KEY = /token|cookie|session|auth|email|password/i;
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

console.log(`\nforma: ${shape(body)}`);
const items = findItems(body);
if (!items) {
  console.log('Nessun elenco di voci trovato.');
  process.exit(0);
}
console.log(`\nvoci: ${items.length}`);
for (const item of items.slice(0, 3))
  console.log(JSON.stringify(short(item), null, 2));
