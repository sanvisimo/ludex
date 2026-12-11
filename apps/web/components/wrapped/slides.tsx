import type { Wrapped } from '@repo/contracts';
import { brandColors } from '@repo/ui';
import { useTranslations } from 'use-intl';

import { igdbCoverUrl, igdbImageUrl } from '@/lib/igdb-image';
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
        <CasePile covers={wrapped.covers} />
      </div>
    </div>
  );
}

const hoursOf = (minutes: number) => Math.round(minutes / 60);

/** Il fondo di una schermata senza immagini: navy, con una luce viola o acqua. */
function Glow({ color }: { color: string }) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0"
      style={{
        background: `radial-gradient(circle at 80% 20%, ${color}40 0%, transparent 55%), radial-gradient(circle at 10% 90%, ${color}26 0%, transparent 50%)`,
      }}
    />
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative mx-auto flex h-full w-full max-w-5xl flex-col justify-center gap-8 px-6 md:gap-10">
      {children}
    </div>
  );
}

/** La nota per gli anni senza storico datato, sotto le schermate delle ore. */
function BasisNote({ wrapped }: { wrapped: Wrapped }) {
  const t = useTranslations('wrapped');
  if (wrapped.basis !== 'touched') return null;
  return <p className="max-w-xl text-sm text-white/60">{t('touchedNote')}</p>;
}

export function HoursSlide({ wrapped }: { wrapped: Wrapped }) {
  const t = useTranslations('wrapped.hours');
  const hours = useCountUp(hoursOf(wrapped.minutes));
  return (
    <div className="relative h-full">
      <Glow color={brandColors.violet} />
      <Centered>
        <SlideTitle>{t('title')}</SlideTitle>
        <div className="flex flex-col gap-2">
          <p
            className="text-8xl leading-none font-black tabular-nums md:text-[11rem]"
            style={{ color: brandColors.aqua }}
          >
            {hours}
          </p>
          <p className="text-2xl font-semibold text-white/85 md:text-3xl">
            {t('unit', { count: hoursOf(wrapped.minutes) })}
          </p>
          <p className="text-lg text-white/70">
            {t('games', { count: wrapped.playedGames })}
          </p>
        </div>
        <BasisNote wrapped={wrapped} />
      </Centered>
    </div>
  );
}

