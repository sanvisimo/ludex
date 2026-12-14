import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  fetchNintendoWishlist,
  NintendoCurlError,
  NintendoStoreSessionError,
  NintendoWishlistTooLongError,
  parseNintendoStoreCurl,
} from './nintendo-store';

const curl = (url = 'https://store.nintendo.com/api/wishlist/v2/getWishlist') =>
  `curl '${url}' \\
  -X POST \\
  -H 'User-Agent: Mozilla/5.0 Firefox/133.0' \\
  -H 'Accept: */*' \\
  -H 'Referer: https://store.nintendo.com/it-it/account/wishlist' \\
  -H 'Cookie: usid=u1; sfrft=r1; _abck=a1'`;

describe('parseNintendoStoreCurl', () => {
  it('tiene i cookie e lo user agent, e nient’altro', () => {
    expect(parseNintendoStoreCurl(curl())).toEqual({
      cookie: 'usid=u1; sfrft=r1; _abck=a1',
      userAgent: 'Mozilla/5.0 Firefox/133.0',
    });
  });

  it('legge anche i cookie passati con -b', () => {
    const pasted = `curl 'https://store.nintendo.com/api/wishlist/v2/getWishlist' -b 'usid=u1'`;
    expect(parseNintendoStoreCurl(pasted)).toEqual({
      cookie: 'usid=u1',
      userAgent: null,
    });
  });

  it.each([
    ['not_curl', 'usid=u1; sfrft=r1'],
    ['wrong_host', curl('https://store.nintendo.com.evil.example/api')],
    ['wrong_host', curl('https://accounts.nintendo.com/api')],
    [
      'no_cookie',
      `curl 'https://store.nintendo.com/api/wishlist/v2/getWishlist' -X POST`,
    ],
  ])('rifiuta: %s', (reason, pasted) => {
    expect(() => parseNintendoStoreCurl(pasted)).toThrow(
      expect.objectContaining({ reason }) as NintendoCurlError,
    );
  });
});

describe('fetchNintendoWishlist', () => {
  const fetchMock = vi.fn();
  const session = { cookie: 'usid=u1', userAgent: 'Firefox' };
  const json = (body: unknown, status = 200) => ({
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  });

  beforeEach(() => vi.stubGlobal('fetch', fetchMock));
  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('una POST al negozio coi cookie; tiene le voci category 0, con la data', async () => {
    fetchMock.mockResolvedValueOnce(
      json({
        data: {
          total: 4,
          has_next_page: false,
          items: [
            {
              created_at: '2026-12-01T10:00:00.000Z',
              product: { category: 0, id: '70010000098072' },
            },
            {
              created_at: '2026-12-01T10:00:00.000Z',
              product: { category: 4, id: 'ee3q9j7d5s1mkyvl' },
            },
            { product: { category: 0, id: 70010000084767 } },
            { product: { category: 0, id: 'non-un-nsuid' } },
          ],
        },
      }),
    );

    await expect(fetchNintendoWishlist(session)).resolves.toEqual([
      { nsuid: '70010000098072', addedAt: new Date('2026-12-01T10:00:00Z') },
      { nsuid: '70010000084767', addedAt: null },
    ]);
    const [url, init] = fetchMock.mock.calls[0]! as [string, RequestInit];
    expect(url).toBe('https://store.nintendo.com/api/wishlist/v2/getWishlist');
    expect(init.method).toBe('POST');
    expect(init.body).toBeUndefined();
    expect(init.headers).toMatchObject({
      Cookie: 'usid=u1',
      'User-Agent': 'Firefox',
    });
  });

  it.each([401, 403, 302])(
    'HTTP %i è la sessione da ricopiare',
    async (status) => {
      fetchMock.mockResolvedValueOnce(json({}, status));
      await expect(fetchNintendoWishlist(session)).rejects.toBeInstanceOf(
        NintendoStoreSessionError,
      );
    },
  );

  it('una pagina che non è JSON è la sessione da ricopiare', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.reject(new SyntaxError('html')),
    });
    await expect(fetchNintendoWishlist(session)).rejects.toBeInstanceOf(
      NintendoStoreSessionError,
    );
  });

  it('una seconda pagina ferma tutto: la lista a metà toglierebbe voci', async () => {
    fetchMock.mockResolvedValueOnce(
      json({ data: { has_next_page: true, items: [] } }),
    );
    await expect(fetchNintendoWishlist(session)).rejects.toBeInstanceOf(
      NintendoWishlistTooLongError,
    );
  });

  it('un 500 è un errore qualsiasi, non la sessione', async () => {
    fetchMock.mockResolvedValueOnce(json({}, 500));
    await expect(fetchNintendoWishlist(session)).rejects.not.toBeInstanceOf(
      NintendoStoreSessionError,
    );
  });
});
