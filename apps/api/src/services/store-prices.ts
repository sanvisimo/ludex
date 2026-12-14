import {
  storePageUrl,
  type GamePrices,
  type StorePrice,
} from '@repo/contracts';
import { db, schema } from '@repo/db';
import { and, eq, inArray, isNotNull } from '@repo/db/orm';

import {
  fetchNintendoPrices,
  nintendoStoreUrl,
} from '../external/nintendo-eshop';
import { fetchPsnConceptPrice } from '../external/psn';
import { fetchXboxPrices } from '../external/xbox';
import { cacheGet, cacheSet } from '../lib/redis';
import { findGamePrices } from './itad';

// I prezzi delle console, dai cataloghi pubblici dei negozi
// (`plans/prezzi-console.md`). Come ITAD, il prezzo non si salva: sta in Redis
// tre ore, per negozio e id, e si ricorda anche «non si compra», o un gioco
// tolto dal negozio si richiederebbe a ogni apertura.

const PRICE_TTL_SECONDS = 3 * 60 * 60;
const NONE = 'none';

// PSN non ha una richiesta in blocco: una per concept. Sulle card della
// wishlist si chiedono al più questi concept non in cache per chiamata, pochi
// alla volta; gli altri aspettano la chiamata dopo. Il limite di Sony non lo
// conosciamo.
export const PSN_MAX_PER_CALL = 30;
const PSN_CONCURRENCY = 4;

const XBOX_PRODUCT_ID = /^[0-9A-Z]{12}$/;
const PSN_CONCEPT_ID = /^\d+$/;
const PSN_CONCEPT_URL = /\/concept\/(\d+)/;

type ConsoleStore = StorePrice['store'];

type Offer = {
  amount: number;
  regular: number;
  currency: string;
  endsAt: string | null;
};

type ConsoleIds = { xbox: string[]; psn: string[]; nintendo: string | null };

/**
 * Gli id che servono al prezzo, per gioco. Xbox: il `productId`, che arriva
 * dall'import o da IGDB. PSN: il concept, da `external_ids` (IGDB o l'elenco
 * dei giocati) e se no dal link al PS Store che IGDB dà fra i siti del gioco;
 * il `titleId` della libreria non serve, nessuna pagina del negozio lo usa.
 * Nintendo: l'nsuid agganciato dall'enrichment (`nintendo_eshop`).
 */
async function consoleIds(gameIds: string[]) {
  const ids = new Map<string, ConsoleIds>(
    gameIds.map((gameId) => [gameId, { xbox: [], psn: [], nintendo: null }]),
  );
  if (!gameIds.length) return ids;

  const rows = await db
    .select({
      gameId: schema.externalIds.gameId,
      source: schema.externalIds.source,
      externalId: schema.externalIds.externalId,
    })
    .from(schema.externalIds)
    .where(
      and(
        inArray(schema.externalIds.gameId, gameIds),
        inArray(schema.externalIds.source, ['xbox', 'psn']),
      ),
    );
  for (const row of rows) {
    const entry = ids.get(row.gameId)!;
    if (row.source === 'xbox' && XBOX_PRODUCT_ID.test(row.externalId)) {
      entry.xbox.push(row.externalId);
    }
    if (row.source === 'psn' && PSN_CONCEPT_ID.test(row.externalId)) {
      entry.psn.push(row.externalId);
    }
  }

  const sites = await db
    .select({ id: schema.games.id, websites: schema.games.websites })
    .from(schema.games)
    .where(inArray(schema.games.id, gameIds));
  for (const game of sites) {
    const entry = ids.get(game.id)!;
    for (const site of game.websites ?? []) {
      const concept =
        site.type === 'psn' ? PSN_CONCEPT_URL.exec(site.url)?.[1] : undefined;
      if (concept) entry.psn.push(concept);
    }
  }

  const nsuids = await db
    .select({
      gameId: schema.gameSources.gameId,
      nsuid: schema.gameSources.externalId,
    })
    .from(schema.gameSources)
    .where(
      and(
        inArray(schema.gameSources.gameId, gameIds),
        eq(schema.gameSources.source, 'nintendo_eshop'),
        isNotNull(schema.gameSources.externalId),
      ),
    );
  for (const row of nsuids) ids.get(row.gameId)!.nintendo = row.nsuid;

  for (const entry of ids.values()) {
    entry.xbox = [...new Set(entry.xbox)].sort();
    entry.psn = [...new Set(entry.psn)];
  }
  return ids;
}

const cacheKey = (store: ConsoleStore, id: string) => `price:${store}:${id}`;

/**
 * Le offerte di questi id, dalla cache dove ci sono e dal negozio per gli
 * altri. Un id che il negozio non ha detto — è giù, o non è stato chiesto —
 * manca dalla mappa e non si scrive in cache.
 */
