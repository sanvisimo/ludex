import { createTranslator } from 'use-intl';

import { type LinkPreview, previewMeta } from '@/lib/link-preview';

import type { getI18n } from './i18n';

type RootData = Awaited<ReturnType<typeof getI18n>> & { origin: string };

/**
 * I dati di un'anteprima si chiedono solo sul server, alla prima richiesta:
 * è lì che passa il crawler di una chat. Navigando nell'app non servono, e
 * un errore lascia l'anteprima di PileCue invece di rompere la pagina.
 */
export async function loadOnServer<T>(load: () => Promise<T>) {
  if (typeof window !== 'undefined') return null;
  try {
    return await load();
  } catch {
    return null;
  }
}

/** I meta dell'anteprima di una pagina, coi testi nella lingua di chi chiede. */
export function pagePreviewMeta(
  matches: readonly { loaderData?: unknown }[],
  build: (
    t: ReturnType<typeof createTranslator<RootData['messages'], 'preview'>>,
  ) => LinkPreview | null,
) {
  const root = matches[0]?.loaderData as RootData | undefined;
  if (!root) return [];
  const t = createTranslator({
    locale: root.locale,
    messages: root.messages,
    namespace: 'preview',
  });
  const preview = build(t);
  return preview ? previewMeta(preview, root.origin) : [];
}
