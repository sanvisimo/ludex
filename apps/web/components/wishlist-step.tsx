import { Text, XStack, YStack } from '@repo/ui';

/** Un passo numerato dei dialoghi che spiegano come portare una wishlist. */
export function WishlistStep({
  number,
  text,
  children,
}: {
  number: number;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <XStack gap={12} items="flex-start">
      <XStack
        width={24}
        height={24}
        rounded={999}
        bg="color4"
        items="center"
        justify="center"
        shrink={0}
      >
        <Text fontSize={13} fontWeight="600" color="color12">
          {number}
        </Text>
      </XStack>
      <YStack gap={10} flex={1} minW={0}>
        <Text fontSize={14} lineHeight="20px" color="color12">
          {text}
        </Text>
        {children}
      </YStack>
    </XStack>
  );
}
