import type { Wrapped } from '@repo/contracts';

import {
  AddedSlide,
  GenresSlide,
  HoursSlide,
  IntroSlide,
  PileSlide,
  PlatformSlide,
  TopGamesSlide,
} from './slides';
import { SummarySlide } from './summary';
import type { WrappedSlide } from './wrapped-story';

/**
 * Le schermate di un anno, in ordine: una senza dati non c'è. `shareToken`
 * `undefined` vuol dire la pagina condivisa, senza «Condividi».
 */
export function buildSlides(
  wrapped: Wrapped,
  shareToken?: string | null,
): WrappedSlide[] {
  const slides: (WrappedSlide | false)[] = [
    { id: 'intro', render: () => <IntroSlide wrapped={wrapped} /> },
    wrapped.minutes > 0 && {
      id: 'hours',
      render: () => <HoursSlide wrapped={wrapped} />,
    },
    wrapped.topGames.length > 0 && {
      id: 'top',
      render: () => <TopGamesSlide wrapped={wrapped} />,
    },
    wrapped.platforms.length > 0 && {
      id: 'platform',
      render: () => <PlatformSlide wrapped={wrapped} />,
    },
    wrapped.added.count > 0 && {
      id: 'added',
      render: () => <AddedSlide wrapped={wrapped} />,
    },
    { id: 'pile', render: () => <PileSlide wrapped={wrapped} /> },
    wrapped.genres.length > 0 && {
      id: 'genres',
      render: () => <GenresSlide wrapped={wrapped} />,
    },
    {
      id: 'summary',
      render: ({ restart }) => (
        <SummarySlide
          wrapped={wrapped}
          shareToken={shareToken}
          onRestart={restart}
        />
      ),
    },
  ];
  return slides.filter((slide): slide is WrappedSlide => slide !== false);
}
