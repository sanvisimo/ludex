import { describe, expect, it } from 'vitest';

import { platformIcon } from './platform-family';

describe('platformIcon', () => {
  it('dà il marchio alle famiglie che lo hanno', () => {
    expect(platformIcon({ slug: 'sony_playstation5', name: 'PS5' })).toEqual({
      kind: 'brand',
      brand: 'psn',
    });
    expect(platformIcon({ slug: 'xbox360', name: 'Xbox 360' })).toEqual({
      kind: 'brand',
      brand: 'xbox',
    });
    expect(platformIcon({ slug: 'nintendo_switch', name: 'Switch' })).toEqual({
      kind: 'brand',
      brand: 'nintendo',
    });
  });

  it('riconosce Android e iOS dal nome, perché arrivano senza slug', () => {
    expect(platformIcon({ slug: null, name: 'iOS' })).toEqual({
      kind: 'brand',
      brand: 'app_store',
    });
    expect(platformIcon({ slug: null, name: 'Android' })).toEqual({
      kind: 'brand',
      brand: 'google_play',
    });
    expect(platformIcon({ slug: null, name: 'Web browser' })).toEqual({
      kind: 'other',
    });
  });

  it('distingue i computer dal resto, senza scambiare l’MSX per una Xbox', () => {
    expect(platformIcon({ slug: 'pc_linux', name: 'PC (Linux)' })).toEqual({
      kind: 'computer',
    });
    expect(platformIcon({ slug: 'macintosh', name: 'Macintosh' })).toEqual({
      kind: 'computer',
    });
    expect(platformIcon({ slug: 'microsoft_msx', name: 'MSX' })).toEqual({
      kind: 'other',
    });
    expect(platformIcon({ slug: 'sega_saturn', name: 'Saturn' })).toEqual({
      kind: 'other',
    });
  });
});
