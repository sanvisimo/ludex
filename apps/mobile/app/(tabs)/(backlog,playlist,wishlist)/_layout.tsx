import { Stack } from 'expo-router';
import { useTranslations } from 'use-intl';

import { useStackOptions } from '../../../lib/use-stack-options';

// Senza la prima schermata di ogni tab, un gioco aperto da un link diretto
// avrebbe sotto la pila vuota, e «indietro» uscirebbe dall'app.
export const unstable_settings = {
  backlog: { anchor: 'backlog' },
  playlist: { anchor: 'playlist' },
  wishlist: { anchor: 'wishlist' },
};

type Tab = keyof typeof unstable_settings;

// Lo stesso layout fa da pila a tre tab, e ciascuna conosce solo la sua prima
// schermata: dichiarare le altre fa protestare Expo Router.
export default function TabStackLayout({ segment }: { segment: string }) {
  const t = useTranslations('tabs');
  const screenOptions = useStackOptions();
  const tab = segment.slice(1, -1) as Tab;

  return (
    <Stack screenOptions={screenOptions}>
      <Stack.Screen name={tab} options={{ title: t(tab) }} />
      <Stack.Screen
        name="games/[slug]/index"
        options={{ headerShown: false }}
      />
    </Stack>
  );
}
