import { db, schema } from '@repo/db';
import { eq } from '@repo/db/orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createGame, setSource } from '../../test/factories';
import { fetchNintendoPrices } from '../external/nintendo-eshop';
import { fetchPsnConceptPrice } from '../external/psn';
import { fetchXboxPrices } from '../external/xbox';
import { findGamePrices } from './itad';
import { findPrices, findStorePrices } from './store-prices';

// Redis in memoria, come nei test di ITAD: il Redis di sviluppo è uno solo.
const redis = vi.hoisted(() => ({ values: new Map<string, string>() }));

vi.mock('../lib/redis', () => ({
  cacheGet: async (key: string) => redis.values.get(key) ?? null,
  cacheSet: async (key: string, value: string) => {
    redis.values.set(key, value);
  },
}));

vi.mock('../external/xbox', () => ({ fetchXboxPrices: vi.fn() }));
vi.mock('../external/psn', () => ({ fetchPsnConceptPrice: vi.fn() }));
vi.mock('../external/nintendo-eshop', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../external/nintendo-eshop')>()),
  fetchNintendoPrices: vi.fn(),
}));
vi.mock('./itad', () => ({ findGamePrices: vi.fn() }));

const offer = (amount: number, regular = amount) => ({
  amount,
  regular,
  currency: 'EUR',
  endsAt: null,
});

function link(gameId: string, source: 'xbox' | 'psn', externalId: string) {
  return db.insert(schema.externalIds).values({ gameId, source, externalId });
}

beforeEach(() => {
  redis.values.clear();
  vi.mocked(fetchXboxPrices).mockImplementation(
    async (ids) => new Map(ids.map((id) => [id, null])),
  );
  vi.mocked(fetchPsnConceptPrice).mockResolvedValue(null);
  vi.mocked(fetchNintendoPrices).mockImplementation(
    async (ids) => new Map(ids.map((id) => [id, null])),
  );
});

