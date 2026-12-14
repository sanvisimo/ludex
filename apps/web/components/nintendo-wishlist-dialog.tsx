import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Text,
  XStack,
  YStack,
  toast,
} from '@repo/ui';
import { Bookmark, ExternalLink } from '@repo/ui/icons';
import { useEffect, useRef } from 'react';
import { useTranslations } from 'use-intl';

import { Muted } from '@/components/detail-text';
import { nintendoBookmarklet } from '@/lib/nintendo-bookmarklet';

// La wishlist sul negozio europeo, nel mercato dei prezzi (`NINTENDO_MARKET`).
const STORE_WISHLIST_URL = 'https://store.nintendo.com/it-it/account/wishlist';

/**
 * Come si porta la wishlist Nintendo in PileCue: il preferito da trascinare una
 * volta, e il clic sulla pagina del negozio a ogni aggiornamento
 * (`plans/nintendo-wishlist.md`). Lo aprono il cuore della scheda Nintendo e
 * «Aggiorna» della lista.
 */
export function NintendoWishlistDialog({
  accountId,
  open,
  onOpenChange,
}: {
  accountId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('wishlist.store.nintendo');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>

        <YStack gap={20}>
          <Step number={1} text={t('stepOnce')}>
            <YStack gap={8} items="flex-start">
              <BookmarkletButton accountId={accountId} />
              <Muted fontSize={13}>{t('dragHint')}</Muted>
            </YStack>
          </Step>

          <Step number={2} text={t('stepEach')}>
            <Button
              variant="outline"
              self="flex-start"
              onClick={() =>
                window.open(STORE_WISHLIST_URL, '_blank', 'noopener')
              }
            >
              {t('open')}
              <ExternalLink size={14} color="color12" aria-hidden />
            </Button>
          </Step>

          <Muted fontSize={13}>{t('note')}</Muted>

          <XStack justify="flex-end">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {t('close')}
            </Button>
          </XStack>
        </YStack>
      </DialogContent>
    </Dialog>
  );
}

function Step({
  number,
  text,
  children,
}: {
  number: number;
  text: string;
  children: React.ReactNode;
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

/**
 * Il pulsante da trascinare nei preferiti: un `<a>` del browser, non il
 * `Button` reso come link, che intercetta la pressione e su Firefox e Zen non
 * si lascia trascinare. React non scrive un `href` `javascript:` (lo sostituisce
 * con uno che lancia un errore): lo si mette sul DOM dopo il montaggio.
 */
function BookmarkletButton({ accountId }: { accountId: string }) {
  const t = useTranslations('wishlist.store.nintendo');
  const ref = useRef<HTMLAnchorElement>(null);
  const href = nintendoBookmarklet({
    origin: typeof window === 'undefined' ? '' : window.location.origin,
    accountId,
    messages: {
      wrongPage: t('wrongPage'),
      notLoggedIn: t('notLoggedIn'),
      failed: t('failed'),
    },
  });

  useEffect(() => {
    ref.current?.setAttribute('href', href);
  }, [href]);

  return (
    <a
      ref={ref}
      title={t('bookmark')}
      style={{ textDecoration: 'none', cursor: 'grab', borderRadius: 8 }}
      onClick={(event) => {
        event.preventDefault();
        toast.info(t('dragOnly'));
      }}
    >
      <XStack
        height={32}
        px={10}
        gap={6}
        rounded={8}
        items="center"
        bg="actionBackground hover:actionBackgroundHover"
      >
        <Bookmark size={16} color="actionColor" aria-hidden />
        <Text fontSize={14} fontWeight="500" color="actionColor">
          {t('bookmark')}
        </Text>
      </XStack>
    </a>
  );
}
