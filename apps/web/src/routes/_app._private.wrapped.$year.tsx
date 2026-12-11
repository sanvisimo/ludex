import { useQuery } from '@tanstack/react-query';
import { createFileRoute, notFound } from '@tanstack/react-router';

import { buildSlides } from '@/components/wrapped/build-slides';
import {
  useSummaryInUrl,
  validateWrappedSearch,
} from '@/components/wrapped/summary-in-url';
import { WrappedStory } from '@/components/wrapped/wrapped-story';
import { api } from '@/lib/orpc';

export const Route = createFileRoute('/_app/_private/wrapped/$year')({
  params: {
    parse: ({ year }) => {
      const parsed = Number(year);
      if (!Number.isInteger(parsed) || parsed < 2026) throw notFound();
      return { year: parsed };
    },
    stringify: ({ year }) => ({ year: String(year) }),
  },
  validateSearch: validateWrappedSearch,
  component: WrappedPage,
});

function WrappedPage() {
  const { year } = Route.useParams();
  const wrapped = useQuery(api.wrapped.get.queryOptions({ input: { year } }));
  const summaryInUrl = useSummaryInUrl(Route.useSearch(), Route.useNavigate());
  if (!wrapped.data) return null;
  const { shareToken, ...data } = wrapped.data;
  return (
    <WrappedStory slides={buildSlides(data, shareToken)} {...summaryInUrl} />
  );
}
