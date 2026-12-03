import { Text, XStack, YStack } from '@repo/ui';
import * as WebBrowser from 'expo-web-browser';
import { useTranslations } from 'use-intl';

/**
 * Lo chiede l'accordo commerciale con IGDB: su ogni schermata che ne mostra i
 * dati (plans/attribuzione-igdb.md).
 */
export function Credits() {
  const t = useTranslations('legal');

  return (
    <YStack items="center" gap={4} px={16} py={12}>
      <Text fontSize={12} lineHeight="16px" color="color11">
        © {new Date().getFullYear()} sanvisimo
      </Text>
      <Text fontSize={12} lineHeight="16px" color="color11">
        {t('madeWith')}
      </Text>

      <XStack justify="center" gap={4}>
        <Text fontSize={12} lineHeight="16px" color="color11">
          {t('poweredByIgdb')}
        </Text>
        <Text
          fontSize={12}
          lineHeight="16px"
          color="color11"
          textDecorationLine="underline"
          role="link"
          onPress={() =>
            void WebBrowser.openBrowserAsync('https://www.igdb.com')
          }
        >
          IGDB
        </Text>
      </XStack>
    </YStack>
  );
}
