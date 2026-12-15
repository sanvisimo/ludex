import {
  Button,
  Input,
  ScrollView,
  Text,
  XStack,
  YStack,
  toast,
} from '@repo/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslations } from 'use-intl';

import { hasErrorCode } from '../../../../lib/api-error';
import { api, client } from '../../../../lib/orpc';

// Nella WebView la passkey di Sony non arriva al password manager (Android la
// concede ai siti altrui solo nei browser) e la verifica via email si apre
// nell'app della posta: il login si fa in una scheda del browser vero, che
// però l'app non può leggere. Il ponte è il copia e incolla, come sul sito.
const SIGN_IN_URL = 'https://my.account.sony.com/central/management/';
const CODE_URL = 'https://ca.account.sony.com/api/v1/ssocookie';

// Lo stesso criterio di `parseNpsso` sul server, che su un testo sbagliato
// risponde con un errore generico: qui si ferma prima, con un motivo chiaro.
function looksLikeNpsso(text: string) {
  return /npsso/.test(text) || /^"?[\w-]{30,}"?$/.test(text);
}

export default function LinkPsn() {
  const t = useTranslations('linkPsn');
  const queryClient = useQueryClient();
  const { label, accountId } = useLocalSearchParams<{
    label?: string;
    accountId?: string;
  }>();
  const [pasted, setPasted] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const link = useMutation({
    mutationFn: (value: string) =>
      client.accounts.link({
        store: 'psn',
        value,
        label: label || null,
        accountId: accountId || null,
        state: null,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: api.accounts.list.key(),
      });
      toast.success(t('linked'));
      router.dismissTo('/libraries');
    },
    onError: (error) =>
      setProblem(
        hasErrorCode(error, 'CONFLICT') ? t('wrongAccount') : t('failed'),
      ),
  });

  function submit() {
    const value = pasted.trim();
    if (!value || link.isPending) return;
    if (!looksLikeNpsso(value)) {
      setProblem(t('notCode'));
      return;
    }
    setProblem(null);
    link.mutate(value);
  }

  return (
    <ScrollView
      flex={1}
      bg="background"
      contentContainerStyle={{ padding: 16, gap: 24 }}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ title: t('title') }} />

      <Step number={1} title={t('signInTitle')} text={t('signInHint')}>
        <Button
          variant="outline"
          onPress={() => void WebBrowser.openBrowserAsync(SIGN_IN_URL)}
        >
          {t('signIn')}
        </Button>
      </Step>

      <Step number={2} title={t('codeTitle')} text={t('codeHint')}>
        <Button
          variant="outline"
          onPress={() => void WebBrowser.openBrowserAsync(CODE_URL)}
        >
          {t('openCode')}
        </Button>
      </Step>

      <Step number={3} title={t('pasteTitle')} text={t('pasteHint')}>
        <Input
          accessibilityLabel={t('pasteTitle')}
          value={pasted}
          onChangeText={(text) => {
            setPasted(text);
            setProblem(null);
          }}
          placeholder='{"npsso":"…"}'
          autoCapitalize="none"
          autoCorrect={false}
          onSubmitEditing={submit}
        />
        {problem ? (
          <Text fontSize={13} color="red11">
            {problem}
          </Text>
        ) : null}
        <Button disabled={!pasted.trim() || link.isPending} onPress={submit}>
          {link.isPending ? t('linking') : t('submit')}
        </Button>
      </Step>
    </ScrollView>
  );
}

function Step({
  number,
  title,
  text,
  children,
}: {
  number: number;
  title: string;
  text: string;
  children: React.ReactNode;
}) {
  return (
    <XStack gap={12}>
      <YStack
        width={28}
        height={28}
        rounded={14}
        bg="color4"
        items="center"
        justify="center"
      >
        <Text fontSize={14} fontWeight="700" color="color12">
          {number}
        </Text>
      </YStack>
      <YStack flex={1} gap={10}>
        <YStack gap={4}>
          <Text fontSize={16} fontWeight="600" color="color12">
            {title}
          </Text>
          <Text fontSize={13} color="color11">
            {text}
          </Text>
        </YStack>
        {children}
      </YStack>
    </XStack>
  );
}
