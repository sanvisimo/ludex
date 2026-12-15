import type { XboxPlatform } from '@repo/contracts';
import {
  PLAYED_DEFAULT_MIN_MINUTES,
  xboxPlatformValues,
} from '@repo/contracts';
import {
  Button,
  Checkbox,
  Label,
  ScrollView,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  Switch,
  Text,
  XStack,
  YStack,
  toast,
} from '@repo/ui';
import { LoaderCircle } from '@repo/ui/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useNow, useTranslations } from 'use-intl';

import { api, client } from '../../../../lib/orpc';

const POLL_MS = 2000;
const MINUTES = [0, 15, 30, 60, 120, 240];

type Choices = {
  platforms: XboxPlatform[];
  gamePassActive: boolean;
  minMinutes: number;
};

export default function LinkXbox() {
  const t = useTranslations('linkXbox');
  const { label, accountId } = useLocalSearchParams<{
    label?: string;
    accountId?: string;
  }>();
  const [choices, setChoices] = useState<Choices>({
    platforms: [],
    gamePassActive: false,
    minMinutes: PLAYED_DEFAULT_MIN_MINUTES,
  });
  const [step, setStep] = useState<'choose' | 'code'>('choose');

  // Ricollegando, si riparte dalle scelte dell'account.
  const accounts = useQuery({
    ...api.accounts.list.queryOptions(),
    enabled: !!accountId,
  });
  const prefilled = useRef(false);
  useEffect(() => {
    const xbox = accounts.data?.find((a) => a.id === accountId)?.xbox;
    if (!xbox || prefilled.current) return;
    prefilled.current = true;
    setChoices({
      platforms: xbox.platforms,
      gamePassActive: xbox.gamePassActive,
      minMinutes: xbox.minMinutes,
    });
  }, [accounts.data, accountId]);

  return (
    <ScrollView
      flex={1}
      bg="background"
      contentContainerStyle={{ padding: 16, gap: 16 }}
    >
      <Stack.Screen options={{ title: 'Xbox' }} />
      {step === 'choose' ? (
        <ChooseStep
          choices={choices}
          onChange={setChoices}
          onContinue={() => setStep('code')}
        />
      ) : (
        <CodeStep
          choices={choices}
          label={label || null}
          accountId={accountId || null}
        />
      )}
      {step === 'code' ? (
        <Button variant="outline" onPress={() => setStep('choose')}>
          {t('back')}
        </Button>
      ) : null}
    </ScrollView>
  );
}