async function cachedOffers(
  store: ConsoleStore,
  ids: string[],
  fetchMissing: (ids: string[]) => Promise<Map<string, Offer | null>>,
) {
  const offers = new Map<string, Offer | null>();
  const missing: string[] = [];
  for (const id of new Set(ids)) {
    const cached = await cacheGet(cacheKey(store, id));
    if (cached === null) missing.push(id);
    else offers.set(id, cached === NONE ? null : (JSON.parse(cached) as Offer));
  }
  if (!missing.length) return offers;

  let fetched: Map<string, Offer | null>;
  try {
    fetched = await fetchMissing(missing);
  } catch (error) {
    console.log(`prezzi ${store}: non letti: ${String(error)}`);
    return offers;
  }
  for (const [id, offer] of fetched) {
    offers.set(id, offer);
    await cacheSet(
      cacheKey(store, id),
      offer ? JSON.stringify(offer) : NONE,
      PRICE_TTL_SECONDS,
    );
  }
  return offers;
}

async function fetchPsnPrices(conceptIds: string[], limit: number) {
  const out = new Map<string, Offer | null>();
  const queue = conceptIds.slice(0, limit);
  const worker = async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      try {
        out.set(id, await fetchPsnConceptPrice(id));
      } catch (error) {
        console.log(`prezzi psn: ${id} non letto: ${String(error)}`);
      }
    }
  };
  await Promise.all(Array.from({ length: PSN_CONCURRENCY }, worker));
  return out;
}

function toStorePrice(
  store: ConsoleStore,
  url: string | null,
  offer: Offer,
): StorePrice | null {
  return url ? { store, url, ...offer } : null;
}

/**
 * Le righe delle console, per gioco: una per negozio in cui il gioco ha un id
 * e un prezzo. Su Xbox, se il gioco ha più prodotti, vale il più economico;
 * su PSN conta il primo concept. Non lancia mai: un negozio giù è una riga che
 * manca.
 */
export async function findStorePrices(
  gameIds: string[],
  psnLimit = PSN_MAX_PER_CALL,
): Promise<Map<string, StorePrice[]>> {
  const ids = await consoleIds(gameIds);
  const all = [...ids.values()];

  const [xbox, psn, nintendo] = await Promise.all([
    cachedOffers(
      'xbox',
      all.flatMap((entry) => entry.xbox),
      fetchXboxPrices,
    ),
    cachedOffers(
      'psn',
      all.flatMap((entry) => entry.psn.slice(0, 1)),
      (missing) => fetchPsnPrices(missing, psnLimit),
    ),
    cachedOffers(
      'nintendo',
      all.flatMap((entry) => (entry.nintendo ? [entry.nintendo] : [])),
      fetchNintendoPrices,
    ),
  ]);

  const prices = new Map<string, StorePrice[]>();
  for (const [gameId, entry] of ids) {
    const rows: StorePrice[] = [];

    const concept = entry.psn[0];
    const psnOffer = concept ? psn.get(concept) : null;
    if (concept && psnOffer) {
      const row = toStorePrice(
        'psn',
        storePageUrl('psn', `concept/${concept}`),
        psnOffer,
      );
      if (row) rows.push(row);
    }

    let cheapest: { id: string; offer: Offer } | null = null;
    for (const id of entry.xbox) {
      const offer = xbox.get(id);
      if (offer && (!cheapest || offer.amount < cheapest.offer.amount)) {
        cheapest = { id, offer };
      }
    }
    if (cheapest) {
      const row = toStorePrice(
        'xbox',
        storePageUrl('xbox', cheapest.id),
        cheapest.offer,
      );
      if (row) rows.push(row);
    }

    const nintendoOffer = entry.nintendo ? nintendo.get(entry.nintendo) : null;
    if (entry.nintendo && nintendoOffer) {
      rows.push({
        store: 'nintendo',
        url: nintendoStoreUrl(entry.nintendo),
        ...nintendoOffer,
      });
    }

    prices.set(gameId, rows);
  }
  return prices;
}

/** Tutte le righe dei prezzi, ITAD e console, per le card delle liste. */
export async function findPrices(
  gameIds: string[],
): Promise<Map<string, GamePrices>> {
  const [itad, stores] = await Promise.all([
    findGamePrices(gameIds),
    findStorePrices(gameIds),
  ]);
  return new Map(
    gameIds.map((gameId) => [
      gameId,
      { itad: itad.get(gameId) ?? null, stores: stores.get(gameId) ?? [] },
    ]),
  );
}

/** Le righe dei prezzi della pagina del gioco: vedi `findPrices`. */
export async function findPrice(gameId: string): Promise<GamePrices> {
  return (await findPrices([gameId])).get(gameId)!;
}