export function TopGamesSlide({ wrapped }: { wrapped: Wrapped }) {
  const t = useTranslations('wrapped.top');
  const [first, ...rest] = wrapped.topGames;
  if (!first) return null;
  const backdrop = first.artworkImageId ?? first.coverImageId;
  return (
    <div className="relative h-full">
      {backdrop && (
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <img
            src={igdbImageUrl(backdrop, '1080p', false)}
            alt=""
            className="h-full w-full object-cover opacity-40"
          />
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(90deg, ${brandColors.navy} 15%, ${brandColors.navy}cc 50%, ${brandColors.navy}66 100%)`,
            }}
          />
        </div>
      )}
      <Centered>
        <SlideTitle>{t('title')}</SlideTitle>
        <div className="grid gap-8 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:items-center">
          <div className="flex items-end gap-5">
            {first.coverImageId && (
              <img
                src={igdbCoverUrl(first.coverImageId, 'cover_big')}
                alt=""
                className="w-28 shrink-0 rounded-lg shadow-2xl md:w-44"
                style={{ outline: `3px solid ${brandColors.aqua}` }}
              />
            )}
            <div className="flex flex-col gap-2">
              <span
                className="text-5xl font-black md:text-7xl"
                style={{ color: brandColors.aqua }}
              >
                1
              </span>
              <p className="text-2xl font-bold md:text-4xl">{first.name}</p>
              <p className="text-lg text-white/75">
                {t('hours', { count: hoursOf(first.minutes) })}
              </p>
            </div>
          </div>
          {rest.length > 0 && (
            <ol className="flex flex-col gap-3">
              {rest.map((game, i) => (
                <li
                  key={game.id}
                  className="flex items-center gap-4 motion-safe:animate-[wrapped-in_400ms_ease-out_both]"
                  style={{ animationDelay: `${300 + i * 120}ms` }}
                >
                  <span className="w-6 text-2xl font-black text-white/80">
                    {i + 2}
                  </span>
                  {game.coverImageId ? (
                    <img
                      src={igdbCoverUrl(game.coverImageId, 'cover_small')}
                      alt=""
                      className="h-16 w-12 rounded object-cover"
                      style={{ outline: `2px solid ${brandColors.violet}` }}
                    />
                  ) : (
                    <div className="h-16 w-12 rounded bg-white/10" />
                  )}
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{game.name}</p>
                    <p className="text-sm text-white/70">
                      {t('hours', { count: hoursOf(game.minutes) })}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
        <BasisNote wrapped={wrapped} />
      </Centered>
    </div>
  );
}

/** Barre orizzontali: la prima acqua, le altre viola, lunghe in proporzione. */
function Bars({
  rows,
}: {
  rows: {
    key: string | number;
    label: string;
    value: number;
    detail: string;
  }[];
}) {
  const max = Math.max(...rows.map((row) => row.value), 1);
  return (
    <ul className="flex w-full max-w-2xl flex-col gap-4">
      {rows.map((row, i) => (
        <li
          key={row.key}
          className="grid grid-cols-[8rem_minmax(0,1fr)] items-center gap-4 md:grid-cols-[11rem_minmax(0,1fr)]"
        >
          <span className="truncate font-semibold">{row.label}</span>
          <div className="flex items-center gap-3">
            <div
              className="h-4 origin-left rounded-full motion-safe:animate-[wrapped-grow_700ms_ease-out_both]"
              style={{
                width: `${Math.max(4, (row.value / max) * 100)}%`,
                background: i === 0 ? brandColors.aqua : brandColors.violet,
                animationDelay: `${200 + i * 120}ms`,
              }}
            />
            <span className="shrink-0 text-sm text-white/70">{row.detail}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function PlatformSlide({ wrapped }: { wrapped: Wrapped }) {
  const t = useTranslations('wrapped.platform');
  const [first] = wrapped.platforms;
  if (!first) return null;
  const total = wrapped.platforms.reduce((sum, row) => sum + row.minutes, 0);
  const share = Math.round((first.minutes / total) * 100);
  return (
    <div className="relative h-full">
      <Glow color={brandColors.aqua} />
      <Centered>
        <SlideTitle>{t('title')}</SlideTitle>
        <div className="flex flex-col gap-2">
          <p
            className="text-6xl leading-none font-black md:text-8xl"
            style={{ color: brandColors.aqua }}
          >
            {first.name}
          </p>
          <p className="text-xl text-white/80">
            {t('share', { hours: hoursOf(first.minutes), share })}
          </p>
        </div>
        {wrapped.platforms.length > 1 && (
          <Bars
            rows={wrapped.platforms.map((row) => ({
              key: row.slug,
              label: row.name,
              value: row.minutes,
              detail: t('hours', { count: hoursOf(row.minutes) }),
            }))}
          />
        )}
      </Centered>
    </div>
  );
}

export function AddedSlide({ wrapped }: { wrapped: Wrapped }) {
  const t = useTranslations('wrapped.added');
  const count = useCountUp(wrapped.added.count);
  const more = wrapped.added.count - wrapped.added.games.length;
  return (
    <div className="relative h-full">
      <Glow color={brandColors.violet} />
      <Centered>
        <SlideTitle>{t('title')}</SlideTitle>
        <p
          className="text-7xl leading-none font-black tabular-nums md:text-9xl"
          style={{ color: brandColors.violetEdge }}
        >
          {count}
          <span className="ml-4 text-2xl font-semibold text-white/85 md:text-3xl">
            {t('unit', { count: wrapped.added.count })}
          </span>
        </p>
        <div className="flex flex-wrap gap-3">
          {wrapped.added.games.map((game, i) => (
            <div
              key={game.id}
              className="w-16 motion-safe:animate-[wrapped-in_400ms_ease-out_both] md:w-24"
              style={{ animationDelay: `${150 + i * 70}ms` }}
              title={game.name}
            >
              {game.coverImageId ? (
                <img
                  src={igdbCoverUrl(game.coverImageId, 'cover_big', false)}
                  alt={game.name}
                  className="aspect-[3/4] w-full rounded-md object-cover"
                />
              ) : (
                <div className="flex aspect-[3/4] w-full items-center rounded-md bg-white/10 p-1 text-center text-[11px] leading-tight text-white/80">
                  {game.name}
                </div>
              )}
            </div>
          ))}
          {more > 0 && (
            <div className="flex aspect-[3/4] w-16 items-center justify-center rounded-md bg-white/10 text-lg font-bold md:w-24">
              +{more}
            </div>
          )}
        </div>
        <p className="text-sm text-white/60">{t('note')}</p>
      </Centered>
    </div>
  );
}

export function PileSlide({ wrapped }: { wrapped: Wrapped }) {
  const t = useTranslations('wrapped.pile');
  const { added, finished, dropped } = wrapped.pile;
  const growth = added - finished - dropped;
  const stats = [
    { key: 'in', value: added, label: t('in'), color: brandColors.violetEdge },
    {
      key: 'done',
      value: finished,
      label: t('finished'),
      color: brandColors.aqua,
    },
    {
      key: 'drop',
      value: dropped,
      label: t('dropped'),
      color: brandColors.white,
    },
  ];
  return (
    <div className="relative h-full">
      <Glow color={brandColors.aqua} />
      <Centered>
        <SlideTitle>{t('title')}</SlideTitle>
        <div className="grid grid-cols-3 gap-4 md:max-w-3xl">
          {stats.map((stat, i) => (
            <div
              key={stat.key}
              className="flex flex-col gap-1 motion-safe:animate-[wrapped-in_400ms_ease-out_both]"
              style={{ animationDelay: `${150 + i * 150}ms` }}
            >
              <span
                className="text-5xl font-black tabular-nums md:text-7xl"
                style={{ color: stat.color }}
              >
                {stat.value}
              </span>
              <span className="text-white/80 md:text-lg">{stat.label}</span>
            </div>
          ))}
        </div>
        <p className="text-2xl font-bold md:text-3xl">
          {growth > 0
            ? t('grew', { count: growth })
            : growth < 0
              ? t('shrank', { count: -growth })
              : t('even')}
        </p>
        {wrapped.pileSince && (
          <p className="text-sm text-white/60">
            {t('since', { date: new Date(`${wrapped.pileSince}T12:00`) })}
          </p>
        )}
      </Centered>
    </div>
  );
}

export function GenresSlide({ wrapped }: { wrapped: Wrapped }) {
  const t = useTranslations('wrapped.genres');
  if (wrapped.genres.length === 0) return null;
  const total = wrapped.genres.reduce((sum, row) => sum + row.minutes, 0);
  return (
    <div className="relative h-full">
      <Glow color={brandColors.violet} />
      <Centered>
        <SlideTitle>{t('title')}</SlideTitle>
        <Bars
          rows={wrapped.genres.map((row) => ({
            key: row.id,
            label: row.name,
            value: row.minutes,
            detail: `${Math.round((row.minutes / total) * 100)}%`,
          }))}
        />
      </Centered>
    </div>
  );
}
