import type { Wrapped } from '@repo/contracts';
import { brandColors, Dialog, DialogContent } from '@repo/ui';
import { RotateCw, Share2 } from '@repo/ui/icons';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslations } from 'use-intl';

import { igdbCoverUrl, igdbImageUrl } from '@/lib/igdb-image';

import { SlideTitle, whoOf } from './slides';
import { GenreIcon, PlatformIcon } from './icons';
import { WrappedShareForm } from './share-form';

const hoursOf = (minutes: number) => Math.round(minutes / 60);

function Card({
  title,
  children,
  wide = false,
}: {
  title: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <section
      className={`flex flex-col gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-5 ${wide ? 'md:col-span-2' : ''}`}
    >
      <h3 className="text-sm font-bold tracking-wider text-white/70 uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}

const button =
  'inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

/**
 * L'ultima schermata: tutte le schede insieme, come una pagina che scorre.
 * «Condividi» c'è solo per chi guarda il proprio anno.
 */
export function SummarySlide({
  wrapped,
  shareToken,
  onRestart,
}: {
  wrapped: Wrapped;
  /** `undefined` nella pagina condivisa: lì non si condivide. */
  shareToken?: string | null;
  onRestart: () => void;
}) {
  const t = useTranslations('wrapped');
  const [sharing, setSharing] = useState(false);
  const [top] = wrapped.topGames;
  const backdrop = top?.artworkImageId ?? null;
  const pileGrowth =
    wrapped.pile.added - wrapped.pile.finished - wrapped.pile.dropped;

  return (
    <div data-scroll className="relative h-full overflow-y-auto">
      {backdrop && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[420px] overflow-hidden"
        >
          <img
            src={igdbImageUrl(backdrop, '1080p', false)}
            alt=""
            className="h-full w-full object-cover opacity-45"
          />
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(to bottom, ${brandColors.navy}66 0%, ${brandColors.navy}cc 60%, ${brandColors.navy} 100%)`,
            }}
          />
        </div>
      )}
      <div className="relative mx-auto flex max-w-5xl flex-col gap-6 px-6 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <SlideTitle>
              {wrapped.name
                ? t('intro.sharedTitle', {
                    name: wrapped.name,
                    year: wrapped.year,
                  })
                : t('intro.title', { year: wrapped.year })}
            </SlideTitle>
            <p className="text-white/70">
              {t('summary.subtitle', { who: whoOf(wrapped) })}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onRestart}
              className={`${button} text-white/85 hover:bg-white/10`}
            >
              <RotateCw size={16} color={brandColors.white} />
              {t('summary.restart')}
            </button>
            {shareToken !== undefined && (
              <button
                type="button"
                onClick={() => setSharing(true)}
                className={button}
                style={{
                  background: brandColors.aqua,
                  color: brandColors.navy,
                }}
              >
                <Share2 size={16} color={brandColors.navy} />
                {t('summary.share')}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-5">
          {[
            [hoursOf(wrapped.minutes), t('summary.hours')],
            [wrapped.playedGames, t('summary.played')],
            [wrapped.added.count, t('summary.added')],
          ].map(([value, label]) => (
            <div key={label} className="flex flex-col">
              <span
                className="text-3xl font-black tabular-nums md:text-5xl"
                style={{ color: brandColors.aqua }}
              >
                {value}
              </span>
              <span className="text-sm text-white/70">{label}</span>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {wrapped.topGames.length > 0 && (
            <Card title={t('top.title', { who: whoOf(wrapped) })}>
              <ol className="-mx-2 flex flex-col">
                {wrapped.topGames.map((game, i) => (
                  <li key={game.id}>
                    <Link
                      to="/games/$slug"
                      params={{ slug: game.slug }}
                      className="group flex items-center gap-3 rounded-lg px-2 py-1 hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-white"
                    >
                      <span className="w-4 font-bold text-white/70">
                        {i + 1}
                      </span>
                      {game.coverImageId ? (
                        <img
                          src={igdbCoverUrl(game.coverImageId, 'cover_small')}
                          alt=""
                          className="h-10 w-[30px] rounded object-cover"
                        />
                      ) : (
                        <div className="h-10 w-[30px] rounded bg-white/10" />
                      )}
                      <span className="min-w-0 flex-1 truncate group-hover:underline">
                        {game.name}
                      </span>
                      <span className="text-sm text-white/70">
                        {t('top.hours', { count: hoursOf(game.minutes) })}
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </Card>
          )}

          {wrapped.platforms.length > 0 && (
            <Card title={t('platform.title', { who: whoOf(wrapped) })}>
              <ul className="flex flex-col gap-3">
                {wrapped.platforms.map((row, i) => (
                  <li key={row.slug} className="flex flex-col gap-1">
                    <div className="flex justify-between text-sm">
                      <span className="flex items-center gap-2 font-semibold">
                        <PlatformIcon
                          slug={row.slug}
                          size={16}
                          color={brandColors.white}
                        />
                        {row.name}
                      </span>
                      <span className="text-white/70">
                        {t('platform.hours', { count: hoursOf(row.minutes) })}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${(row.minutes / wrapped.platforms[0]!.minutes) * 100}%`,
                          background:
                            i === 0 ? brandColors.aqua : brandColors.violet,
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {wrapped.added.count > 0 && (
            <Card title={t('added.title', { who: whoOf(wrapped) })}>
              <div className="flex flex-wrap gap-2">
                {wrapped.added.games.slice(0, 8).map((game) =>
                  game.coverImageId ? (
                    <Link
                      key={game.id}
                      to="/games/$slug"
                      params={{ slug: game.slug }}
                      title={game.name}
                      className="rounded transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    >
                      <img
                        src={igdbCoverUrl(game.coverImageId, 'cover_small')}
                        alt={game.name}
                        className="h-16 w-12 rounded object-cover"
                      />
                    </Link>
                  ) : null,
                )}
              </div>
              <p className="text-sm text-white/60">
                {t('added.unitLong', { count: wrapped.added.count })}
              </p>
            </Card>
          )}

          <Card title={t('pile.title', { who: whoOf(wrapped) })}>
            <div className="grid grid-cols-3 gap-2">
              {[
                [wrapped.pile.added, t('pile.in')],
                [wrapped.pile.finished, t('pile.finished')],
                [wrapped.pile.dropped, t('pile.dropped')],
              ].map(([value, label]) => (
                <div key={label} className="flex flex-col">
                  <span className="text-2xl font-black tabular-nums">
                    {value}
                  </span>
                  <span className="text-sm text-white/70">{label}</span>
                </div>
              ))}
            </div>
            <p className="text-sm text-white/80">
              {pileGrowth > 0
                ? t('pile.grew', { count: pileGrowth })
                : pileGrowth < 0
                  ? t('pile.shrank', { count: -pileGrowth })
                  : t('pile.even')}
            </p>
          </Card>

          {wrapped.genres.length > 0 && (
            <Card title={t('genres.title', { who: whoOf(wrapped) })} wide>
              <div className="flex flex-wrap gap-2">
                {wrapped.genres.map((row, i) => (
                  <span
                    key={row.id}
                    className="flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold"
                    style={{
                      background:
                        i === 0 ? brandColors.aqua : `${brandColors.violet}33`,
                      color: i === 0 ? brandColors.navy : brandColors.white,
                    }}
                  >
                    <GenreIcon
                      igdbId={row.igdbId}
                      size={14}
                      color={i === 0 ? brandColors.navy : brandColors.white}
                    />
                    {row.name}
                  </span>
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>

      {shareToken !== undefined && (
        <Dialog open={sharing} onOpenChange={setSharing}>
          <DialogContent>
            {sharing && (
              <WrappedShareForm
                year={wrapped.year}
                shareToken={shareToken}
                onDone={() => setSharing(false)}
              />
            )}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
