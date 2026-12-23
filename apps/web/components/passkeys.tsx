import { addPasskey, authClient } from '@repo/auth/client';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Label,
  Skeleton,
  Text,
  YStack,
  toast,
} from '@repo/ui';
import { EllipsisVertical, Fingerprint, Pencil, Trash2 } from '@repo/ui/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useFormatter, useTranslations } from 'use-intl';

import { AccountRow } from '@/components/account-row';
import { useAuthErrorMessage } from '@/lib/auth-error';

const PASSKEYS_KEY = ['auth', 'passkeys'] as const;

type Passkey = {
  id: string;
  name: string | null;
  createdAt: string | null;
  /** Il gestore che la tiene, se si fa riconoscere: Apple non lo dice. */
  manager: string | null;
};

/** Le passkey dell'account: aggiungerle, rinominarle, toglierle. */
export function Passkeys() {
  const t = useTranslations('account.passkeys');
  const authErrorMessage = useAuthErrorMessage();
  const format = useFormatter();
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<Passkey | null>(null);

  const passkeys = useQuery({
    queryKey: PASSKEYS_KEY,
    queryFn: async () => {
      const { data, error } = await authClient.$fetch<Passkey[]>(
        '/passkey/list-user-passkeys',
        { method: 'GET' },
      );
      if (error) throw error;
      return data;
    },
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await authClient.passkey.deletePasskey({ id });
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: PASSKEYS_KEY });
      toast.success(t('removed'));
    },
    onError: (error) =>
      toast.error(
        authErrorMessage(error as { code?: string }, t('removeFailed')),
      ),
  });

  const titleOf = (row: Passkey) => row.name || row.manager || t('unnamed');

  return (
    <>
      <AccountRow
        icon={<Fingerprint size={18} />}
        title={t('title')}
        detail={t('description')}
        action={
          <Button variant="outline" onClick={() => setAdding(true)}>
            {t('add')}
          </Button>
        }
      >
        {passkeys.isPending ? (
          <Skeleton height={40} width="100%" rounded={8} />
        ) : passkeys.error ? (
          <Text fontSize={14} color="red11">
            {t('loadFailed')}
          </Text>
        ) : (
          passkeys.data.length > 0 && (
            <YStack mt={8} mb={-12}>
              {passkeys.data.map((row) => {
                const title = titleOf(row);
                return (
                  <AccountRow
                    key={row.id}
                    inset
                    title={title}
                    detail={[
                      row.manager !== title && row.manager,
                      row.createdAt &&
                        format.dateTime(new Date(row.createdAt), {
                          dateStyle: 'long',
                        }),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    action={
                      <DropdownMenu align="end">
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t('menu', { name: title })}
                              disabled={remove.isPending}
                            >
                              <EllipsisVertical size={16} color="color12" />
                            </Button>
                          }
                        />
                        <DropdownMenuContent width={176}>
                          <DropdownMenuItem
                            icon={<Pencil size={16} />}
                            onClick={() => setRenaming(row)}
                          >
                            {t('rename')}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            icon={<Trash2 size={16} color="red11" />}
                            destructive
                            onClick={() => remove.mutate(row.id)}
                          >
                            {t('remove')}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    }
                  />
                );
              })}
            </YStack>
          )
        )}
      </AccountRow>
      <AddPasskeyDialog open={adding} onOpenChange={setAdding} />
      <Dialog
        open={renaming !== null}
        onOpenChange={(open) => !open && setRenaming(null)}
      >
        <DialogContent size="compact">
          {renaming && (
            <RenameForm
              key={renaming.id}
              id={renaming.id}
              current={titleOf(renaming)}
              onDone={() => setRenaming(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function RenameForm({
  id,
  current,
  onDone,
}: {
  id: string;
  current: string;
  onDone: () => void;
}) {
  const t = useTranslations('account.passkeys');
  const authErrorMessage = useAuthErrorMessage();
  const queryClient = useQueryClient();
  const fieldId = useId();
  const [name, setName] = useState(current);

  const rename = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.passkey.updatePasskey({
        id,
        name: name.trim(),
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: PASSKEYS_KEY });
      onDone();
    },
    onError: (error) =>
      toast.error(
        authErrorMessage(error as { code?: string }, t('renameFailed')),
      ),
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) rename.mutate();
      }}
    >
      <YStack gap={16}>
        <DialogHeader>
          <DialogTitle>{t('renameTitle')}</DialogTitle>
          <DialogDescription>{t('renameDescription')}</DialogDescription>
        </DialogHeader>
        <YStack gap={8}>
          <Label htmlFor={fieldId}>{t('name')}</Label>
          <Input
            id={fieldId}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={60}
            autoFocus
          />
        </YStack>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onDone}>
            {t('cancel')}
          </Button>
          <Button type="submit" disabled={!name.trim() || rename.isPending}>
            {t('save')}
          </Button>
        </DialogFooter>
      </YStack>
    </form>
  );
}

function AddPasskeyDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('account.passkeys');
  const authErrorMessage = useAuthErrorMessage();
  const queryClient = useQueryClient();
  const passwordId = useId();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const change = (value: boolean) => {
    if (!value) {
      setPassword('');
      setError(null);
    }
    onOpenChange(value);
  };

  const add = useMutation({
    mutationFn: () => addPasskey(password),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: PASSKEYS_KEY });
      toast.success(t('added'));
      change(false);
    },
    onError: (e) =>
      setError(authErrorMessage(e as { code?: string }, t('addFailed'))),
  });

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setError(null);
            if (password) add.mutate();
          }}
        >
          <YStack gap={16}>
            <DialogHeader>
              <DialogTitle>{t('dialogTitle')}</DialogTitle>
              <DialogDescription>{t('dialogDescription')}</DialogDescription>
            </DialogHeader>

            <YStack gap={8}>
              <Label htmlFor={passwordId}>{t('password')}</Label>
              <Input
                id={passwordId}
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                autoFocus
              />
            </YStack>

            {error && (
              <Text role="alert" fontSize={14} lineHeight="20px" color="red11">
                {error}
              </Text>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => change(false)}
                disabled={add.isPending}
              >
                {t('cancel')}
              </Button>
              <Button type="submit" disabled={!password || add.isPending}>
                {t('submit')}
              </Button>
            </DialogFooter>
          </YStack>
        </form>
      </DialogContent>
    </Dialog>
  );
}
