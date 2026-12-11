import type { Wrapped } from '@repo/contracts';
import { brandColors } from '@repo/ui';
import { useTranslations } from 'use-intl';

import { igdbCoverUrl, igdbImageUrl } from '@/lib/igdb-image';
import { useCountUp } from '@/lib/use-count-up';

import { CasePile } from './case-pile';
import { GenreIcon, PlatformIcon, platformColor } from './icons';

/** Il Wrapped condiviso porta il nome: lì i testi parlano di chi l'ha fatto. */
export const whoOf = (wrapped: Wrapped) => (wrapped.name ? 'shared' : 'own');

/** Copertine inclinate, sfocate e scurite dietro una schermata. */
export function CoverWall({
  covers,
  tint = brandColors.navy,
  bright = false,
}: {
  covers: string[];
  tint?: string;
  /** Più visibile, per un riquadro piccolo come il banner. */
  bright?: boolean;
}) {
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
      <div
        className={`absolute -inset-1/4 grid -rotate-12 grid-cols-8 gap-3 ${bright ? 'opacity-70' : 'opacity-25 blur-[2px]'}`}
      >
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
          background: bright
            ? `linear-gradient(90deg, ${brandColors.navy}f2 0%, ${brandColors.navy}cc 35%, ${tint}66 70%, ${tint}26 100%)`
            : `radial-gradient(ellipse at 30% 50%, ${brandColors.navy}e6 0%, ${brandColors.navy}b3 45%, ${tint}66 100%)`,
        }}
      />
    </div>
  );
}

/** Gli artwork dei più giocati, grandi e sfocati, tinti di un colore. */
function ArtworkMosaic({ images, tint }: { images: string[]; tint: string }) {
  if (images.length === 0) return null;
  const tiles = Array.from({ length: 9 }, (_, i) => images[i % images.length]!);
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <div className="absolute -inset-[10%] grid grid-cols-3 gap-2 opacity-35 blur-md">
        {tiles.map((id, i) => (
          <img
            key={i}
            src={igdbImageUrl(id, 'screenshot_big', false)}
            alt=""
            className="h-full w-full object-cover"
          />
        ))}
      </div>
      <div
        className="absolute inset-0 mix-blend-multiply"
        style={{ background: tint }}
      />
      <div
        className="absolute inset-0"
        style={{
          background: `linear-gradient(to right, ${brandColors.navy}f2 0%, ${brandColors.navy}b3 50%, ${brandColors.navy}59 100%)`,
        }}
      />
    </div>
  );
}

