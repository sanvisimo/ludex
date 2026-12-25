import { describe, expect, it } from 'vitest';

import { activeBanner } from './banners';

describe('banner attivo', () => {
  it('il Wrapped 2026 parte il primo dicembre', () => {
    expect(activeBanner(new Date(2026, 10, 30, 23, 59))).toBeNull();
    expect(activeBanner(new Date(2026, 11, 1))).toBe('wrapped-2026');
  });

  it('passa Capodanno e resta per tutto il 6 gennaio', () => {
    expect(activeBanner(new Date(2027, 0, 1))).toBe('wrapped-2026');
    expect(activeBanner(new Date(2027, 0, 6, 23, 59, 59))).toBe('wrapped-2026');
    expect(activeBanner(new Date(2027, 0, 7))).toBeNull();
  });
});
