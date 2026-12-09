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
import {
  isWebViewStore,
  parseUrl,
  storeLogins,
} from '../../../../lib/store-login';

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
  const startUrl = loginUrl.data?.url ?? null;

  const view = useRef<WebView<object>>(null);
  const [uri, setUri] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  // Un valore si manda una volta: lo stesso indirizzo passa da più eventi.
  const sent = useRef(false);
  // Al login si va una volta, e alla pagina del valore si torna una volta:
  // una seconda pagina vuota vuol dire che il negozio non lo dà, e si smette
  // invece di rimbalzare.
  const phase = useRef<'start' | 'login' | 'back'>('start');
  // La pagina dell'account Sony si carica anche senza sessione, prima di
  // portare al login: il login conta fatto solo dopo averne visto la pagina.
  const sawLogin = useRef(false);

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
    phase.current = 'start';
    sawLogin.current = false;
    setProblem(null);
    setUri(null);
    setAttempt((n) => n + 1);
  }

  // Ricaricare anche quando l'indirizzo è lo stesso: la pagina del valore da
  // riaprire può essere quella di partenza.
  function goTo(url: string) {
    setUri(url);
    setAttempt((n) => n + 1);
  }

  function goToLogin() {
    if (login.kind !== 'page' || phase.current !== 'start' || !login.login)
      return false;
    phase.current = 'login';
    goTo(login.login);
    return true;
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
    if (state.loading) return;
    if (login.isPage(state.url)) {
      view.current?.injectJavaScript(READ_TEXT);
      return;
    }
    const url = parseUrl(state.url);
    if (!url) return;
    if (!login.loggedIn(url)) {
      sawLogin.current = true;
    } else if (sawLogin.current) {
      if (phase.current === 'back' || !startUrl) return;
      phase.current = 'back';
      goTo(startUrl);
    } else {
      goToLogin();
    }
  }

  function onMessage(event: WebViewMessageEvent) {
    if (login.kind !== 'page') return;
    const text = event.nativeEvent.data;
    if (login.ready(text)) {
      send(text);
      return;
    }
    // Non entrato: si va al login. Epic il login l'ha già fatto prima della
    // pagina, quindi una pagina vuota lì è un rifiuto.
    if (!goToLogin()) setProblem(t(`failed.${store}`));
  }

  const source = uri ?? startUrl;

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
