import type { GamePrices, StorePrice } from '@repo/contracts';
import { describe, expect, it } from 'vitest';

import { discountPercent, pickCardPrice } from './card-price';

const itad = (amount: number | null): GamePrices['itad'] => ({
  url: 'https://isthereanydeal.com/game/x/',
  current:
    amount === null
      ? null
      : { amount, currency: 'EUR', shop: 'Fanatical', historicalLow: false },
});

const store = (
  name: StorePrice['store'],
  amount: number,
  regular = amount,
): StorePrice => ({
  store: name,
  url: `https://${name}.example/x`,
  amount,
  regular,
  currency: 'EUR',
  endsAt: null,
});

describe('il prezzo della card', () => {
  it('nella fascia PlayStation il prezzo PSN, anche se una chiave PC costa meno', () => {
    const prices = { itad: itad(10), stores: [store('psn', 30)] };
    expect(pickCardPrice(prices, 'psn')).toEqual({
      source: 'store',
      price: prices.stores[0],
    });
  });

  it('una fascia console senza il suo prezzo resta vuota', () => {
    const prices = { itad: itad(10), stores: [store('xbox', 20)] };
    expect(pickCardPrice(prices, 'psn')).toBeNull();
  });

  it('nelle fasce dei negozi PC, ITAD', () => {
    const prices = { itad: itad(25), stores: [store('psn', 5)] };
    expect(pickCardPrice(prices, 'steam')).toEqual({
      source: 'itad',
      price: prices.itad,
    });
  });

  it('nelle liste a mano il più basso, ITAD a parità', () => {
    expect(
      pickCardPrice({ itad: itad(20), stores: [store('psn', 9.99)] })?.source,
    ).toBe('store');
    expect(
      pickCardPrice({ itad: itad(9.99), stores: [store('psn', 9.99)] })?.source,
    ).toBe('itad');
  });

  it('senza nessun prezzo resta la riga di ITAD, se c’è', () => {
    const prices = { itad: itad(null), stores: [] };
    expect(pickCardPrice(prices)).toEqual({
      source: 'itad',
      price: prices.itad,
    });
    expect(pickCardPrice({ itad: null, stores: [] })).toBeNull();
    expect(pickCardPrice(undefined)).toBeNull();
  });
});

describe('lo sconto', () => {
  it('arrotondato, e zero senza sconto', () => {
    expect(discountPercent(store('psn', 4.99, 19.99))).toBe(75);
    expect(discountPercent(store('psn', 19.99))).toBe(0);
    expect(discountPercent(store('psn', 0, 0))).toBe(0);
  });
});
