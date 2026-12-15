import { parseXboxWishlistLink } from '@repo/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Text,
  XStack,
  YStack,
} from '@repo/ui';
import { ExternalLink } from '@repo/ui/icons';
import { useId, useState } from 'react';
import { useTranslations } from 'use-intl';

import { useSyncWishlist } from '@/components/use-sync-wishlist';
import { WishlistStep } from '@/components/wishlist-step';

// xbox.com sceglie da sé la lingua dell'utente.
const XBOX_WISHLIST_URL = 'https://www.xbox.com/wishlist';

/**
 * Il link della wishlist Xbox, incollato una volta: xbox.com dà l'id della
 * lista solo nel link «Condividi», e con l'id PileCue la legge col token
 * dell'account anche quando torna privata (`plans/xbox-wishlist.md`). Lo
 * aprono il cuore della scheda Xbox senza link, «Cambia il link» nel menu e
 * l'errore di un link che non si legge.
 */
export function XboxWishlistDialog({
  accountId,
  open,
  onOpenChange,
}: {
  accountId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('wishlist.store.xbox');
  const inputId = useId();
  const sync = useSyncWishlist(accountId);
  const [link, setLink] = useState('');
  const [invalid, setInvalid] = useState(false);

  const close = (next: boolean) => {
    if (!next) {
      setLink('');
      setInvalid(false);
    }
    onOpenChange(next);
  };

  const submit = () => {
    if (!parseXboxWishlistLink(link)) {
      setInvalid(true);
      return;
    }
    sync.mutate({ xbox: { link } }, { onSuccess: () => close(false) });
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <YStack gap={20}>
            <WishlistStep number={1} text={t('stepShare')}>
              <Button
                type="button"
                variant="outline"
                self="flex-start"
                onClick={() =>
                  window.open(XBOX_WISHLIST_URL, '_blank', 'noopener')
                }
              >
                {t('open')}
                <ExternalLink size={14} color="color12" aria-hidden />
              </Button>
            </WishlistStep>

            <WishlistStep number={2} text={t('stepPaste')}>
              <YStack>
                <Input
                  id={inputId}
                  aria-label={t('stepPaste')}
                  aria-invalid={invalid}
                  aria-describedby={`${inputId}-check`}
                  value={link}
                  onChange={(event) => {
                    setLink(event.target.value);
                    setInvalid(false);
                  }}
                  placeholder={t('placeholder')}
                  autoComplete="off"
                  spellCheck={false}
                />
                {/* Sempre in pagina, anche vuota: un'area `status` che compare
                    insieme al suo testo non viene annunciata. Vuota è alta
                    zero, o lascia un buco fra i passi. */}
                <Text
                  id={`${inputId}-check`}
                  role="status"
                  fontSize={13}
                  lineHeight="18px"
                  mt={invalid ? 6 : 0}
                  color="red11"
                >
                  {invalid ? t('invalidLink') : ''}
                </Text>
              </YStack>
            </WishlistStep>

            <WishlistStep number={3} text={t('stepPrivate')} />

            <XStack gap={8} justify="flex-end" flexWrap="wrap">
              <Button
                type="button"
                variant="outline"
                onClick={() => close(false)}
              >
                {t('cancel')}
              </Button>
              <Button
                type="submit"
                disabled={link.trim().length === 0 || sync.isPending}
              >
                {t('import')}
              </Button>
            </XStack>
          </YStack>
        </form>
      </DialogContent>
    </Dialog>
  );
}
