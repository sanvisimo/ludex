import { EmptyState } from '@repo/ui';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useTranslations } from 'use-intl';

import { buildSlides } from '@/components/wrapped/build-slides';
import {
  useSummaryInUrl,
  validateWrappedSearch,
} from '@/components/wrapped/summary-in-url';
import { WrappedStory } from '@/components/wrapped/wrapped-story';
import { igdbCoverUrl, igdbImageUrl } from '@/lib/igdb-image';
import { api, client } from '@/lib/orpc';
import { loadOnServer, pagePreviewMeta } from '@/src/link-preview-head';
import { Page } from '@/src/components/page';

export const Route = createFileRoute('/_app/shared/wrapped/$token')({
  // Pubblica per chi ha il link, e nessuno deve trovarla per caso.
  loader: ({ params }) =>
    loadOnServer(async () => {
      const w = await client.sharedWrapped.get({ token: params.token });
      const top = w.topGames[0];
      return {
        year: w.year,
        name: w.name ?? '',
        games: w.playedGames,
        hours: Math.round(w.minutes / 60),
        added: w.added.count,
        image: top?.artworkImageId
          ? igdbImageUrl(top.artworkImageId, '1080p', false)
          : (w.covers[0] && igdbCoverUrl(w.covers[0], 'cover_big', false)) ||
            undefined,
      };
    }),
  head: ({ loaderData, matches }) => ({
    meta: [
      { name: 'robots', content: 'noindex, nofollow' },
      ...pagePreviewMeta(matches, (t) =>
        loaderData
          ? {
              title: t('wrappedTitle', {
                year: loaderData.year,
                name: loaderData.name,
              }),
              description: t('wrapped', {
                games: loaderData.games,
                hours: loaderData.hours,
                added: loaderData.added,
              }),
              image: loaderData.image,
            }
          : null,
      ),
    ],
  }),
  validateSearch: validateWrappedSearch,
  component: SharedWrappedPage,
});

/** Il Wrapped condiviso: le stesse schermate, col nome, senza «Condividi». */
function SharedWrappedPage() {
  const t = useTranslations('wrapped');
  const { token } = Route.useParams();
  const wrapped = useQuery({
    ...api.sharedWrapped.get.queryOptions({ input: { token } }),
    retry: false,
  });
  const summaryInUrl = useSummaryInUrl(Route.useSearch(), Route.useNavigate());
  if (wrapped.isError)
    return (
      <Page>
        <EmptyState
          title={t('sharedMissing.title')}
          description={t('sharedMissing.description')}
        />
      </Page>
    );
  if (!wrapped.data) return null;
  return <WrappedStory slides={buildSlides(wrapped.data)} {...summaryInUrl} />;
}
