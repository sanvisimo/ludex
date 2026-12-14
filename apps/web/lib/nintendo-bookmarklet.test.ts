import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  nintendoBookmarklet,
  readNintendoWishlistHash,
} from './nintendo-bookmarklet';

const messages = {
  wrongPage: 'Apri la wishlist su store.nintendo.com',
  notLoggedIn: 'Entra nel negozio, l’80% delle volte è questo',
  failed: 'Qualcosa non va',
};
const ACCOUNT = '0b5f6c1e-6f0a-4b8e-9d4c-2a1e3f4b5c6d';

/** Fa girare il preferito come lo farebbe il browser, sulla pagina data. */
async function click(hostname: string, response: unknown) {
  const href = nintendoBookmarklet({
    origin: 'https://pilecue.com',
    accountId: ACCOUNT,
    messages,
  });
  expect(href.startsWith('javascript:')).toBe(true);
  const location = { hostname, href: '' };
  const alert = vi.fn();
  vi.stubGlobal('location', location);
  vi.stubGlobal('alert', alert);
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockImplementation(() =>
        response instanceof Error
          ? Promise.reject(response)
          : Promise.resolve(response),
      ),
  );
  const code = decodeURIComponent(href.slice('javascript:'.length));
  // Il preferito non rende la promessa: si aspetta che abbia finito.
  new Function(code)();
  await vi.waitFor(() => {
    if (!location.href && !alert.mock.calls.length) throw new Error('attesa');
  });
  return { location, alert, fetch: vi.mocked(globalThis.fetch) };
}

const ok = (data: unknown) => ({
  ok: true,
  status: 200,
  json: () => Promise.resolve({ data }),
});

describe('nintendoBookmarklet', () => {
  beforeEach(() => vi.unstubAllGlobals());
  afterEach(() => vi.unstubAllGlobals());

  it('sul negozio legge la wishlist e torna a PileCue con le sole voci category 0', async () => {
    const { location, alert, fetch } = await click(
      'store.nintendo.com',
      ok({
        total: 4,
        has_next_page: false,
        items: [
          {
            created_at: '2026-12-01T10:00:00.000Z',
            product: { category: 0, id: '70010000098072' },
          },
          { product: { category: 4, id: 'ee3q9j7d5s1mkyvl' } },
          { product: { category: 0, id: 70010000084767 } },
        ],
      }),
    );

    expect(alert).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledWith(
      '/api/wishlist/v2/getWishlist',
      expect.objectContaining({ method: 'POST' }),
    );
    const url = new URL(location.href);
    expect(url.origin + url.pathname).toBe(
      'https://pilecue.com/account/libraries',
    );
    expect(readNintendoWishlistHash(url.hash)).toEqual({
      accountId: ACCOUNT,
      nintendo: {
        hasNextPage: false,
        items: [
          { nsuid: '70010000098072', addedAt: '2026-12-01T10:00:00.000Z' },
          { nsuid: '70010000084767', addedAt: null },
        ],
      },
    });
  });

  it('fuori dal negozio lo dice e non chiede niente', async () => {
    const { location, alert, fetch } = await click('pilecue.com', ok({}));
    expect(alert).toHaveBeenCalledWith(messages.wrongPage);
    expect(fetch).not.toHaveBeenCalled();
    expect(location.href).toBe('');
  });

  it.each([
    [{ ok: false, status: 401, json: () => Promise.resolve({}) }],
    [{ ok: false, status: 302, json: () => Promise.reject(new Error()) }],
  ])('un rifiuto del negozio dice di entrare', async (response) => {
    const { alert, location } = await click('store.nintendo.com', response);
    expect(alert).toHaveBeenCalledWith(messages.notLoggedIn);
    expect(location.href).toBe('');
  });

  it('una rete che cade dice che qualcosa non va', async () => {
    const { alert } = await click('store.nintendo.com', new Error('rete'));
    expect(alert).toHaveBeenCalledWith(messages.failed);
  });

  it('porta has_next_page, perché il server si fermi', async () => {
    const { location } = await click(
      'store.nintendo.com',
      ok({ has_next_page: true, items: [] }),
    );
    expect(
      readNintendoWishlistHash(new URL(location.href).hash)?.nintendo,
    ).toEqual({ hasNextPage: true, items: [] });
  });
});

describe('readNintendoWishlistHash', () => {
  const hash = (value: unknown) =>
    `#nintendo-wishlist=${encodeURIComponent(JSON.stringify(value))}`;

  it('ignora un frammento che non è il suo, o rotto', () => {
    expect(readNintendoWishlistHash('')).toBeNull();
    expect(readNintendoWishlistHash('#altro=1')).toBeNull();
    expect(readNintendoWishlistHash('#nintendo-wishlist=%7B')).toBeNull();
    expect(readNintendoWishlistHash(hash({ n: false, i: [] }))).toBeNull();
  });

  it('scarta le voci che non sono un nsuid', () => {
    expect(
      readNintendoWishlistHash(
        hash({
          a: ACCOUNT,
          n: false,
          i: [['70010000098072', 7], ['ee3q9j7d5s1mkyvl', null], 'rotto'],
        }),
      ),
    ).toEqual({
      accountId: ACCOUNT,
      nintendo: {
        hasNextPage: false,
        items: [{ nsuid: '70010000098072', addedAt: null }],
      },
    });
  });
});
