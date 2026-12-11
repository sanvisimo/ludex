import type { Wrapped } from '@repo/contracts';
import { brandColors } from '@repo/ui';
import { useTranslations } from 'use-intl';

import { igdbCoverUrl } from '@/lib/igdb-image';
import { useCountUp } from '@/lib/use-count-up';

import { CasePile } from './case-pile';

/** Le copertine dell'anno, inclinate e scurite, dietro una schermata. */
function CoverWall({ covers }: { covers: string[] }) {
  if (covers.length === 0) return null;
  const tiles = Array.from(
    { length: 40 },
    (_, i) => covers[i % covers.length]!,
  );
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <div className="absolute -inset-1/4 grid -rotate-12 grid-cols-8 gap-3 opacity-25 blur-[2px]">
        {tiles.map((id, i) => (
          <img
            key={i}
            src={igdbCoverUrl(id, 'cover_big', false)}
            alt=""
            className="aspect-[3/4] w-full rounded-md object-cover"
          />
        ))}
      </div>
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(ellipse at 30% 50%, ${brandColors.navy}e6 0%, ${brandColors.navy}b3 45%, ${brandColors.navy}66 100%)`,
        }}
      />
    </div>
  );
}

/** Il titolo di una schermata: maiuscolo, con il blocco acqua del cursore. */
export function SlideTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-3xl font-black tracking-tight uppercase md:text-5xl">
      {children}
      <span
        aria-hidden
        className="ml-1 inline-block h-[0.18em] w-[0.6em] align-baseline"
        style={{ background: brandColors.aqua }}
      />
    </h2>
  );
}

export function IntroSlide({ wrapped }: { wrapped: Wrapped }) {
  const t = useTranslations('wrapped.intro');
  const played = useCountUp(wrapped.playedGames);
  return (
    <div className="relative flex h-full items-center">
      <CoverWall covers={wrapped.covers} />
      <div className="relative mx-auto flex w-full max-w-5xl flex-col items-center gap-10 px-6 md:flex-row md:justify-between md:gap-16">
        <div className="flex flex-col gap-6 text-center md:text-left">
          <SlideTitle>
            {wrapped.name
              ? t('sharedTitle', { name: wrapped.name, year: wrapped.year })
              : t('title', { year: wrapped.year })}
          </SlideTitle>
          <div className="flex flex-col gap-1">
            <p className="text-xl font-semibold text-white/85 md:text-2xl">
              {t('playedBefore')}
            </p>
            <p
              className="text-8xl leading-none font-black tabular-nums md:text-[10rem]"
              style={{ color: brandColors.aqua }}
            >
              {played}
            </p>
            <p className="text-xl font-semibold text-white/85 md:text-2xl">
              {t('playedAfter', { count: wrapped.playedGames })}
            </p>
          </div>
          {wrapped.added.count > 0 && (
            <p className="text-lg text-white/75">
              {t.rich('added', {
                count: wrapped.added.count,
                strong: (chunks) => (
                  <strong style={{ color: brandColors.violetEdge }}>
                    {chunks}
                  </strong>
                ),
              })}
            </p>
          )}
        </div>
        <CasePile
          count={Math.max(3, Math.min(7, wrapped.playedGames))}
          width={190}
        />
      </div>
    </div>
  );
}
