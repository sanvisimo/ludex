import { Card, Text, YStack } from '@repo/ui';
import { createFileRoute } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';
import { AccountSectionHeader } from '@/components/account-section';
import { AccountData } from '@/components/account-data';
import { ActiveSessions } from '@/components/active-sessions';
import { ChangePassword } from '@/components/change-password';
import { Passkeys } from '@/components/passkeys';
import { ProfileDetails } from '@/components/profile-details';

export const Route = createFileRoute('/_app/account/profile')({
  component: ProfileSection,
});
function ProfileSection() {
  const t = useTranslations('account.review');
  const tSessions = useTranslations('account.sessions');
  return (
    <>
      <AccountSectionHeader
        title={t('profileTitle')}
        description={t('profileDescription')}
      />
      <ProfileDetails />
      <Block title={t('security')}>
        <Card gap={0} py={0} overflow="hidden">
          <ChangePassword />
          <Passkeys />
        </Card>
      </Block>
      <Block title={tSessions('title')}>
        <ActiveSessions />
      </Block>
      <Block title={t('dataManagement')}>
        <AccountData />
      </Block>
    </>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <YStack gap={12}>
      <Text
        render="h3"
        m={0}
        fontFamily="heading"
        fontSize={18}
        fontWeight="600"
        color="color12"
      >
        {title}
      </Text>
      {children}
    </YStack>
  );
}
