import { brandColors } from '@repo/ui';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useTranslations } from 'use-intl';

import { api } from '@/lib/orpc';

import { CoverWall } from './slides';

/**
 * L'invito al Wrapped, solo a dicembre, quando l'anno è fatto. Chiede lo stesso
 * Wrapped che apre la pagina, così aprendolo è già in cache.
 */
export function WrappedBanner() {
  const t = useTranslations('wrapped.banner');
  const now = new Date();
  const year = now.getFullYear();
  const december = now.getMonth() === 11;
  const { data } = useQuery({
    ...api.wrapped.get.queryOptions({ input: { year } }),
    enabled: december,
    staleTime: 60 * 60 * 1000,
  });
  if (!december || !data) return null;
  if (data.playedGames === 0 && data.added.count === 0) return null;
  const covers = data.covers.length > 0 ? data.covers : addedCovers(data);

  return (
    <div
      className="relative overflow-hidden rounded-2xl text-white"
      style={{
        background: brandColors.violetSide,
        boxShadow: `0 0 0 2px ${brandColors.violet}, 0 12px 32px -12px ${brandColors.violet}`,
      }}
    >
      <CoverWall covers={covers} tint={brandColors.violetSide} bright />
      <div className="relative flex flex-col gap-4 px-6 py-6 md:flex-row md:items-center md:justify-between md:px-8 md:py-8">
        <div className="flex flex-col gap-1">
          <p className="text-2xl font-black tracking-tight uppercase md:text-3xl">
            {t('title', { year }).slice(0, -1)}
            <span style={{ color: brandColors.aqua }}>
              {t('title', { year }).slice(-1)}
            </span>
          </p>
          <p className="text-white/75">{t('subtitle')}</p>
        </div>
        <Link
          to="/wrapped/$year"
          params={{ year }}
          className="inline-flex shrink-0 items-center justify-center rounded-full px-6 py-3 font-bold transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          style={{ background: brandColors.aqua, color: brandColors.navy }}
        >
          {t('open')}
        </Link>
      </div>
    </div>
  );
}

function addedCovers(data: {
  added: { games: { coverImageId: string | null }[] };
}) {
  return data.added.games.flatMap((game) =>
    game.coverImageId ? [game.coverImageId] : [],
  );
}
