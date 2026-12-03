import { useTheme } from '@repo/ui';
import { CircleUser, Heart, Library, ListMusic } from '@repo/ui/icons';
import { router, Tabs } from 'expo-router';
import { useTranslations } from 'use-intl';

export default function TabsLayout() {
  const t = useTranslations('tabs');
  const theme = useTheme();

  return (
    <Tabs
      // `popToTopOnBlur` qui non fa niente: cerca la pila della tab in
      // `route.state`, che Expo Router non riempie. Si chiude la pila della
      // tab che si lascia al tocco, quando è ancora quella attiva.
      screenListeners={{
        tabPress: () => {
          if (router.canDismiss()) router.dismissAll();
        },
      }}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: theme.background?.val },
        tabBarStyle: {
          backgroundColor: theme.background?.val,
          borderTopColor: theme.borderColor?.val,
        },
        tabBarActiveTintColor: theme.accent11?.val,
        tabBarInactiveTintColor: theme.color11?.val,
      }}
    >
      <Tabs.Screen
        name="(backlog)"
        options={{
          title: t('backlog'),
          tabBarIcon: ({ focused, size }) => (
            <Library color={focused ? 'accent11' : 'color11'} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="(playlist)"
        options={{
          title: t('playlist'),
          tabBarIcon: ({ focused, size }) => (
            <ListMusic color={focused ? 'accent11' : 'color11'} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="(wishlist)"
        options={{
          title: t('wishlist'),
          tabBarIcon: ({ focused, size }) => (
            <Heart color={focused ? 'accent11' : 'color11'} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="(account)"
        options={{
          title: t('account'),
          tabBarIcon: ({ focused, size }) => (
            <CircleUser color={focused ? 'accent11' : 'color11'} size={size} />
          ),
        }}
      />
    </Tabs>
  );
}
