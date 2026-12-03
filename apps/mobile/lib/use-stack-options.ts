import { useTheme } from '@repo/ui';

export function useStackOptions() {
  const theme = useTheme();
  return {
    headerStyle: { backgroundColor: theme.background?.val },
    headerTintColor: theme.color12?.val,
    headerShadowVisible: false,
    contentStyle: { backgroundColor: theme.background?.val },
  };
}
