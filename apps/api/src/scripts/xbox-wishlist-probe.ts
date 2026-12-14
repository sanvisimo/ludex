import '../env';

import { createHash, randomUUID } from 'node:crypto';

import { db, schema } from '@repo/db';
import { eq } from '@repo/db/orm';

import { openXboxSession } from '../external/xbox';
import { xboxCredentials } from '../services/store-accounts';

// Misura la wishlist di Xbox: si legge col token che Ludex ha già, anche quando
// la lista è **privata**? Senza login la lista pubblica si legge (provato il
// 14/12/2026 su `emerald.xboxservices.com/xboxcomfd/wishlist/<id>`); qui si
// prova la strada dell'account collegato. Il piano è plans/xbox-wishlist.md.
//
//   pnpm --filter api xbox:wishlist-probe <wishlistId> [--account=<uuid>]
//
// L'id è quello del link di condivisione: `GET …/wishlist` senza id risponde
// 404 vuoto con entrambi gli XSTS (misurato il 14/12/2026).
//
// **Parla con Microsoft usando l'account collegato**, con l'identità del client
// di xbox.com, come `xbox:probe`: lanciarlo una volta, non «per sicurezza».
// Prima di lanciarlo la wishlist va rimessa **privata** su xbox.com, o un 200
// non dimostra che il token basta.
//
// Usa l'account Xbox del database di sviluppo, senza un login nuovo:
// `xboxCredentials` rinnova il token come l'import e salva il refresh token
// nuovo (su Xbox cambia a ogni rinnovo). È l'unica scrittura.
//
//  0. in locale, senza richieste: l'id è lo SHA-256 dello xuid più l'indice
//     della lista? Stampa solo quale variante coincide
//  1. GET …/wishlist/<id> con l'XSTS del negozio (`mp.microsoft.com`), quello
//     che emerald accetta già per `productActions`
//  2. la stessa con l'XSTS di Xbox Live, solo se la 1 non dà 200
//
// Non stampa token, gamertag né xuid.

const BASE = 'https://emerald.xboxservices.com/xboxcomfd/wishlist';
const LOCALE = 'it-IT';

const args = process.argv.slice(2);
const wishlistId = args.find((a) => !a.startsWith('--'));
if (!wishlistId) {
  console.error('manca l’id della wishlist: è nel link di condivisione');
  process.exit(1);
}
const accountId = args
  .find((a) => a.startsWith('--account='))
  ?.slice('--account='.length);

const accounts = await db.query.storeAccounts.findMany({
  where: eq(schema.storeAccounts.store, 'xbox'),
});
const account = accountId
  ? accounts.find((a) => a.id === accountId)
  : accounts.length === 1
    ? accounts[0]
    : undefined;
if (!account) {
  console.error(
    accounts.length === 0
      ? 'nessun account Xbox collegato nel database'
      : `scegli l’account con --account=<uuid>:\n${accounts.map((a) => `  ${a.id}`).join('\n')}`,
  );
  process.exit(1);
}

const credentials = await xboxCredentials(account);
const session = await openXboxSession(credentials.accessToken);

type Product = Record<string, unknown> & { addedDate?: string };
type Wishlist = {
  id?: string;
  isDefault?: boolean;
  products?: Product[];
  settings?: { visibility?: string };
};
type Body = { wishlists?: Wishlist[]; productSummaries?: unknown[] };

async function probe(
  label: string,
  url: string,
  authorization: string,
): Promise<boolean> {
  const response = await fetch(url, {
    headers: {
      Authorization: authorization,
      'x-ms-api-version': '1.0',
      'MS-CV': `${randomUUID().replaceAll('-', '').toUpperCase()}.0`,
      Accept: 'application/json',
    },
    redirect: 'manual',
    signal: AbortSignal.timeout(20_000),
  });
  const text = await response.text();
  console.log(`\n${label}`);
  console.log(`  stato:         ${response.status}`);
  console.log(`  content-type:  ${response.headers.get('content-type')}`);
  console.log(`  byte:          ${text.length}`);

  let body: Body;
  try {
    body = JSON.parse(text) as Body;
  } catch {
    console.log(`  non è JSON, inizio del corpo:\n    ${text.slice(0, 300)}`);
    return false;
  }
  if (!response.ok) {
    console.log(`  corpo:         ${text.slice(0, 300)}`);
    return false;
  }

  const lists = body.wishlists ?? [];
  console.log(`  chiavi:        ${Object.keys(body).join(', ')}`);
  console.log(`  liste:         ${lists.length}`);
  for (const list of lists) {
    const products = list.products ?? [];
    const dated = products.filter((p) => p.addedDate).length;
    console.log(
      `  - default=${list.isDefault} visibilità=${list.settings?.visibility} ` +
        `giochi=${products.length} con addedDate=${dated} ` +
        `stesso id del link=${list.id === wishlistId}`,
    );
    if (products[0])
      console.log(
        `    campi di una voce: ${Object.keys(products[0]).join(', ')}`,
      );
  }
  console.log(`  productSummaries: ${body.productSummaries?.length ?? 0}`);
  return true;
}

const hash = wishlistId.slice(0, 64).toUpperCase();
const xuid = BigInt(session.xuid);
const be = Buffer.alloc(8);
be.writeBigUInt64BE(xuid);
const le = Buffer.alloc(8);
le.writeBigUInt64LE(xuid);
const candidates: [string, string | Buffer][] = [
  ['xuid decimale', session.xuid],
  ['xuid esadecimale minuscolo', xuid.toString(16)],
  ['xuid esadecimale maiuscolo', xuid.toString(16).toUpperCase()],
  ['xuid 8 byte big-endian', be],
  ['xuid 8 byte little-endian', le],
];
const match = candidates.find(
  ([, input]) =>
    createHash('sha256').update(input).digest('hex').toUpperCase() === hash,
);
console.log('\n0. id dallo xuid, in locale');
console.log(`  coincide:      ${match ? match[0] : 'nessuna variante'}`);
console.log(`  suffisso:      ${wishlistId.slice(64) || '(nessuno)'}`);

const url = `${BASE}/${encodeURIComponent(wishlistId)}?locale=${LOCALE}`;
if (!(await probe('1. wishlist/<id>, XSTS del negozio', url, session.store))) {
  await probe('2. wishlist/<id>, XSTS di Xbox Live', url, session.live);
}

process.exit(0);
