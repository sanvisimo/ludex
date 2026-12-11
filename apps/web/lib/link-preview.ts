/**
 * I meta che leggono WhatsApp, Telegram, Slack e X per l'anteprima di un link.
 * Vogliono indirizzi assoluti: un'immagine con un percorso relativo non la
 * mostra nessuno.
 */
export type LinkPreview = {
  title: string;
  description: string;
  /** Assoluta, o un percorso del sito da completare con `origin`. */
  image?: string;
};

export const DEFAULT_PREVIEW_IMAGE = '/og-image.png';

const DESCRIPTION_MAX = 200;

export function absoluteUrl(origin: string, path: string) {
  return /^https?:\/\//.test(path) ? path : new URL(path, origin).toString();
}

/** Una descrizione lunga si taglia all'ultima parola intera, con i puntini. */
export function shortDescription(text: string, max = DESCRIPTION_MAX) {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, '')}…`;
}

export function previewMeta(preview: LinkPreview, origin: string) {
  const image = absoluteUrl(origin, preview.image ?? DEFAULT_PREVIEW_IMAGE);
  const description = shortDescription(preview.description);
  return [
    { property: 'og:title', content: preview.title },
    { property: 'og:description', content: description },
    { property: 'og:image', content: image },
    { name: 'twitter:card', content: 'summary_large_image' },
  ];
}
