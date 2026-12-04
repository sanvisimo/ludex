import {
  Button,
  ScrollView,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Text,
  XStack,
  YStack,
} from '@repo/ui';
import { ChevronRight, ExternalLink } from '@repo/ui/icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';

import { authClient } from '../../../lib/auth';
import { api } from '../../../lib/orpc';
import type { LocaleChoice, ThemeChoice } from '../../../lib/preferences';
import { usePreferences } from '../../../lib/preferences';
import { openOnWeb } from '../../../lib/web-links';

export default function Account() {
  const t = useTranslations('account');
  const tTheme = useTranslations('theme');
  const tLocale = useTranslations('locale');
  const queryClient = useQueryClient();
  const { data: session } = authClient.useSession();
  const { theme, setTheme, locale, setLocale } = usePreferences();
  const accounts = useQuery(api.accounts.list.queryOptions());

  const themes: Record<ThemeChoice, string> = {
    system: tTheme('system'),
    light: tTheme('light'),
    dark: tTheme('dark'),
  };
  const locales: Record<LocaleChoice, string> = {
    system: tLocale('system'),
    it: tLocale('it'),
    en: tLocale('en'),
  };

  async function signOut() {
    await authClient.signOut();
    queryClient.clear();
  }

  return (
    <ScrollView
      flex={1}
      bg="background"
      contentContainerStyle={{ padding: 20 }}
    >
      <YStack gap={24}>
        <YStack gap={4}>
          <Text fontSize={20} fontWeight="700" color="color12">
            {session?.user.name}
          </Text>
          <Text color="color11">{session?.user.email}</Text>
        </YStack>

        <Section title={t('preferences')}>
          <Choice
            label={tTheme('label')}
            items={themes}
            value={theme}
            onChange={setTheme}
          />
          <Choice
            label={tLocale('label')}
            items={locales}
            value={locale}
            onChange={setLocale}
          />
        </Section>

        <Section title={t('stores')}>
          <Button
            variant="outline"
            justify="space-between"
            onPress={() => router.push('/libraries')}
          >
            <Text color="color12">{t('libraries')}</Text>
            <XStack items="center" gap={8}>
              {accounts.data ? (
                <Text color="color11">
                  {storeCount(t, accounts.data.length)}
                </Text>
              ) : null}
              <ChevronRight size={16} />
            </XStack>
          </Button>
        </Section>

        <Section title={t('onWeb')}>
          <WebRow label={t('profile')} path="/account/profile" />
          <WebRow label={t('deleteAccount')} path="/account/profile" />
        </Section>

        <Button
          variant="outline"
          justify="space-between"
          onPress={() => router.push('/info')}
        >
          <Text color="color12">{t('info')}</Text>
          <ChevronRight size={16} />
        </Button>

        <Button variant="outline" onPress={signOut}>
          {t('signOut')}
        </Button>
      </YStack>
    </ScrollView>
  );
}

// Hermes non ha `Intl.PluralRules`: un `plural` di ICU non si formatta, e la
// forma si sceglie qui.
function storeCount(
  t: ReturnType<typeof useTranslations<'account'>>,
  count: number,
) {
  if (count === 0) return t('storeNone');
  if (count === 1) return t('storeOne');
  return t('storeMany', { count });
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <YStack gap={8}>
      <Text fontSize={12} fontWeight="600" color="color11">
        {title.toUpperCase()}
      </Text>
      {children}
    </YStack>
  );
}

function Choice<T extends string>({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <XStack items="center" justify="space-between" gap={12}>
      <Text color="color12">{label}</Text>
      <Select
        items={items}
        value={value}
        onValueChange={(next: string) => onChange(next as T)}
      >
        <SelectTrigger width={180}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(Object.keys(items) as T[]).map((key) => (
            <SelectItem key={key} value={key}>
              {items[key]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </XStack>
  );
}

function WebRow({ label, path }: { label: string; path: string }) {
  return (
    <Button
      variant="outline"
      justify="space-between"
      onPress={() => openOnWeb(path)}
    >
      <Text color="color12">{label}</Text>
      <ExternalLink size={16} />
    </Button>
  );
}
