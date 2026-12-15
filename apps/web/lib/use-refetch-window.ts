import { useState } from 'react';

const EVERY_MS = 2_000;
const WINDOW_MS = 30_000;
const PENDING_MS = 120_000;

/**
 * Le azioni dell'admin accodano un job e rispondono prima che il worker
 * scriva: per un po' la pagina rilegge da sola. Non basta aspettare la riga
 * della fonte rifatta, perché IGDB finito accoda le fonti che lo seguono, e
 * la riga Nintendo nasce solo col suo job.
 */
export function useRefetchWindow() {
  const [since, setSince] = useState<number | null>(null);
  return {
    start: () => setSince(Date.now()),
    interval: (pending = false) => {
      if (since === null) return false as const;
      const elapsed = Date.now() - since;
      return elapsed < WINDOW_MS || (pending && elapsed < PENDING_MS)
        ? EVERY_MS
        : (false as const);
    },
  };
}