/** Il titolo di una schermata: maiuscolo, con l'ultima lettera acqua. */
export function SlideTitle({ children }: { children: string }) {
  return (
    <h2 className="text-3xl font-black tracking-tight uppercase md:text-5xl">
      {children.slice(0, -1)}
      <span style={{ color: brandColors.aqua }}>{children.slice(-1)}</span>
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
              {t('playedBefore', { who: whoOf(wrapped) })}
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
                who: whoOf(wrapped),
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

/** Copertine inclinate sul lato destro, che sfumano verso il testo. */
function CoverSide({ covers }: { covers: string[] }) {
  if (covers.length === 0) return null;
  const tiles = Array.from(
    { length: 18 },
    (_, i) => covers[i % covers.length]!,
  );
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-y-0 right-0 w-full overflow-hidden opacity-25 md:w-1/2 md:opacity-70"
      style={{
        maskImage: 'linear-gradient(to right, transparent, black 45%)',
      }}
    >
      <div className="absolute -top-16 -right-24 grid w-[150%] rotate-[-10deg] grid-cols-4 gap-3 md:w-[120%]">
        {tiles.map((cover, i) => (
          <img
            key={i}
            src={igdbCoverUrl(cover, 'cover_big', false)}
            alt=""
            className="aspect-[3/4] w-full rounded-lg object-cover motion-safe:animate-[wrapped-in_600ms_ease-out_both]"
            style={{ animationDelay: `${(i % 4) * 80}ms` }}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Lo sfondo della piattaforma: copertine alte quanto lo schermo, aperte a
 * ventaglio da un perno in basso al centro.
 */
function CoverFan({ covers }: { covers: string[] }) {
  if (covers.length === 0) return null;
  const fan = Array.from({ length: 9 }, (_, i) => covers[i % covers.length]!);
  const middle = (fan.length - 1) / 2;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <div className="absolute inset-0 opacity-30 blur-[2px]">
        {fan.map((cover, i) => (
          <img
            key={i}
            src={igdbCoverUrl(cover, 'cover_big', false)}
            alt=""
            className="absolute bottom-[-25vh] left-1/2 -ml-[40vh] aspect-[3/4] w-[80vh] origin-bottom rounded-3xl object-cover shadow-2xl motion-safe:animate-[wrapped-in_600ms_ease-out_both]"
            style={{
              rotate: `${(i - middle) * 16}deg`,
              zIndex: fan.length - Math.abs(Math.round(i - middle)),
              animationDelay: `${i * 60}ms`,
            }}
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

/** Il glifo grande e trasparente in fondo a destra. */
function Watermark({
  children,
  opacity = 0.12,
}: {
  children: React.ReactNode;
  opacity?: number;
}) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute -right-16 -bottom-10 rotate-[-12deg] md:right-[4%] md:bottom-[8%] motion-safe:animate-[wrapped-in_800ms_ease-out_both]"
      style={{ opacity }}
    >
      {children}
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative mx-auto flex h-full w-full max-w-5xl flex-col justify-center gap-8 px-6 md:gap-10">
      {children}
    </div>
  );
}

export function HoursSlide({ wrapped }: { wrapped: Wrapped }) {
  const t = useTranslations('wrapped.hours');
  const hours = useCountUp(hoursOf(wrapped.minutes));
  return (
    <div className="relative h-full">
      <Glow color={brandColors.violet} />
      <CoverSide covers={wrapped.covers} />
      <Centered>
        <SlideTitle>{t('title', { who: whoOf(wrapped) })}</SlideTitle>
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
        <SlideTitle>{t('title', { who: whoOf(wrapped) })}</SlideTitle>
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
    icon: React.ReactNode;
  }[];
}) {
  const max = Math.max(...rows.map((row) => row.value), 1);
  return (
    <ul className="flex w-full max-w-2xl flex-col gap-4">
      {rows.map((row, i) => (
        <li
          key={row.key}
          className="grid grid-cols-[9.5rem_minmax(0,1fr)] items-center gap-4 md:grid-cols-[13rem_minmax(0,1fr)]"
        >
          <span className="flex items-center gap-2.5 font-semibold">
            <span className="flex size-6 shrink-0 items-center justify-center">
              {row.icon}
            </span>
            <span className="line-clamp-2 leading-tight">{row.label}</span>
          </span>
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
      <CoverFan covers={first.covers} />
      <Glow color={platformColor(first.slug) ?? brandColors.aqua} />
      <Watermark opacity={0.22}>
        <PlatformIcon
          slug={first.slug}
          size={420}
          color={brandColors.white}
          bare
        />
      </Watermark>
      <Centered>
        <SlideTitle>{t('title', { who: whoOf(wrapped) })}</SlideTitle>
        <div className="flex flex-col gap-2">
          <p
            className="text-4xl leading-tight font-black md:text-6xl"
            style={{ color: brandColors.aqua }}
          >
            {first.name}
          </p>
          <p className="text-xl text-white/80">
            {t('share', {
              hours: hoursOf(first.minutes),
              share,
              who: whoOf(wrapped),
            })}
          </p>
        </div>
        {wrapped.platforms.length > 1 && (
          <Bars
            rows={wrapped.platforms.map((row) => ({
              key: row.slug,
              label: row.name,
              value: row.minutes,
              detail: t('hours', { count: hoursOf(row.minutes) }),
              icon: (
                <PlatformIcon
                  slug={row.slug}
                  size={22}
                  color={brandColors.white}
                />
              ),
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
  const shown = wrapped.added.games.slice(0, 12);
  const more = wrapped.added.count - shown.length;
  const covers = wrapped.added.games.flatMap((game) =>
    game.coverImageId ? [game.coverImageId] : [],
  );
  return (
    <div className="relative h-full">
      <CoverWall covers={covers} tint={brandColors.violet} />
      <Centered>
        <SlideTitle>{t('title', { who: whoOf(wrapped) })}</SlideTitle>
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
          {shown.map((game, i) => (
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
      </Centered>
    </div>
  );
}

export function PileSlide({ wrapped }: { wrapped: Wrapped }) {
  const t = useTranslations('wrapped.pile');
  const { added, finished, dropped } = wrapped.pile;
  const growth = added - finished - dropped;
  const addedCovers = wrapped.added.games.flatMap((game) =>
    game.coverImageId ? [game.coverImageId] : [],
  );
  const pileCovers = addedCovers.length > 0 ? addedCovers : wrapped.covers;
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
      <CoverWall covers={wrapped.pile.covers} tint={brandColors.aqua} />
      <div
        aria-hidden
        className="pointer-events-none absolute top-[4%] right-[-60px] scale-75 opacity-40 md:top-1/2 md:right-[6%] md:-translate-y-1/2 md:scale-125 md:opacity-100"
      >
        <CasePile covers={pileCovers} />
      </div>
      <Centered>
        <SlideTitle>{t('title', { who: whoOf(wrapped) })}</SlideTitle>
        <div className="grid grid-cols-3 gap-4 md:max-w-xl">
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
      <ArtworkMosaic
        images={wrapped.topGames.flatMap((game) =>
          game.artworkImageId ? [game.artworkImageId] : [],
        )}
        tint={brandColors.violet}
      />
      <Watermark>
        <GenreIcon
          igdbId={wrapped.genres[0]!.igdbId}
          size={420}
          color={brandColors.aqua}
        />
      </Watermark>
      <Centered>
        <SlideTitle>{t('title', { who: whoOf(wrapped) })}</SlideTitle>
        <Bars
          rows={wrapped.genres.map((row, i) => ({
            key: row.id,
            label: row.name,
            value: row.minutes,
            detail: `${Math.round((row.minutes / total) * 100)}%`,
            icon: (
              <GenreIcon
                igdbId={row.igdbId}
                size={20}
                color={i === 0 ? brandColors.aqua : brandColors.violetEdge}
              />
            ),
          }))}
        />
      </Centered>
    </div>
  );
}
