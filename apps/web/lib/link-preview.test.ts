import { describe, expect, it } from 'vitest';

import { absoluteUrl, previewMeta, shortDescription } from './link-preview';

describe("l'anteprima di un link", () => {
  it("completa un percorso con l'origine e lascia stare un indirizzo intero", () => {
    expect(absoluteUrl('https://pilecue.com', '/og-image.png')).toBe(
      'https://pilecue.com/og-image.png',
    );
    expect(
      absoluteUrl('https://pilecue.com', 'https://images.igdb.com/a.jpg'),
    ).toBe('https://images.igdb.com/a.jpg');
  });

  it("taglia una descrizione lunga all'ultima parola intera", () => {
    const text = 'parola '.repeat(60);
    const short = shortDescription(text, 50);
    expect(short.length).toBeLessThanOrEqual(50);
    expect(short).toMatch(/parola…$/);
    expect(shortDescription('  breve   e basta ')).toBe('breve e basta');
  });

  it("senza immagine usa quella di PileCue, con l'indirizzo assoluto", () => {
    const meta = previewMeta(
      { title: 'Hades', description: 'Un gioco' },
      'https://pilecue.com',
    );
    expect(meta).toContainEqual({
      property: 'og:image',
      content: 'https://pilecue.com/og-image.png',
    });
  });
});
