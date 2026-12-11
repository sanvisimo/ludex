import {
  Button,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Text,
  toast,
  XStack,
  YStack,
} from '@repo/ui';
import { Copy } from '@repo/ui/icons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslations } from 'use-intl';

import { useApiErrorMessage } from '@/lib/api-error';
import { api, client } from '@/lib/orpc';

const linkOf = (token: string) =>
  `${window.location.origin}/shared/wrapped/${token}`;

/**
 * «Condividi» del Wrapped, come quello delle playlist: dice prima cosa esce —
 * le schede e il nome dell'account — poi crea il link, lo mostra e lo toglie.
 */
export function WrappedShareForm({
  year,
  shareToken,
  onDone,
}: {
  year: number;
  shareToken: string | null;
  onDone: () => void;
}) {
  const t = useTranslations('wrapped.shareDialog');
  const errorMessage = useApiErrorMessage();
  const queryClient = useQueryClient();
  const fieldId = useId();
  const [token, setToken] = useState(shareToken);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: api.wrapped.key() });

  const share = useMutation({
    mutationFn: () => client.wrapped.share({ year }),
    onSuccess: async (result) => {
      setToken(result.token);
      await refresh();
    },
    onError: (error) =>
      toast.error(errorMessage(error, { fallback: t('failed') })),
  });

  const unshare = useMutation({
    mutationFn: () => client.wrapped.unshare({ year }),
    onSuccess: async () => {
      setToken(null);
      await refresh();
      toast.success(t('stopped'));
    },
    onError: (error) =>
      toast.error(errorMessage(error, { fallback: t('failed') })),
  });

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t('copied'));
    } catch {
      toast.error(t('copyFailed'));
    }
  }

  return (
    <YStack gap={16}>
      <DialogHeader>
        <DialogTitle>{t('title', { year })}</DialogTitle>
        <DialogDescription>{t('description')}</DialogDescription>
      </DialogHeader>

      {token !== null && (
        <YStack gap={8}>
          <Label htmlFor={fieldId}>{t('linkLabel')}</Label>
          <XStack gap={8} items="center">
            <YStack flex={1} minW={0}>
              <Input
                id={fieldId}
                readOnly
                value={linkOf(token)}
                width="100%"
                onFocus={(event) => event.currentTarget.select()}
              />
            </YStack>
            <Button variant="outline" onClick={() => void copy(linkOf(token))}>
              <Copy size={16} color="color12" />
              {t('copy')}
            </Button>
          </XStack>
          <Text fontSize={13} lineHeight="18px" color="color11">
            {t('stopHint')}
          </Text>
        </YStack>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          {t('close')}
        </Button>
        {token === null ? (
          <Button onClick={() => share.mutate()} disabled={share.isPending}>
            {t('create')}
          </Button>
        ) : (
          <Button
            variant="destructive"
            onClick={() => unshare.mutate()}
            disabled={unshare.isPending}
          >
            {t('stop')}
          </Button>
        )}
      </DialogFooter>
    </YStack>
  );
}
