import { useQuery } from '@tanstack/react-query';
import { createFileRoute, notFound } from '@tanstack/react-router';

import { IntroSlide } from '@/components/wrapped/slides';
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
  component: WrappedPage,
});

function WrappedPage() {
  const { year } = Route.useParams();
  const wrapped = useQuery(api.wrapped.get.queryOptions({ input: { year } }));

  if (!wrapped.data) return null;
  const data = wrapped.data;
  return (
    <WrappedStory
      slides={[{ id: 'intro', node: <IntroSlide wrapped={data} /> }]}
    />
  );
}
