import { countedFetch } from '../lib/api-calls';

// Il catalogo pubblico di Nintendo Europa, senza account né chiavi
// (`plans/prezzi-console.md`): la ricerca per agganciare l'nsuid, e i prezzi
// per nsuid. Il mercato è fisso, come per Xbox e PSN.

export const NINTENDO_MARKET = 'IT';

const SEARCH_URL = 'https://searching.nintendo-europe.com/it/select';
const PRICE_URL = 'https://api.ec.nintendo.com/v1/price';

// Misurato con `console-prices:probe`: 50 nsuid in una richiesta.
const PRICE_BATCH = 50;
// Stretto: i prezzi li chiede l'apertura di una pagina.
const PRICE_TIMEOUT_MS = 5000;
const SEARCH_TIMEOUT_MS = 10_000;

export type NintendoHit = {
  nsuid: string;
  title: string;
  titleId: string | null;
  systems: string[];
  releaseYear: number | null;
  image: string | null;
};

type SearchDoc = {
  title?: string;
  nsuid_txt?: string[];
  application_id_s?: string;
  system_names_txt?: string[];
  dates_released_dts?: string[];
  image_url_sq_s?: string;
  type?: string;
};

const FIELDS =
  'title,nsuid_txt,application_id_s,system_names_txt,dates_released_dts,image_url_sq_s';

function toHit(doc: SearchDoc): NintendoHit | null {
  const nsuid = doc.nsuid_txt?.[0];
  if (!nsuid || !doc.title) return null;
  const date = doc.dates_released_dts?.[0];
  return {
    nsuid,
    title: doc.title,
    titleId: doc.application_id_s?.toLowerCase() ?? null,
    systems: doc.system_names_txt ?? [],
    releaseYear: date ? Number(date.slice(0, 4)) : null,
    image: doc.image_url_sq_s ?? null,
  };
}

async function query(q: string, fq: string, rows: number, fl = FIELDS) {
  const response = await countedFetch(
    'nintendo_eshop',
    `${SEARCH_URL}?${new URLSearchParams({ q, fq, rows: String(rows), fl, wt: 'json' })}`,
    {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
    },
  );
  if (!response.ok) throw new Error(`Nintendo ricerca: ${response.status}`);
  const body = (await response.json()) as {
    response?: { docs?: SearchDoc[] };
  };
  return body.response?.docs ?? [];
}

// La ricerca rende anche DLC e pacchetti con lo stesso `titleId` del gioco:
// `type:GAME` li toglie.
async function search(q: string, fq: string, rows: number) {
  return (await query(q, fq, rows))
    .map(toHit)
    .filter((hit): hit is NintendoHit => hit !== null);
}

/**
 * Le voci del catalogo europeo con questi nsuid, per nsuid. Senza `type:GAME`:
 * un DLC in wishlist va riconosciuto come tale, non cercato per nome, dove
 * troverebbe il gioco base.
 */
export async function findNintendoByNsuids(nsuids: string[]) {
  const ids = [...new Set(nsuids)].filter((id) => /^\d+$/.test(id));
  const found = new Map<string, NintendoHit & { isGame: boolean }>();
  if (!ids.length) return found;
  const docs = await query(
    '*',
    `nsuid_txt:(${ids.join(' OR ')})`,
    ids.length * 2,
    `${FIELDS},type`,
  );
  for (const doc of docs) {
    const hit = toHit(doc);
    if (!hit) continue;
    for (const nsuid of doc.nsuid_txt ?? [])
      if (ids.includes(nsuid) && !found.has(nsuid))
        found.set(nsuid, { ...hit, nsuid, isGame: doc.type === 'GAME' });
  }
  return found;
}

/** I giochi del catalogo europeo con questi `titleId`. */
export function findNintendoByTitleIds(titleIds: string[]) {
  if (!titleIds.length) return Promise.resolve([]);
  // Nel catalogo il `titleId` è minuscolo, e Solr confronta le stringhe esatte.
  const ids = [...new Set(titleIds.map((id) => id.toLowerCase()))];
  return search(
    '*',
    `type:GAME AND application_id_s:(${ids.join(' OR ')})`,
    ids.length * 2,
  );
}

/** La ricerca per nome del catalogo europeo, solo giochi. */
export function searchNintendoGames(query: string, rows = 10) {
  // Solr tratta `:`, `(`, `"` e simili come sintassi: un titolo con i due
  // punti diventerebbe un campo.
  const q = query.replace(/[^\p{L}\p{N}\s'-]+/gu, ' ').trim();
  return q ? search(q, 'type:GAME', rows) : Promise.resolve([]);
}

/** Un prezzo di adesso, nel mercato `NINTENDO_MARKET`. */
export type NintendoOffer = {
  amount: number;
  regular: number;
  currency: string;
  endsAt: string | null;
};

type Money = { currency?: string; raw_value?: string };

type PriceRow = {
  title_id?: number;
  sales_status?: string;
  regular_price?: Money;
  discount_price?: Money & { end_datetime?: string };
};

/** Il prezzo di una riga, `null` se il gioco non si compra. */
export function nintendoOffer(row: PriceRow): NintendoOffer | null {
  const regular = Number(row.regular_price?.raw_value);
  const currency = row.regular_price?.currency;
  if (row.sales_status !== 'onsale' || !Number.isFinite(regular) || !currency)
    return null;
  const discounted = Number(row.discount_price?.raw_value);
  if (row.discount_price && Number.isFinite(discounted) && discounted < regular)
    return {
      amount: discounted,
      regular,
      currency,
      endsAt: row.discount_price.end_datetime ?? null,
    };
  return { amount: regular, regular, currency, endsAt: null };
}

/**
 * I prezzi di adesso, in blocchi da 50. Un nsuid che non si compra o che il
 * negozio non conosce (`not_found`) ha `null`.
 */
export async function fetchNintendoPrices(
  nsuids: string[],
): Promise<Map<string, NintendoOffer | null>> {
  const out = new Map<string, NintendoOffer | null>();
  for (let i = 0; i < nsuids.length; i += PRICE_BATCH) {
    const page = nsuids.slice(i, i + PRICE_BATCH);
    const response = await countedFetch(
      'nintendo_eshop',
      `${PRICE_URL}?${new URLSearchParams({
        country: NINTENDO_MARKET,
        lang: 'it',
        ids: page.join(','),
      })}`,
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(PRICE_TIMEOUT_MS),
      },
    );
    if (!response.ok) throw new Error(`Nintendo prezzi: ${response.status}`);
    const body = (await response.json()) as { prices?: PriceRow[] };
    const found = new Map(
      (body.prices ?? []).map((row) => [String(row.title_id), row]),
    );
    for (const nsuid of page) {
      const row = found.get(nsuid);
      out.set(nsuid, row ? nintendoOffer(row) : null);
    }
  }
  return out;
}

export const nintendoStoreUrl = (nsuid: string) =>
  `https://ec.nintendo.com/${NINTENDO_MARKET}/it/titles/${nsuid}`;