function ChooseStep({
  choices,
  onChange,
  onContinue,
}: {
  choices: Choices;
  onChange: (choices: Choices) => void;
  onContinue: () => void;
}) {
  const t = useTranslations('linkXbox');
  const minutes: Record<string, string> = Object.fromEntries(
    MINUTES.map((value) => [
      String(value),
      value === 0 ? t('minutesAll') : t('minutes', { minutes: value }),
    ]),
  );
  if (!MINUTES.includes(choices.minMinutes))
    minutes[String(choices.minMinutes)] = t('minutes', {
      minutes: choices.minMinutes,
    });

  function toggle(platform: XboxPlatform, on: boolean) {
    onChange({
      ...choices,
      platforms: on
        ? [...choices.platforms, platform]
        : choices.platforms.filter((p) => p !== platform),
    });
  }

  return (
    <YStack gap={16}>
      <YStack gap={8}>
        <Text fontSize={12} fontWeight="600" color="color11">
          {t('platformsTitle').toUpperCase()}
        </Text>
        <Text fontSize={13} color="color11">
          {t('platformsHint')}
        </Text>
        {xboxPlatformValues.map((platform) => (
          <XStack key={platform} items="center" gap={12} py={6}>
            <Checkbox
              id={`xbox-${platform}`}
              checked={choices.platforms.includes(platform)}
              onCheckedChange={(on) => toggle(platform, on === true)}
            />
            <Label htmlFor={`xbox-${platform}`}>
              {t(`platforms.${platform}`)}
            </Label>
          </XStack>
        ))}
      </YStack>

      <XStack items="center" justify="space-between" gap={12}>
        <YStack flex={1} gap={2}>
          <Label htmlFor="xbox-game-pass">{t('gamePass')}</Label>
          <Text fontSize={13} color="color11">
            {t('gamePassHint')}
          </Text>
        </YStack>
        <Switch
          id="xbox-game-pass"
          checked={choices.gamePassActive}
          onCheckedChange={(on) => onChange({ ...choices, gamePassActive: on })}
        />
      </XStack>

      <YStack gap={6}>
        <XStack items="center" justify="space-between" gap={12}>
          <Text color="color12">{t('minutesLabel')}</Text>
          <Select
            items={minutes}
            value={String(choices.minMinutes)}
            onValueChange={(value: string) =>
              onChange({ ...choices, minMinutes: Number(value) })
            }
          >
            <SelectTrigger width={190}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.keys(minutes).map((key) => (
                <SelectItem key={key} value={key}>
                  {minutes[key]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </XStack>
        <Text fontSize={13} color="color11">
          {t('minutesHint')}
        </Text>
      </YStack>

      {choices.platforms.length === 0 ? (
        <Text fontSize={13} color="color11">
          {t('pickOne')}
        </Text>
      ) : null}
      <Button disabled={choices.platforms.length === 0} onPress={onContinue}>
        {t('getCode')}
      </Button>
    </YStack>
  );
}

function CodeStep({
  choices,
  label,
  accountId,
}: {
  choices: Choices;
  label: string | null;
  accountId: string | null;
}) {
  const t = useTranslations('linkXbox');
  const queryClient = useQueryClient();
  const now = useNow({ updateInterval: 1000 });

  const start = useMutation({
    mutationFn: () =>
      client.accounts.xboxLogin.start({ ...choices, label, accountId }),
  });
  // Una volta, all'apertura: un nuovo `start` annulla il precedente sul server.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => start.mutate(), []);

  const loginId = start.data?.loginId;
  const status = useQuery({
    ...api.accounts.xboxLogin.status.queryOptions({
      input: { loginId: loginId ?? '' },
    }),
    enabled: loginId !== undefined,
    refetchInterval: (query) =>
      query.state.data?.status === 'waiting' ||
      query.state.data?.status === undefined
        ? POLL_MS
        : false,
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

  if (start.isError)
    return (
      <Failure
        text={t('startFailed')}
        action={() => start.mutate()}
        label={t('retry')}
      />
    );

  if (start.isPending || !start.data || !state || state === 'done')
    return (
      <YStack items="center" gap={12} py={48}>
        <Spinner>
          <LoaderCircle size={24} color="color11" />
        </Spinner>
        <Text color="color11">
          {state === 'done' ? t('waiting') : t('preparing')}
        </Text>
      </YStack>
    );

  if (state === 'expired')
    return (
      <Failure
        text={t('expired')}
        action={() => start.mutate()}
        label={t('newCode')}
      />
    );

  if (state === 'failed') {
    const reason = status.data?.reason;
    return (
      <Failure
        text={reason ? t(`reasons.${reason}`) : t('failed')}
        action={() => start.mutate()}
        label={t('retry')}
      />
    );
  }

  const { userCode, verificationUri, expiresAt } = start.data;
  const left = Math.max(
    0,
    Math.round((expiresAt.getTime() - now.getTime()) / 60_000),
  );

  return (
    <YStack gap={16}>
      <Text color="color12">{t('codeStep')}</Text>
      <YStack
        items="center"
        py={16}
        rounded={12}
        borderWidth={1}
        borderColor="borderColor"
        bg="color2"
      >
        <Text fontSize={30} fontWeight="700" letterSpacing={4} color="color12">
          {userCode}
        </Text>
      </YStack>
      <Button
        onPress={async () => {
          // Il browser copre la schermata col codice: si porta negli appunti.
          await Clipboard.setStringAsync(userCode);
          void WebBrowser.openBrowserAsync(verificationUri);
        }}
      >
        {t('open')}
      </Button>
      <XStack items="center" gap={8}>
        <Spinner>
          <LoaderCircle size={16} color="color11" />
        </Spinner>
        <Text color="color11">{t('waiting')}</Text>
      </XStack>
      <Text fontSize={13} color="color11">
        {t('validFor', { minutes: left })}
      </Text>
      <Button variant="outline" onPress={() => start.mutate()}>
        {t('newCode')}
      </Button>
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
