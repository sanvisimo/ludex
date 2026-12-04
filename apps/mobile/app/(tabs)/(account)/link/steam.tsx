import {
  Button,
  Input,
  Label,
  ScrollView,
  Separator,
  Text,
  YStack,
  toast,
} from '@repo/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslations } from 'use-intl';

import { api, client } from '../../../../lib/orpc';

export default function LinkSteam() {
  const t = useTranslations('linkSteam');
  const { label } = useLocalSearchParams<{ label?: string }>();
  const queryClient = useQueryClient();
  const [profile, setProfile] = useState('');

  const link = useMutation({
    mutationFn: () =>
      client.accounts.link({
        store: 'steam',
        value: profile.trim(),
        label: label || null,
        state: null,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: api.accounts.list.key(),
      });
      toast.success(t('linked'));
      router.dismissTo('/libraries');
    },
  });

  return (
    <ScrollView
      flex={1}
      bg="background"
      contentContainerStyle={{ padding: 16, gap: 20 }}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ title: 'Steam' }} />

      <YStack gap={10}>
        <Text fontSize={12} fontWeight="600" color="color11">
          {t('profileTitle').toUpperCase()}
        </Text>
        <Label htmlFor="steam-profile">{t('profileField')}</Label>
        <Input
          id="steam-profile"
          value={profile}
          onChangeText={setProfile}
          placeholder={t('profilePlaceholder')}
          autoCapitalize="none"
          autoCorrect={false}
          onSubmitEditing={() => profile.trim() && link.mutate()}
        />
        {link.isError ? (
          <Text fontSize={13} color="red11">
            {t('profileFailed')}
          </Text>
        ) : null}
        <Button
          disabled={profile.trim() === '' || link.isPending}
          onPress={() => link.mutate()}
        >
          {t('profileSubmit')}
        </Button>
        <Text fontSize={13} color="color11">
          {t('profileHint')}
        </Text>
      </YStack>

      <Separator />

      <YStack gap={10}>
        <Text fontSize={12} fontWeight="600" color="color11">
          {t('familyTitle').toUpperCase()}
        </Text>
        <Text color="color12">{t('familyHint')}</Text>
        <Button
          variant="outline"
          onPress={() =>
            router.push({
              pathname: '/login/[store]',
              params: { store: 'steam', ...(label ? { label } : {}) },
            })
          }
        >
          {t('familySubmit')}
        </Button>
        <Text fontSize={13} color="color11">
          {t('familyLimit')}
        </Text>
      </YStack>
    </ScrollView>
  );
}