describe('findStorePrices', () => {
  it("dà la riga Nintendo dall'nsuid agganciato, dopo PSN e Xbox", async () => {
    const game = await createGame();
    await link(game.id, 'xbox', '9NKX70BBCDRN');
    await setSource({
      gameId: game.id,
      source: 'nintendo_eshop',
      status: 'ok',
      externalId: '70010000033132',
    });
    vi.mocked(fetchXboxPrices).mockResolvedValue(
      new Map([['9NKX70BBCDRN', offer(19.99)]]),
    );
    vi.mocked(fetchNintendoPrices).mockResolvedValue(
      new Map([
        [
          '70010000033132',
          { ...offer(12.49, 24.99), endsAt: '2026-12-20T22:59:59Z' },
        ],
      ]),
    );

    const rows = (await findStorePrices([game.id])).get(game.id)!;

    expect(rows.map((row) => row.store)).toEqual(['xbox', 'nintendo']);
    expect(rows[1]).toEqual({
      store: 'nintendo',
      url: 'https://ec.nintendo.com/IT/it/titles/70010000033132',
      amount: 12.49,
      regular: 24.99,
      currency: 'EUR',
      endsAt: '2026-12-20T22:59:59Z',
    });

    // Dalla cache la seconda volta, anche per Nintendo.
    await findStorePrices([game.id]);
    expect(fetchNintendoPrices).toHaveBeenCalledTimes(1);
  });

  it('un nsuid non in vendita non dà la riga', async () => {
    const game = await createGame();
    await setSource({
      gameId: game.id,
      source: 'nintendo_eshop',
      status: 'ok',
      externalId: '70010000000001',
    });

    expect((await findStorePrices([game.id])).get(game.id)).toEqual([]);
  });

  it('dà la riga Xbox dal productId, e il titleId PSN non lo usa', async () => {
    const game = await createGame();
    await link(game.id, 'xbox', '9NKX70BBCDRN');
    await link(game.id, 'psn', 'CUSA12555_00');
    vi.mocked(fetchXboxPrices).mockResolvedValue(
      new Map([['9NKX70BBCDRN', offer(27.99, 69.99)]]),
    );

    const prices = await findStorePrices([game.id]);

    expect(prices.get(game.id)).toEqual([
      {
        store: 'xbox',
        url: 'https://www.xbox.com/games/store/x/9NKX70BBCDRN',
        ...offer(27.99, 69.99),
      },
    ]);
    expect(fetchPsnConceptPrice).not.toHaveBeenCalled();
  });

  it('su Xbox, con più prodotti, vale il più economico', async () => {
    const game = await createGame();
    await link(game.id, 'xbox', '9AAAAAAAAAAA');
    await link(game.id, 'xbox', '9BBBBBBBBBBB');
    vi.mocked(fetchXboxPrices).mockResolvedValue(
      new Map([
        ['9AAAAAAAAAAA', offer(59.99)],
        ['9BBBBBBBBBBB', offer(19.99)],
      ]),
    );

    const [row] = (await findStorePrices([game.id])).get(game.id)!;
    expect(row).toMatchObject({ amount: 19.99 });
    expect(row!.url).toContain('9BBBBBBBBBBB');
  });

  it('prende il concept PSN anche dal link IGDB al PS Store', async () => {
    const game = await createGame();
    await db
      .update(schema.games)
      .set({
        websites: [
          {
            type: 'psn',
            url: 'https://store.playstation.com/en-gb/concept/232374',
          },
        ],
      })
      .where(eq(schema.games.id, game.id));
    vi.mocked(fetchPsnConceptPrice).mockResolvedValue(offer(9.99, 39.99));

    const prices = await findStorePrices([game.id]);

    expect(fetchPsnConceptPrice).toHaveBeenCalledWith('232374');
    expect(prices.get(game.id)).toEqual([
      {
        store: 'psn',
        url: 'https://store.playstation.com/it-it/concept/232374',
        ...offer(9.99, 39.99),
      },
    ]);
  });

  it('ricorda anche «non si compra», e non richiede', async () => {
    const game = await createGame();
    await link(game.id, 'psn', '10000470');

    await findStorePrices([game.id]);
    await findStorePrices([game.id]);

    expect(fetchPsnConceptPrice).toHaveBeenCalledTimes(1);
  });

  it('con il negozio giù la riga manca, e niente finisce in cache', async () => {
    const game = await createGame();
    await link(game.id, 'xbox', '9NKX70BBCDRN');
    vi.mocked(fetchXboxPrices).mockRejectedValue(new Error('503'));

    expect((await findStorePrices([game.id])).get(game.id)).toEqual([]);
    expect(redis.values.size).toBe(0);
  });

  it('chiede a PSN al più il limite per chiamata, e il resto alla prossima', async () => {
    const games = await Promise.all(
      Array.from({ length: 3 }, () => createGame()),
    );
    await Promise.all(
      games.map((game, i) => link(game.id, 'psn', String(100 + i))),
    );
    const ids = games.map((game) => game.id);

    const first = await findStorePrices(ids, 2);
    expect(fetchPsnConceptPrice).toHaveBeenCalledTimes(2);
    expect([...first.values()].filter((rows) => rows.length)).toHaveLength(0);

    await findStorePrices(ids, 2);
    expect(fetchPsnConceptPrice).toHaveBeenCalledTimes(3);
  });
});

describe('findPrices', () => {
  it('mette insieme la riga di ITAD e quelle delle console', async () => {
    const game = await createGame();
    await link(game.id, 'xbox', '9NKX70BBCDRN');
    const itad = { url: 'https://isthereanydeal.com/', current: null };
    vi.mocked(findGamePrices).mockResolvedValue(new Map([[game.id, itad]]));
    vi.mocked(fetchXboxPrices).mockResolvedValue(
      new Map([['9NKX70BBCDRN', offer(27.99, 69.99)]]),
    );

    const prices = await findPrices([game.id]);

    expect(prices.get(game.id)).toEqual({
      itad,
      stores: [expect.objectContaining({ store: 'xbox', amount: 27.99 })],
    });
  });
});
