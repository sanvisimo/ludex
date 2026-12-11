import { BrandIcon, brandColor } from '@repo/ui';
import {
  BookOpen,
  CarFront,
  Castle,
  CircleDot,
  CircleHelp,
  Compass,
  Crosshair,
  Footprints,
  Gamepad2,
  Sprout,
  Joystick,
  Monitor,
  MousePointerClick,
  Music,
  Plane,
  Puzzle,
  Shield,
  Spade,
  Sword,
  Swords,
  Target,
  Volleyball,
  WandSparkles,
} from '@repo/ui/icons';

type Icon = typeof Sprout;
type IconProps = { size: number; color: React.ComponentProps<Icon>['color'] };

// Per id IGDB: il nome cambia con la lingua, l'id no.
const GENRE_ICONS: Record<number, Icon> = {
  2: MousePointerClick,
  4: Swords,
  5: Crosshair,
  7: Music,
  8: Footprints,
  9: Puzzle,
  10: CarFront,
  11: Castle,
  12: WandSparkles,
  13: Plane,
  14: Volleyball,
  15: Castle,
  16: Castle,
  24: Target,
  25: Sword,
  26: CircleHelp,
  30: CircleDot,
  31: Compass,
  32: Sprout,
  33: Joystick,
  34: BookOpen,
  35: Spade,
  36: Shield,
};

export function GenreIcon({
  igdbId,
  ...props
}: IconProps & { igdbId: number }) {
  const Glyph = GENRE_ICONS[igdbId] ?? Gamepad2;
  return <Glyph {...props} />;
}

function platformBrand(slug: string) {
  if (slug.startsWith('sony_')) return 'psn' as const;
  if (slug.startsWith('xbox')) return 'xbox' as const;
  if (slug.startsWith('nintendo_')) return 'nintendo' as const;
  return null;
}

/** Il colore del marchio per PlayStation, Xbox e Nintendo. */
export function platformColor(slug: string) {
  const brand = platformBrand(slug);
  return brand ? brandColor(brand) : null;
}

/** Il marchio per PlayStation, Xbox e Nintendo; un monitor per i computer. */
export function PlatformIcon({
  slug,
  size,
  color,
  bare = false,
}: IconProps & { slug: string; bare?: boolean }) {
  const brand = platformBrand(slug);
  if (brand) return <BrandIcon brand={brand} size={size} bare={bare} />;
  const Glyph =
    slug.startsWith('pc_') || slug === 'macintosh' ? Monitor : Gamepad2;
  return <Glyph size={size} color={color} />;
}
