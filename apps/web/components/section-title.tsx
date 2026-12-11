import { DetailPanelTitle, XStack } from '@repo/ui';
import type { IconProps } from '@repo/ui/icons';
import type { ComponentType, ReactNode } from 'react';

/**
 * Viola tenue e non pieno: accanto ci sono le tessere dei marchi veri
 * (HowLongToBeat, IsThereAnyDeal), e un'icona nostra non deve sembrarne uno.
 */
export function SectionIcon({
  icon: Icon,
}: {
  icon: ComponentType<IconProps>;
}) {
  return (
    <XStack
      width={20}
      height={20}
      rounded={4}
      bg="accent5"
      items="center"
      justify="center"
      shrink={0}
    >
      <Icon size={14} strokeWidth={2.25} color="accent11" aria-hidden />
    </XStack>
  );
}

export function SectionTitle({
  icon,
  children,
}: {
  icon: ComponentType<IconProps>;
  children: ReactNode;
}) {
  return (
    <XStack items="center" gap={10}>
      <SectionIcon icon={icon} />
      <DetailPanelTitle>{children}</DetailPanelTitle>
    </XStack>
  );
}
