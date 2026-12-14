import { describe, expect, it } from 'vitest';

import { nintendoOffer } from './nintendo-eshop';

// Le forme vere di `api.ec.nintendo.com/v1/price`, mercato IT, 14/12/2026.
const regular = {
  amount: '24,99 €',
  currency: 'EUR',
  raw_value: '24.99',
};

describe('nintendoOffer', () => {
  it('a prezzo pieno', () => {
    expect(
      nintendoOffer({
        title_id: 70010000033132,
        sales_status: 'onsale',
        regular_price: regular,
      }),
    ).toEqual({ amount: 24.99, regular: 24.99, currency: 'EUR', endsAt: null });
  });

  it('scontato, con la fine dello sconto', () => {
    expect(
      nintendoOffer({
        title_id: 70010000033132,
        sales_status: 'onsale',
        regular_price: regular,
        discount_price: {
          currency: 'EUR',
          raw_value: '12.49',
          end_datetime: '2026-12-20T22:59:59Z',
        },
      }),
    ).toEqual({
      amount: 12.49,
      regular: 24.99,
      currency: 'EUR',
      endsAt: '2026-12-20T22:59:59Z',
    });
  });

  it('non in vendita o sconosciuto: nessun prezzo', () => {
    expect(
      nintendoOffer({ title_id: 70010000025445, sales_status: 'not_found' }),
    ).toBeNull();
    expect(
      nintendoOffer({
        title_id: 70010000025445,
        sales_status: 'pre_order',
        regular_price: regular,
      }),
    ).toBeNull();
  });
});
