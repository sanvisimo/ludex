import type { StoreAccount } from '@repo/contracts';
import { Button, EmptyState, Skeleton, YStack, toast } from '@repo/ui';
import { Library } from '@repo/ui/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';

import { AccountSectionHeader } from '@/components/account-section';
import { AddStoreAccount } from '@/components/add-store-account';
import { AutoSyncSettings } from '@/components/auto-sync-settings';
import { CsvImportPanel } from '@/components/csv-import';
import { RenameAccountDialog } from '@/components/rename-account-dialog';
import { StoreAccountCard } from '@/components/store-account-card';
import { UnlinkAccountDialog } from '@/components/unlink-account-dialog';
import { useSyncWishlist } from '@/components/use-sync-wishlist';
import { useApiErrorMessage } from '@/lib/api-error';
import {
  type NintendoWishlistFromBrowser,
  readNintendoWishlistHash,
} from '@/lib/nintendo-bookmarklet';
import { api, client } from '@/lib/orpc';

export const Route = createFileRoute('/_app/account/libraries')({
  component: LibrariesSection,
});

function LibrariesSection() {
  const t = useTranslations('account');
  const tReview = useTranslations('account.review');
  const errorMessage = useApiErrorMessage();
  const queryClient = useQueryClient();

  // Scollegare è una domanda con due risposte diverse, non un bottone: il
  // dialogo la fa, dopo aver contato cosa porta via.
  const [unlinking, setUnlinking] = useState<StoreAccount | null>(null);
  const [renaming, setRenaming] = useState<StoreAccount | null>(null);

  // Durante l'import la pagina si aggiorna da sola, e anche dopo: a dirle
  // quando rileggere sono gli eventi del guscio (`useLiveUpdates`).
  const accounts = useQuery(api.accounts.list.queryOptions());
  // Le wishlist di negozio, una per account (15e): la scheda ne mostra il riepilogo.
  const lists = useQuery(api.wishlists.list.queryOptions());

  // Basta che UN negozio stia importando perché il bottone «aggiorna tutti»
  // resti spento: la pagina non deve sapere quale.
  const syncing = accounts.data?.some((row) => row.syncing) ?? false;

  const syncAll = useMutation({
    mutationFn: () => client.accounts.syncAll(),
    onSuccess: async ({ queued, needsReauth }) => {
      await queryClient.invalidateQueries({
        queryKey: api.accounts.list.key(),
      });
      // Un account da ricollegare non ferma gli altri, ma va detto: la sua
      // scheda lo segnala già, il toast dice perché non è partito.
      if (queued > 0 || needsReauth === 0)
        toast.success(t('store.syncAllStarted', { count: queued }));
      if (needsReauth > 0)
        toast.warning(t('store.syncAllNeedsReauth', { count: needsReauth }));
    },
    onError: (error) =>
      toast.error(errorMessage(error, { fallback: t('store.syncAllFailed') })),
  });

  const loading = accounts.isPending;
  const rows = accounts.data ?? [];

  return (
    <>
      <NintendoWishlistReturn />
      <AccountSectionHeader
        title={t('libraries.title')}
        description={tReview('librariesDescription')}
        count={accounts.data?.length}
        actions={
          <>
            {rows.length >= 2 && (
              <Button
                variant="outline"
                onClick={() => syncAll.mutate()}
                disabled={syncing || syncAll.isPending}
              >
                {t('store.syncAll')}
              </Button>
            )}
            <AddStoreAccount variant="default" />
          </>
        }
      />

      {loading ? (
        <YStack gap={16}>
          <Skeleton height={48} width="100%" rounded={12} />
          <Skeleton height={192} width="100%" rounded={12} />
        </YStack>
      ) : rows.length === 0 ? (
        <>
          <EmptyState
            icon={<Library size={24} color="color11" />}
            title={t('libraries.emptyTitle')}
            description={t('libraries.emptyDescription')}
          />
          <CsvImportPanel />
        </>
      ) : (
        <>
          <AutoSyncSettings accounts={rows} />
          <div
            style={{
              display: 'grid',
              gridTemplateColumns:
                'repeat(auto-fill, minmax(min(100%, 300px), 1fr))',
              gap: 16,
            }}
          >
            {rows.map((account) => (
              <StoreAccountCard
                key={account.id}
                account={account}
                wishlist={lists.data?.find(
                  (list) => list.storeAccountId === account.id,
                )}
                busy={syncing}
                onRename={() => setRenaming(account)}
                onUnlink={() => setUnlinking(account)}
              />
            ))}
          </div>
          <CsvImportPanel />
        </>
      )}

      <RenameAccountDialog
        account={renaming}
        onOpenChange={(open) => {
          if (!open) setRenaming(null);
        }}
      />

      <UnlinkAccountDialog
        account={unlinking}
        onOpenChange={(open) => {
          if (!open) setUnlinking(null);
        }}
      />
    </>
  );
}

/**
 * Il ritorno dal preferito Nintendo: le voci stanno nel frammento
 * dell'indirizzo, che si toglie subito (ricaricare la pagina non deve
 * rimportare), e l'import si accoda una volta. Il resto lo dicono il toast e
 * il cuore della scheda, come per gli altri negozi.
 */
function NintendoWishlistReturn() {
  const [found, setFound] = useState<NintendoWishlistFromBrowser | null>(null);

  useEffect(() => {
    const parsed = readNintendoWishlistHash(window.location.hash);
    if (!parsed) return;
    window.history.replaceState(
      window.history.state,
      '',
      window.location.pathname + window.location.search,
    );
    setFound(parsed);
  }, []);

  return found ? <SyncNintendoOnce found={found} /> : null;
}

function SyncNintendoOnce({ found }: { found: NintendoWishlistFromBrowser }) {
  const sync = useSyncWishlist(found.accountId);
  // In sviluppo React rifà gli effetti due volte: l'import parte una.
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    sync.mutate({ nintendo: found.nintendo });
  }, [found, sync]);

  return null;
}
