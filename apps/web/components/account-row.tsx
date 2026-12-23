import { Text, XStack, YStack } from '@repo/ui';
import type { ReactNode } from 'react';

/**
 * Una riga delle schede del profilo: icona, titolo con una nota sotto, e il
 * gesto a destra. `children` è ciò che sta sotto la riga, allineato al testo.
 */
export function AccountRow({
  icon,
  title,
  badge,
  detail,
  action,
  children,
  first = false,
  inset = false,
}: {
  icon?: ReactNode;
  title: string;
  badge?: ReactNode;
  detail?: string;
  action?: ReactNode;
  children?: ReactNode;
  /** La prima della scheda: senza la linea sopra. */
  first?: boolean;
  /** Dentro un'altra riga: senza i margini della scheda. */
  inset?: boolean;
}) {
  return (
    <XStack
      gap={16}
      px={inset ? 0 : 16}
      py={inset ? 12 : 16}
      borderTopWidth={first ? 0 : 1}
      borderColor="border-color"
    >
      {icon && (
        <XStack
          width={40}
          height={40}
          shrink={0}
          items="center"
          justify="center"
          rounded={10}
          bg="color4"
          aria-hidden
        >
          {icon}
        </XStack>
      )}
      <YStack grow={1} shrink={1} flexBasis={0} minW={0} gap={4}>
        <XStack items="center" gap={12} minH={inset ? 0 : 40}>
          <YStack gap={2} grow={1} shrink={1} flexBasis={0} minW={0}>
            <XStack items="center" gap={8} flexWrap="wrap">
              <Text
                fontWeight="500"
                color="color12"
                style={{ overflowWrap: 'anywhere' }}
              >
                {title}
              </Text>
              {badge}
            </XStack>
            {detail && (
              <Text fontSize={13} lineHeight="18px" color="color11">
                {detail}
              </Text>
            )}
          </YStack>
          {action}
        </XStack>
        {children}
      </YStack>
    </XStack>
  );
}
