import type { LinkableStore } from '@repo/contracts';
import { Input, Label, ScrollView, Text, XStack, YStack } from '@repo/ui';
import { ChevronRight, ExternalLink } from '@repo/ui/icons';
import { Stack, router } from 'expo-router';
import { useState } from 'react';
import { Pressable } from 'react-native';
import { useTranslations } from 'use-intl';

import { isWebStore } from '../../../../lib/store-login';
import { openOnWeb } from '../../../../lib/web-links';

const STORES: LinkableStore[] = [
  'gog',
  'amazon',
  'nintendo',
  'epic',
  'ea',
  'psn',
  'steam',
  'xbox',
];

export default function LinkStore() {
  const t = useTranslations('linkStore');
  const tStore = useTranslations('store');
  const [label, setLabel] = useState('');

  function open(store: LinkableStore) {
    const params = label.trim() ? { label: label.trim() } : {};
    if (isWebStore(store)) openOnWeb('/account/libraries');
    else if (store === 'steam' || store === 'xbox')
      router.push({ pathname: `/link/${store}`, params });
    else
      router.push({ pathname: '/login/[store]', params: { store, ...params } });
  }

  return (
    <ScrollView
      flex={1}
      bg="background"
      contentContainerStyle={{ padding: 16, gap: 10 }}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ title: t('title') }} />
      <YStack gap={6} mb={8}>
        <Label htmlFor="account-label">{t('labelField')}</Label>
        <Input
          id="account-label"
          value={label}
          onChangeText={setLabel}
          placeholder={t('labelPlaceholder')}
          maxLength={60}
        />
      </YStack>

      {STORES.map((store) => (
        <Pressable
          key={store}
          onPress={() => open(store)}
          accessibilityRole="button"
        >
          {({ pressed }) => (
            <XStack
              items="center"
              gap={12}
              px={14}
              py={12}
              rounded={12}
              borderWidth={1}
              borderColor="borderColor"
              bg={pressed ? 'color4' : 'color2'}
            >
              <YStack flex={1} gap={2}>
                <Text fontSize={16} color="color12">
                  {tStore(store)}
                </Text>
                <Text fontSize={13} color="color11">
                  {t(`hint.${store}`)}
                </Text>
              </YStack>
              {isWebStore(store) ? (
                <ExternalLink size={16} color="color11" />
              ) : (
                <ChevronRight size={16} color="color11" />
              )}
            </XStack>
          )}
        </Pressable>
      ))}
    </ScrollView>
  );
}
