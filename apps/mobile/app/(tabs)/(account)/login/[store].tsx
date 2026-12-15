import { Button, Spinner, Text, XStack, YStack, toast } from '@repo/ui';
import { LoaderCircle } from '@repo/ui/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { WebView } from 'react-native-webview';
import type {
  WebViewMessageEvent,
  WebViewNavigation,
} from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';
import { useTranslations } from 'use-intl';

import { hasErrorCode } from '../../../../lib/api-error';
import { api, client } from '../../../../lib/orpc';
import type { WebViewStore } from '../../../../lib/store-login';
import { isWebViewStore, storeLogins } from '../../../../lib/store-login';

const READ_TEXT = `window.ReactNativeWebView.postMessage(document.body ? document.body.innerText : ''); true;`;

export default function StoreLoginScreen() {
  const params = useLocalSearchParams<{
    store: string;
    accountId?: string;
    label?: string;
  }>();
  if (!isWebViewStore(params.store)) return null;
  return (
    <StoreLoginView
      store={params.store}
      accountId={params.accountId || null}
      label={params.label || null}
    />
  );
}

function StoreLoginView({
  store,
  accountId,
  label,
}: {
  store: WebViewStore;
  accountId: string | null;
  label: string | null;
}) {
  const t = useTranslations('storeLogin');
  const tStore = useTranslations('store');
  const queryClient = useQueryClient();
  const login = storeLogins[store];

  const loginUrl = useQuery({
    ...api.accounts.loginUrl.queryOptions({
      input: { store, accountId },
    }),
    // Su Amazon lo `state` è il serial di un dispositivo appena deciso: deve
    // restare quello del login aperto, quindi niente ricariche.
    staleTime: Infinity,
    gcTime: 0,
  });
  const source = loginUrl.data?.url ?? null;

  const view = useRef<WebView<object>>(null);
  const [attempt, setAttempt] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  // Un valore si manda una volta: lo stesso indirizzo passa da più eventi.
  const sent = useRef(false);

  const link = useMutation({
    mutationFn: (value: string) =>
      client.accounts.link({
        store,
        value,
        label,
        accountId,
        state: loginUrl.data?.state ?? null,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: api.accounts.list.key() }),
        queryClient.invalidateQueries({
          queryKey: api.accounts.loginUrl.key(),
        }),
      ]);
      toast.success(t('linked', { store: tStore(store) }));
      router.dismissTo('/libraries');
    },
    onError: (error) =>
      setProblem(
        hasErrorCode(error, 'CONFLICT')
          ? t('wrongAccount')
          : t(`failed.${store}`),
      ),
  });

  function send(value: string) {
    if (sent.current) return;
    sent.current = true;
    link.mutate(value);
  }

  function retry() {
    sent.current = false;
    setProblem(null);
    setAttempt((n) => n + 1);
  }

  // `landing`: l'indirizzo è il valore. Fermarlo qui evita che la WebView
  // provi ad aprire `npf…://` o atterri su una pagina inutile.
  function onShouldStart(request: ShouldStartLoadRequest) {
    if (login.kind === 'landing' && login.match(request.url)) {
      send(request.url);
      return false;
    }
    return true;
  }

  function onNavigation(state: WebViewNavigation) {
    if (login.kind === 'landing') {
      if (login.match(state.url)) send(state.url);
      return;
    }
    if (!state.loading && login.isPage(state.url))
      view.current?.injectJavaScript(READ_TEXT);
  }

  function onMessage(event: WebViewMessageEvent) {
    if (login.kind !== 'page') return;
    const text = event.nativeEvent.data;
    // Il login viene prima della pagina: una pagina senza valore è un rifiuto.
    if (login.ready(text)) send(text);
    else setProblem(t(`failed.${store}`));
  }

  return (
    <YStack flex={1} bg="background">
      <Stack.Screen options={{ title: t('title', { store: tStore(store) }) }} />
      <YStack px={16} py={10} bg="color3">
        <Text fontSize={14} color="color12">
          {t(`hint.${store}`)}
        </Text>
      </YStack>

      {loginUrl.isError ? (
        <Problem
          text={t('openFailed')}
          retry={() => void loginUrl.refetch()}
          close={() => router.back()}
        />
      ) : !source ? (
        <Busy text={t('opening')} />
      ) : (
        <YStack flex={1}>
          <WebView<object>
            key={`${attempt}-${source}`}
            ref={view}
            source={{ uri: source }}
            originWhitelist={['*']}
            onShouldStartLoadWithRequest={onShouldStart}
            onNavigationStateChange={onNavigation}
            onMessage={onMessage}
            setSupportMultipleWindows={false}
            style={{ flex: 1 }}
          />
          {link.isPending ? (
            <YStack
              position="absolute"
              t={0}
              l={0}
              r={0}
              b={0}
              bg="background"
              opacity={0.95}
            >
              <Busy text={t('linking')} />
            </YStack>
          ) : null}
          {problem ? (
            <YStack position="absolute" t={0} l={0} r={0} b={0} bg="background">
              <Problem
                text={problem}
                retry={retry}
                close={() => router.back()}
              />
            </YStack>
          ) : null}
        </YStack>
      )}
    </YStack>
  );
}

function Busy({ text }: { text: string }) {
  return (
    <YStack flex={1} items="center" justify="center" gap={12}>
      <Spinner>
        <LoaderCircle size={24} color="color11" />
      </Spinner>
      <Text color="color11">{text}</Text>
    </YStack>
  );
}

function Problem({
  text,
  retry,
  close,
}: {
  text: string;
  retry: () => void;
  close: () => void;
}) {
  const t = useTranslations('storeLogin');
  return (
    <YStack flex={1} justify="center" p={24}>
      <YStack
        gap={12}
        p={20}
        rounded={16}
        borderWidth={1}
        borderColor="red8"
        bg="color2"
      >
        <Text fontSize={16} fontWeight="700" color="red11">
          {t('problemTitle')}
        </Text>
        <Text color="color12">{text}</Text>
        <XStack gap={12} justify="flex-end">
          <Button variant="outline" onPress={close}>
            {t('close')}
          </Button>
          <Button onPress={retry}>{t('retry')}</Button>
        </XStack>
      </YStack>
    </YStack>
  );
}
