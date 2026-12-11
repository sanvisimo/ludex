import type { Brand } from '@repo/ui';

export type PlatformIcon =
  { kind: 'brand'; brand: Brand } | { kind: 'computer' } | { kind: 'other' };

/**
 * L'icona di una piattaforma di uscita. Android e iOS arrivano senza slug,
 * perché la tabella `platforms` non li ha (vengono da Playnite): per loro vale
 * il nome. Dei computer non abbiamo i marchi (Windows, Apple, Linux).
 */
export function platformIcon(platform: {
  slug: string | null;
  name: string;
}): PlatformIcon {
  const { slug, name } = platform;
  if (slug === null) {
    if (name === 'iOS') return { kind: 'brand', brand: 'app_store' };
    if (name === 'Android') return { kind: 'brand', brand: 'google_play' };
    return { kind: 'other' };
  }
  if (slug.startsWith('sony_')) return { kind: 'brand', brand: 'psn' };
  if (slug.startsWith('xbox')) return { kind: 'brand', brand: 'xbox' };
  if (slug.startsWith('nintendo_')) return { kind: 'brand', brand: 'nintendo' };
  if (slug.startsWith('pc_') || slug === 'macintosh')
    return { kind: 'computer' };
  return { kind: 'other' };
}
