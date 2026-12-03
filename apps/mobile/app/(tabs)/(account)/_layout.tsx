import { Stack } from 'expo-router';
import { useTranslations } from 'use-intl';

import { useStackOptions } from '../../../lib/use-stack-options';

// Senza, la tab apre la prima rotta che Expo Router trova, ed era Info.
export const unstable_settings = { anchor: 'account' };

export default function AccountStackLayout() {
  const t = useTranslations('tabs');
  const screenOptions = useStackOptions();

  return (
    <Stack screenOptions={screenOptions}>
      <Stack.Screen name="account" options={{ title: t('account') }} />
    </Stack>
  );
}
