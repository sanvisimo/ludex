import type { GamePrice, GamePrices, Store, StorePrice } from '@repo/contracts';

export type CardOffer =
  { source: 'itad'; price: GamePrice } | { source: 'store'; price: StorePrice };

const CONSOLE_STORES: readonly Store[] = ['psn', 'xbox', 'nintendo'];

/**
 * Il prezzo che la card ha posto per mostrare. Nella fascia di un negozio
 * conta il prezzo di quel negozio: in quella PlayStation una chiave PC non è
 * l'offerta che si cerca. Una fascia console senza il suo prezzo resta vuota;
 * una dei negozi PC mostra ITAD. Altrove vince il più basso, ITAD a parità.
 */
export function pickCardPrice(
  prices: GamePrices | undefined,
  store?: Store,
): CardOffer | null {
  if (!prices) return null;
  const itad: CardOffer | null = prices.itad
    ? { source: 'itad', price: prices.itad }
    : null;

  if (store) {
    const own = prices.stores.find((row) => row.store === store);
    if (own) return { source: 'store', price: own };
    return CONSOLE_STORES.includes(store) ? null : itad;
  }

  let best: CardOffer | null = prices.itad?.current ? itad : null;
  let bestAmount = prices.itad?.current?.amount ?? Infinity;
  for (const row of prices.stores) {
    if (row.amount < bestAmount) {
      best = { source: 'store', price: row };
      bestAmount = row.amount;
    }
  }
  return best ?? itad;
}

/** Lo sconto in percentuale, arrotondato; 0 senza sconto. */
export function discountPercent(price: StorePrice): number {
  if (price.regular <= price.amount || price.regular === 0) return 0;
  return Math.round((1 - price.amount / price.regular) * 100);
}
