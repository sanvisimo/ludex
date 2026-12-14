import { toast } from '@repo/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'use-intl';

import { useApiErrorMessage } from '@/lib/api-error';
import type { NintendoWishlistFromBrowser } from '@/lib/nintendo-bookmarklet';
import { api, client } from '@/lib/orpc';

/** Il perché di un rifiuto delle voci Nintendo, come lo manda il server in `data.reason`. */
function reasonOf(error: unknown) {
  return (error as { data?: { reason?: unknown } } | null)?.data?.reason;
}

/**
 * Importa (o aggiorna) la wishlist del negozio di un account (15e). Una sola
 * mutazione per la scheda dell'account, per la lista aperta e per il ritorno dal
 * preferito Nintendo, così gli errori dicono le stesse cose: l'import gira nel
 * worker e qui si accoda soltanto.
 *
 * Nintendo passa le voci che il preferito ha letto sulla pagina del negozio.
 *
 * Rilegge gli account, che portano `wishlistSyncing`, e le liste: a dire quando è
 * finito sono poi gli eventi del guscio.
 */
export function useSyncWishlist(accountId: string) {
  const t = useTranslations('wishlist.store');
  const errorMessage = useApiErrorMessage();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (nintendo?: NintendoWishlistFromBrowser['nintendo']) =>
      client.accounts.syncWishlist({ accountId, nintendo }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: api.accounts.list.key() }),
        queryClient.invalidateQueries({ queryKey: api.wishlists.key() }),
      ]);
      toast.success(t('started'));
    },
    onError: (error, nintendo) =>
      toast.error(
        reasonOf(error) === 'too_long'
          ? t('nintendo.tooLong')
          : errorMessage(error, {
              fallback: t('failed'),
              CONFLICT: t('alreadySyncing'),
              FORBIDDEN: t('needsReauth'),
              // Dal preferito: l'account che porta non è più collegato.
              ...(nintendo ? { NOT_FOUND: t('nintendo.notFound') } : {}),
            }),
      ),
  });
}
