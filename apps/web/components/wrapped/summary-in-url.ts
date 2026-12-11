import { useCallback } from 'react';

export type WrappedSearch = { summary?: true };

export function validateWrappedSearch(
  search: Record<string, unknown>,
): WrappedSearch {
  return search.summary === true ? { summary: true } : {};
}

/**
 * Il riepilogo nell'URL, senza voci nella cronologia: «indietro» da un gioco
 * aperto dal riepilogo torna lì e non all'intro.
 */
export function useSummaryInUrl(
  search: WrappedSearch,
  navigate: (options: {
    search: WrappedSearch;
    replace: boolean;
    resetScroll: boolean;
  }) => unknown,
) {
  const onAtEndChange = useCallback(
    (atEnd: boolean) =>
      navigate({
        search: atEnd ? { summary: true } : {},
        replace: true,
        resetScroll: false,
      }),
    [navigate],
  );
  return { atEnd: search.summary === true, onAtEndChange };
}
