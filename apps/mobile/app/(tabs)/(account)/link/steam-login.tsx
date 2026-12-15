import {
  Button,
  Input,
  Label,
  ScrollView,
  Spinner,
  Text,
  YStack,
  toast,
} from '@repo/ui';
import { LoaderCircle } from '@repo/ui/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'use-intl';

import { errorReason } from '../../../../lib/api-error';
import { api, client } from '../../../../lib/orpc';
import { openOnWeb } from '../../../../lib/web-links';

const POLL_MS = 2000;

// Sul telefono il QR non si inquadra (la fotocamera dell'app Steam dovrebbe
// guardare lo stesso schermo) e il link `s.team/q/…` apre l'app senza fare
// nulla: qui si entra con nome utente e password, e il QR resta sul sito.
export default function SteamLogin() {
  const t = useTranslations('steamLogin');
  const queryClient = useQueryClient();
  const { label, accountId } = useLocalSearchParams<{
    label?: string;
    accountId?: string;
  }>();
  const [accountName, setAccountName] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');

  const start = useMutation({
    mutationFn: () =>
      client.accounts.steamLogin.password({
        accountName: accountName.trim(),
        password,
        label: label || null,
        accountId: accountId || null,
      }),
    onSuccess: () => setPassword(''),
  });
  const loginId = start.data?.loginId;
  const guard = start.data?.guard;

  const submitCode = useMutation({
    mutationFn: () =>
      client.accounts.steamLogin.code({
        loginId: loginId ?? '',
        code: code.trim(),
      }),
  });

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

  function restart() {
    start.reset();
    submitCode.reset();
    setCode('');
  }

  const startError = start.isError
    ? errorReason(start.error) === 'bad_credentials'
      ? t('badCredentials')
      : errorReason(start.error) === 'rate_limited'
        ? t('rateLimited')
        : t('startFailed')
    : null;
  const canSubmit =
    accountName.trim() !== '' && password !== '' && !start.isPending;

  return (
    <ScrollView
      flex={1}
      bg="background"
      contentContainerStyle={{ padding: 16, gap: 16 }}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ title: t('title') }} />
      {!start.data ? (
        <YStack gap={12}>
          <YStack gap={6}>
            <Label htmlFor="steam-user">{t('userField')}</Label>
            <Input
              id="steam-user"
              value={accountName}
              onChangeText={setAccountName}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
              textContentType="username"
            />
          </YStack>
          <YStack gap={6}>
            <Label htmlFor="steam-password">{t('passwordField')}</Label>
            <Input
              id="steam-password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="current-password"
              textContentType="password"
              onSubmitEditing={() => canSubmit && start.mutate()}
            />
          </YStack>
          {startError ? (
            <Text fontSize={13} color="red11">
              {startError}
            </Text>
          ) : null}
          <Button disabled={!canSubmit} onPress={() => start.mutate()}>
            {start.isPending ? t('signingIn') : t('submit')}
          </Button>
          <Text fontSize={13} color="color11">
            {t('passwordNote')}
          </Text>
          <Text fontSize={13} color="color11">
            {t.rich('qrOnWeb', {
              link: (chunks) => (
                <Text
                  fontSize={13}
                  color="blue11"
                  textDecorationLine="underline"
                  accessibilityRole="link"
                  onPress={() => openOnWeb('/account/libraries')}
                >
                  {chunks}
                </Text>
              ),
            })}
          </Text>
        </YStack>
      ) : state === 'expired' ? (
        <Failure text={t('expired')} action={restart} label={t('retry')} />
      ) : state === 'failed' ? (
        <Failure
          text={
            status.data?.reason === 'wrong_account'
              ? t('wrongAccount')
              : t('failed')
          }
          action={restart}
          label={t('retry')}
        />
      ) : state === 'done' ? (
        <Busy text={t('signingIn')} />
      ) : (
        <YStack gap={16}>
          {guard?.confirm ? (
            <Busy
              text={
                guard.confirm === 'app' ? t('confirmApp') : t('confirmEmail')
              }
            />
          ) : null}
          {guard?.code ? (
            <YStack gap={6}>
              <Label htmlFor="steam-code">
                {guard.confirm ? t('orCode') : t('codeField')}
              </Label>
              <Input
                id="steam-code"
                value={code}
                onChangeText={setCode}
                autoCapitalize="characters"
                autoCorrect={false}
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                onSubmitEditing={() => code.trim() && submitCode.mutate()}
              />
              <Text fontSize={13} color="color11">
                {guard.code === 'app' ? t('codeHintApp') : t('codeHintEmail')}
              </Text>
              {submitCode.isError ? (
                <Text fontSize={13} color="red11">
                  {errorReason(submitCode.error) === 'bad_code'
                    ? t('badCode')
                    : t('failed')}
                </Text>
              ) : null}
              <Button
                variant={guard.confirm ? 'outline' : undefined}
                disabled={code.trim() === '' || submitCode.isPending}
                onPress={() => submitCode.mutate()}
              >
                {t('codeSubmit')}
              </Button>
            </YStack>
          ) : null}
          {!guard?.confirm && !guard?.code ? (
            <Busy text={t('signingIn')} />
          ) : (
            <Text fontSize={13} color="color11">
              {t('unusualHint')}
            </Text>
          )}
        </YStack>
      )}
    </ScrollView>
  );
}

function Busy({ text }: { text: string }) {
  return (
    <YStack items="center" gap={12} py={32}>
      <Spinner>
        <LoaderCircle size={24} color="color11" />
      </Spinner>
      <Text color="color11" text="center">
        {text}
      </Text>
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
