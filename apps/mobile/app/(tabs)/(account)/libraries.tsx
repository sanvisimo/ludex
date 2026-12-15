import type { StoreAccount } from '@repo/contracts';
import { isOneShotStore, storeAccountName } from '@repo/contracts';
import {
  Badge,
  Button,
  EmptyState,
  ScrollView,
  Skeleton,
  Text,
  XStack,
  YStack,
  toast,
} from '@repo/ui';
import { ExternalLink, Library, Plus } from '@repo/ui/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, router } from 'expo-router';
import { useState } from 'react';
import { Pressable } from 'react-native';
import { useFormatter, useNow, useTranslations } from 'use-intl';

import { NameSheet } from '../../../components/name-sheet';
import { hasErrorCode } from '../../../lib/api-error';
import { api, client } from '../../../lib/orpc';
import { isWebStore } from '../../../lib/store-login';
import { openOnWeb } from '../../../lib/web-links';

const SYNC_POLL_MS = 3000;

function relink(account: Pick<StoreAccount, 'id' | 'store'>) {
  if (isWebStore(account.store)) openOnWeb('/account/libraries');
  else if (account.store === 'xbox')
    router.push({ pathname: '/link/xbox', params: { accountId: account.id } });
  else if (account.store === 'steam')
    router.push({
      pathname: '/link/steam-login',
      params: { accountId: account.id },
    });
  else
    router.push({
      pathname: '/login/[store]',
      params: { store: account.store, accountId: account.id },
    });
}

export default function Libraries() {
  const t = useTranslations('libraries');
  const queryClient = useQueryClient();
  const accounts = useQuery({
    ...api.accounts.list.queryOptions(),
    // Finché un import è in corso la scheda deve accorgersi da sola che è finito.
    refetchInterval: (query) =>
      query.state.data?.some((account) => account.syncing)
        ? SYNC_POLL_MS
        : false,
  });
  const [renaming, setRenaming] = useState<StoreAccount | null>(null);
  const rename = useMutation({
    mutationFn: (input: { accountId: string; label: string }) =>
      client.accounts.rename(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: api.accounts.list.key(),
      });
      setRenaming(null);
    },
  });

  return (
    <YStack flex={1} bg="background">
      <Stack.Screen options={{ title: t('title') }} />
      <ScrollView flex={1} contentContainerStyle={{ padding: 16, gap: 12 }}>
        {accounts.isPending ? (
          <>
            <Skeleton height={112} rounded={12} />
            <Skeleton height={112} rounded={12} />
          </>
        ) : accounts.isError ? (
          <EmptyState
            icon={<Library size={24} color="color11" />}
            title={t('loadFailed')}
            action={
              <Button variant="outline" onPress={() => void accounts.refetch()}>
                {t('retry')}
              </Button>
            }
          />
        ) : accounts.data.length === 0 ? (
          <EmptyState
            icon={<Library size={24} color="color11" />}
            title={t('empty')}
            description={t('emptyHint')}
          />
        ) : (
          accounts.data.map((account) => (
            <AccountCard
              key={account.id}
              account={account}
              onRename={() => setRenaming(account)}
            />
          ))
        )}

        <Button onPress={() => router.push('/link')}>
          <Plus size={16} />
          {t('link')}
        </Button>
        <Button
          variant="outline"
          onPress={() => openOnWeb('/account/libraries')}
        >
          {t('manageOnWeb')}
          <ExternalLink size={16} />
        </Button>
      </ScrollView>

      <NameSheet
        open={renaming !== null}
        initial={renaming?.label ?? ''}
        labels={{
          title: t('renameTitle'),
          placeholder: t('renamePlaceholder'),
          save: t('save'),
          cancel: t('cancel'),
        }}
        pending={rename.isPending}
        error={rename.isError ? t('renameFailed') : null}
        onSave={(label) =>
          renaming && rename.mutate({ accountId: renaming.id, label })
        }
        onClose={() => setRenaming(null)}
      />
    </YStack>
  );
}

function AccountCard({
  account,
  onRename,
}: {
  account: StoreAccount;
  onRename: () => void;
}) {
  const t = useTranslations('libraries');
  const tStore = useTranslations('store');
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const queryClient = useQueryClient();

  const sync = useMutation({
    mutationFn: () => client.accounts.sync({ accountId: account.id }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: api.accounts.list.key() }),
    onError: (error) =>
      toast.error(
        hasErrorCode(error, 'CONFLICT') ? t('alreadySyncing') : t('syncFailed'),
      ),
  });

  const needsReauth = account.status === 'needs_reauth';
  const isSteam = account.store === 'steam';
  const tokenExpired =
    account.loginKind === 'token' &&
    account.loginExpiresAt != null &&
    account.loginExpiresAt.getTime() <= now.getTime();
  // Steam col solo profilo, o col token del browser scaduto: la famiglia
  // torna rientrando su Steam.
  const steamLogin =
    isSteam && !needsReauth && (!account.hasLogin || tokenExpired);

  const status = needsReauth
    ? null
    : account.syncing
      ? t('syncing')
      : account.lastSyncAt
        ? t('lastSync', {
            when: format.dateTime(account.lastSyncAt, {
              dateStyle: 'medium',
              timeStyle: 'short',
            }),
          })
        : t('neverSynced');

  return (
    <YStack
      gap={10}
      p={14}
      rounded={12}
      borderWidth={needsReauth ? 2 : 1}
      borderColor={needsReauth ? 'red8' : 'borderColor'}
      bg="color2"
    >
      <XStack items="flex-start" justify="space-between" gap={12}>
        <YStack flex={1} gap={2}>
          <Text fontSize={16} fontWeight="600" color="color12">
            {tStore(account.store)}
          </Text>
          <Text color="color11" numberOfLines={1}>
            {account.label && account.displayName
              ? `${account.displayName} · ${account.label}`
              : storeAccountName(account)}
          </Text>
        </YStack>
        <Pressable onPress={onRename} hitSlop={8} accessibilityRole="button">
          <Text fontSize={14} color="blue11">
            {t('rename')}
          </Text>
        </Pressable>
      </XStack>

      {needsReauth ? (
        <YStack gap={4}>
          <Badge variant="error" self="flex-start">
            {t('needsReauthBadge')}
          </Badge>
          <Text fontSize={13} color="color11">
            {t('needsReauth')}
          </Text>
        </YStack>
      ) : account.syncing ? (
        <Badge variant="warning" self="flex-start">
          {status}
        </Badge>
      ) : (
        <Text fontSize={13} color="color11">
          {status}
          {isSteam && !account.hasLogin ? ` · ${t('steamNoFamily')}` : ''}
          {tokenExpired ? ` · ${t('steamTokenExpired')}` : ''}
        </Text>
      )}

      <XStack gap={10}>
        {needsReauth ? (
          <Button flex={1} onPress={() => relink(account)}>
            {t('reconnect')}
          </Button>
        ) : isOneShotStore(account.store) ? (
          <Button
            flex={1}
            variant="outline"
            disabled={account.syncing}
            onPress={() => relink(account)}
          >
            {t('reimport')}
          </Button>
        ) : (
          <Button
            flex={1}
            variant="outline"
            disabled={account.syncing || sync.isPending}
            onPress={() => sync.mutate()}
          >
            {t('sync')}
          </Button>
        )}
        {steamLogin ? (
          <Button flex={1} variant="outline" onPress={() => relink(account)}>
            {t('steamLogin')}
          </Button>
        ) : null}
      </XStack>
    </YStack>
  );
}
