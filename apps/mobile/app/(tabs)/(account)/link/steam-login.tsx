import { Button, ScrollView, Spinner, Text, YStack, toast } from '@repo/ui';
import { LoaderCircle } from '@repo/ui/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Image, Linking } from 'react-native';
import { useTranslations } from 'use-intl';

import { api, client } from '../../../../lib/orpc';

const POLL_MS = 2000;

export default function SteamLogin() {
  const t = useTranslations('steamLogin');
  const queryClient = useQueryClient();
  const { label, accountId } = useLocalSearchParams<{
    label?: string;
    accountId?: string;
  }>();

  const start = useMutation({
    mutationFn: () =>
      client.accounts.steamLogin.start({
        label: label || null,
        accountId: accountId || null,
      }),
  });
  // Una volta, all'apertura: un nuovo `start` annulla il precedente sul server.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => start.mutate(), []);

  const loginId = start.data?.loginId;
  const status = useQuery({
    ...api.accounts.steamLogin.status.queryOptions({
      input: { loginId: loginId ?? '' },
    }),
    enabled: loginId !== undefined,
    refetchInterval: (query) => {
      const state = query.state.data?.status;
      return state === 'done' || state === 'expired' || state === 'failed'
        ? false
        : POLL_MS;
    },
    staleTime: 0,
  });
  const state = status.data?.status;

  const finished = useRef(false);
  useEffect(() => {
    if (state !== 'done' || finished.current) return;
    finished.current = true;
    void queryClient
      .invalidateQueries({ queryKey: api.accounts.list.key() })
      .then(() => {
        toast.success(t('done'));
        router.dismissTo('/libraries');
      });
  }, [state, queryClient, t]);

  return (
    <ScrollView
      flex={1}
      bg="background"
      contentContainerStyle={{ padding: 16, gap: 16 }}
    >
      <Stack.Screen options={{ title: t('title') }} />
      {start.isError ? (
        <Failure
          text={t('startFailed')}
          action={() => start.mutate()}
          label={t('retry')}
        />
      ) : start.isPending || !start.data || !state ? (
        <Busy text={t('preparing')} />
      ) : state === 'scanned' || state === 'done' ? (
        <Busy text={t('scanned')} />
      ) : state === 'expired' ? (
        <Failure
          text={t('expired')}
          action={() => start.mutate()}
          label={t('newCode')}
        />
      ) : state === 'failed' ? (
        <Failure
          text={
            status.data?.reason === 'wrong_account'
              ? t('wrongAccount')
              : t('failed')
          }
          action={() => start.mutate()}
          label={t('retry')}
        />
      ) : (
        <YStack gap={16}>
          <Text color="color12">{t('openHint')}</Text>
          <Button onPress={() => void Linking.openURL(start.data.qrUrl)}>
            {t('openApp')}
          </Button>
          <Text fontSize={13} color="color11">
            {t('scanHint')}
          </Text>
          {/* Bianco, sempre: un QR su fondo scuro molti lettori non lo leggono. */}
          <YStack self="center" p={8} rounded={8} bg="white">
            <Image
              source={{ uri: start.data.qrImage }}
              accessibilityLabel={t('qrAlt')}
              style={{ width: 200, height: 200 }}
            />
          </YStack>
          <Text fontSize={13} color="color11">
            {t('unusualHint')}
          </Text>
          <Text fontSize={13} color="color11">
            {t('validFor')}
          </Text>
          <Button variant="outline" onPress={() => start.mutate()}>
            {t('newCode')}
          </Button>
        </YStack>
      )}
    </ScrollView>
  );
}

function Busy({ text }: { text: string }) {
  return (
    <YStack items="center" gap={12} py={48}>
      <Spinner>
        <LoaderCircle size={24} color="color11" />
      </Spinner>
      <Text color="color11">{text}</Text>
    </YStack>
  );
}

function Failure({
  text,
  action,
  label,
}: {
  text: string;
  action: () => void;
  label: string;
}) {
  return (
    <YStack gap={12} p={16} rounded={12} borderWidth={1} borderColor="red8">
      <Text color="red11">{text}</Text>
      <Button variant="outline" onPress={action}>
        {label}
      </Button>
    </YStack>
  );
}
