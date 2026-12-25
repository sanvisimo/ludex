type Banner = {
  /** Nuovo per ogni banner: è ciò che si ricorda di chi lo ha chiuso. */
  id: 'wrapped-2026';
  /** Primo giorno in cui si vede, all'ora locale di chi guarda. */
  from: Date;
  /** Primo giorno in cui non si vede più. */
  until: Date;
};

const BANNERS: Banner[] = [
  {
    id: 'wrapped-2026',
    from: new Date(2026, 11, 1),
    until: new Date(2027, 0, 7),
  },
];

/** Il banner da mostrare adesso. Se due si accavallano vince il primo. */
export function activeBanner(now: Date): Banner['id'] | null {
  return (
    BANNERS.find((banner) => now >= banner.from && now < banner.until)?.id ??
    null
  );
}

const DISMISSED_KEY = 'banner-dismissed';

// Un browser che blocca l'archivio locale lancia già alla lettura, e la pagina
// intera cadrebbe per un banner.
export function isBannerDismissed(id: Banner['id']) {
  try {
    return localStorage.getItem(DISMISSED_KEY) === id;
  } catch {
    return false;
  }
}

export function dismissBanner(id: Banner['id']) {
  try {
    localStorage.setItem(DISMISSED_KEY, id);
  } catch {
    // Resta chiuso solo finché non si cambia pagina.
  }
}
