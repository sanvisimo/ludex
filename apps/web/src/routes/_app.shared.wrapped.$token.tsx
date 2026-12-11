import { EmptyState } from '@repo/ui';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useTranslations } from 'use-intl';

import { buildSlides } from '@/components/wrapped/build-slides';
import { WrappedStory } from '@/components/wrapped/wrapped-story';
import { api } from '@/lib/orpc';
import { Page } from '@/src/components/page';

export const Route = createFileRoute('/_app/shared/wrapped/$token')({
  // Pubblica per chi ha il link, e nessuno deve trovarla per caso.
  head: () => ({ meta: [{ name: 'robots', content: 'noindex, nofollow' }] }),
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
  return <WrappedStory slides={buildSlides(wrapped.data)} />;
}
