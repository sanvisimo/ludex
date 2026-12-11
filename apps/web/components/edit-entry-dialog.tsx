import type {
  BacklogEntry,
  BacklogStatus,
  Medium,
  OwnershipInput,
  Store,
  UserTagKind,
} from '@repo/contracts';
import {
  backlogStatusValues,
  mediumValues,
  storeValues,
} from '@repo/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Text,
  Textarea,
  toast,
  RatingStars,
  XStack,
} from '@repo/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'use-intl';
import { useEffect, useState } from 'react';

import { OwnershipBadges, ownershipKey } from '@/components/ownership-badges';
import { PlatformCombobox } from '@/components/platform-combobox';
import { useRatingLabels } from '@/lib/rating-labels';
import { TagPicker } from '@/components/tag-picker';
import { useApiErrorMessage } from '@/lib/api-error';
import { useMediumLabels, useStatusLabels, useStoreLabels } from '@/lib/labels';
import { api, client } from '@/lib/orpc';
import { useRemoveOwnership } from '@/lib/remove-ownership';

const NO_STORE = '__nessuno__';
// Vedi `add-game-dialog`: non dichiarare il supporto vuol dire «non lo so», e
// una riga che non lo sa se la prende il primo import che passa.
const NO_MEDIUM = '__nessuno__';

/**
 * `YYYY-MM-DD` nel fuso di chi guarda, la forma che vuole `<input type="date">`.
 * Non `toISOString`, che è in UTC: a mezzanotte e mezza in Italia darebbe il
 * giorno prima.
 */
function toDateInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** L'ultima partita più recente fra quella scritta a mano e quelle dei negozi. */
function lastPlayedOf(entry: BacklogEntry) {
  return [entry.lastPlayedAt, ...entry.ownerships.map((o) => o.lastPlayedAt)]
    .filter((date): date is Date => date !== null)
    .sort((a, b) => b.getTime() - a.getTime())[0];
}

/** Un intero non negativo da un campo numerico; vuoto vale zero. */
function wholeNumber(value: string) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function namesOf(entry: BacklogEntry | null, kind: UserTagKind) {
  return (entry?.tags ?? [])
    .filter((tag) => tag.kind === kind)
    .map((tag) => tag.name);
}

// Le copie aggiunte restano in sospeso fino al salvataggio, così chiudere
// il modulo senza salvare non modifica i possessi.
export function EditEntryDialog({
  entry,
  onOpenChange,
}: {
  entry: BacklogEntry | null;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('editEntry');
  const ratingLabels = useRatingLabels();
  const statusLabels = useStatusLabels();
  const storeLabels = useStoreLabels();
  const mediumLabels = useMediumLabels();
  const errorMessage = useApiErrorMessage();
  const queryClient = useQueryClient();

  const [status, setStatus] = useState<BacklogStatus>('backlog');
  const [rating, setRating] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [addedAt, setAddedAt] = useState('');
  const [lastPlayed, setLastPlayed] = useState('');
  const [hours, setHours] = useState('');
  const [minutes, setMinutes] = useState('');
  const [sessions, setSessions] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [pending, setPending] = useState<OwnershipInput[]>([]);
  const [platformSlug, setPlatformSlug] = useState<string | null>(null);
  const [store, setStore] = useState<string>(NO_STORE);
  const [medium, setMedium] = useState<string>(NO_MEDIUM);

  // Il form si ricarica quando cambia la riga, non a ogni render: `entry` arriva
  // da una query che si aggiorna da sé, e ricopiarla sempre cancellerebbe ciò
  // che si sta scrivendo.
  useEffect(() => {
    if (!entry) return;
    setStatus(entry.status);
    setRating(entry.rating);
    setNotes(entry.notes ?? '');
    setAddedAt(toDateInput(entry.addedAt));
    const ultima = lastPlayedOf(entry);
    setLastPlayed(ultima ? toDateInput(ultima) : '');
    setHours(String(Math.floor(entry.playedMinutes / 60)));
    setMinutes(String(entry.playedMinutes % 60));
    setSessions(String(entry.playSessions));
    setTags(namesOf(entry, 'tag'));
    setCategories(namesOf(entry, 'category'));
    setPending([]);
    setPlatformSlug(null);
    setStore(NO_STORE);
    setMedium(NO_MEDIUM);
  }, [entry]);

  const platforms = useQuery({
    ...api.platforms.list.queryOptions(),
    staleTime: Infinity,
  });

  const suggestions = useQuery({
    ...api.tags.list.queryOptions(),
    enabled: entry !== null,
  });

  const removeOwnership = useRemoveOwnership();

  const save = useMutation({
    mutationFn: async () => {
      if (!entry) return;

      // Solo se il giorno è cambiato: rimandarlo sempre troncherebbe a
      // mezzanotte l'ora esatta che ha scritto il negozio. Vuoto non si manda,
      // perché la data non si toglie.
      const addedAtChanged =
        addedAt !== '' && addedAt !== toDateInput(entry.addedAt);
      // Come la data di aggiunta, solo se è cambiata: è anche il giorno in cui
      // il server mette la differenza del tempo, e una data mai toccata la
      // metterebbe nel giorno dell'ultima partita del negozio invece che oggi.
      const ultima = lastPlayedOf(entry);
      const lastPlayedChanged =
        lastPlayed !== (ultima ? toDateInput(ultima) : '');
      const playedMinutes = wholeNumber(hours) * 60 + wholeNumber(minutes);
      const playSessions = wholeNumber(sessions);

      await client.backlog.update({
        id: entry.id,
        status,
        rating,
        notes,
        tags: [
          ...tags.map((name) => ({ kind: 'tag' as const, name })),
          ...categories.map((name) => ({ kind: 'category' as const, name })),
        ],
        // Mezzanotte locale: si rilegge con `toDateInput` sullo stesso giorno.
        ...(addedAtChanged ? { addedAt: new Date(`${addedAt}T00:00`) } : {}),
        // Mezzogiorno e non mezzanotte: il server ne prende il giorno in UTC,
        // e la mezzanotte italiana è ancora il giorno prima.
        ...(lastPlayedChanged
          ? {
              lastPlayedAt: lastPlayed ? new Date(`${lastPlayed}T12:00`) : null,
            }
          : {}),
        ...(playedMinutes !== entry.playedMinutes ? { playedMinutes } : {}),
        ...(playSessions !== entry.playSessions ? { playSessions } : {}),
      });

      // In sequenza e non in parallelo: scrivono tutte sulla stessa riga di
      // backlog, e in parallelo si contenderebbero il vincolo unique.
      for (const ownership of pending) {
        await client.backlog.addOwnership({ id: entry.id, ownership });
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: api.backlog.list.key() }),
        queryClient.invalidateQueries({ queryKey: api.games.bySlug.key() }),
        // Il vocabolario può essere cresciuto: i suggerimenti devono saperlo.
        queryClient.invalidateQueries({ queryKey: api.tags.list.key() }),
      ]);
      toast.success(t('saved'));
      onOpenChange(false);
    },
    onError: (error) =>
      toast.error(errorMessage(error, { fallback: t('saveFailed') })),
  });

  const alreadyOwned = new Set((entry?.ownerships ?? []).map(ownershipKey));

  function addPending() {
    if (!platformSlug) return;

    // `NO_STORE` è il sentinella del Select, che non ammette valori vuoti: nei
    // dati diventa `null`, che è ciò che il contratto si aspetta. Convertirlo
    // qui e non al salvataggio tiene `pending` già nella forma dell'API.
    const chosen: OwnershipInput = {
      platformSlug,
      store: store === NO_STORE ? null : (store as Store),
      medium: medium === NO_MEDIUM ? null : (medium as Medium),
    };

    // Aggiungere un possesso che c'è già è innocuo lato server — la scrittura è
    // idempotente — ma mostrarlo due volte nell'elenco sarebbe una bugia.
    const key = ownershipKey(chosen);
    if (
      alreadyOwned.has(key) ||
      pending.some((row) => ownershipKey(row) === key)
    )
      return;

    setPending((current) => [...current, chosen]);
    setPlatformSlug(null);
    setStore(NO_STORE);
    setMedium(NO_MEDIUM);
  }

  return (
    <Dialog open={entry !== null} onOpenChange={onOpenChange}>
      <DialogContent size="wide">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{entry?.game.name ?? ''}</DialogDescription>
        </DialogHeader>

        <div className="grid max-h-[60vh] gap-4 overflow-y-auto pr-3">
          <div className="grid gap-2">
            <Label>{t('statusLabel')}</Label>
            <Select
              items={statusLabels}
              value={status}
              onValueChange={(next) => setStatus(next as BacklogStatus)}
            >
              <SelectTrigger width="100%" aria-label={t('statusLabel')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {backlogStatusValues.map((value) => (
                  <SelectItem key={value} value={value}>
                    {statusLabels[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2">
            <Label>{t('ratingLabel')}</Label>
            <RatingStars
              value={rating}
              onChange={setRating}
              labels={ratingLabels}
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="note">{t('notesLabel')}</Label>
            <Textarea
              id="note"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder={t('notesPlaceholder')}
              maxLength={2000}
            />
          </div>

          <div className="grid gap-2">
            <Label>{t('categoriesLabel')}</Label>
            <TagPicker
              kind="category"
              value={categories}
              suggestions={suggestions.data ?? []}
              onChange={setCategories}
            />
          </div>

          <div className="grid gap-2">
            <Label>{t('tagsLabel')}</Label>
            <TagPicker
              kind="tag"
              value={tags}
              suggestions={suggestions.data ?? []}
              onChange={setTags}
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="added-at">{t('addedAtLabel')}</Label>
            <Input
              id="added-at"
              type="date"
              value={addedAt}
              max={toDateInput(new Date())}
              onChange={(event) => setAddedAt(event.target.value)}
              width={176}
            />
          </div>

          <div className="grid gap-4 md:flex md:flex-wrap md:items-start md:gap-x-6">
            <div className="grid gap-2">
              <Label htmlFor="last-played">{t('lastPlayedLabel')}</Label>
              <Input
                id="last-played"
                type="date"
                value={lastPlayed}
                max={toDateInput(new Date())}
                onChange={(event) => setLastPlayed(event.target.value)}
                width={176}
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="played-hours">{t('playtimeLabel')}</Label>
              <XStack items="center" gap={8} flexWrap="wrap">
                <Input
                  id="played-hours"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={hours}
                  onChange={(event) => setHours(event.target.value)}
                  width={88}
                  aria-label={t('hoursLabel')}
                />
                <Text color="color11">{t('hoursUnit')}</Text>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={59}
                  value={minutes}
                  onChange={(event) => setMinutes(event.target.value)}
                  width={72}
                  aria-label={t('minutesLabel')}
                />
                <Text color="color11">{t('minutesUnit')}</Text>
                {wholeNumber(hours) * 60 + wholeNumber(minutes) === 0 && (
                  <Text color="color11">{t('notPlayed')}</Text>
                )}
              </XStack>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="play-sessions">{t('sessionsLabel')}</Label>
              <Input
                id="play-sessions"
                type="number"
                inputMode="numeric"
                min={0}
                value={sessions}
                onChange={(event) => setSessions(event.target.value)}
                width={88}
              />
            </div>
          </div>

          <div className="grid gap-2">
            <Label>{t('ownershipLabel')}</Label>
            {/* La x c'è solo con più di una copia: l'ultima non si toglie —
                un gioco senza piattaforma è invisibile al filtro hard — e un
                bottone che fallisce sempre è peggio di un bottone che non c'è.
                Togliere qui non è come disfare un'aggiunta in sospeso: scrive
                un rifiuto, e serve a non ritrovarsi il prossimo import addosso. */}
            <OwnershipBadges
              ownerships={entry?.ownerships ?? []}
              onRemove={
                (entry?.ownerships.length ?? 0) > 1 &&
                !removeOwnership.isPending
                  ? (ownership) =>
                      entry &&
                      removeOwnership.mutate({ id: entry.id, ownership })
                  : undefined
              }
            />

            {pending.length > 0 && (
              <div className="grid gap-1">
                <span className="text-muted-foreground">
                  {t('pendingOwnerships', { count: pending.length })}
                </span>
                {/* Anche queste hanno la x, ma è un altro gesto: sono aggiunte
                    non ancora scritte, e disfarle vuol dire solo non
                    scriverle — niente da rimuovere, niente da rifiutare. */}
                <OwnershipBadges
                  ownerships={pending}
                  onRemove={(row) =>
                    setPending((current) =>
                      current.filter(
                        (item) => ownershipKey(item) !== ownershipKey(row),
                      ),
                    )
                  }
                />
              </div>
            )}

            <div className="flex flex-wrap items-start gap-2">
              {/* Vedi `add-game-dialog`: la piattaforma tiene la sua larghezza
                  e sono gli altri a andare a capo. */}
              <div className="min-w-48 flex-1">
                <PlatformCombobox
                  platforms={platforms.data ?? []}
                  value={platformSlug}
                  onValueChange={setPlatformSlug}
                />
              </div>
              <Select
                items={{ [NO_STORE]: t('noStore'), ...storeLabels }}
                value={store}
                onValueChange={(next) => setStore(next as string)}
              >
                <SelectTrigger
                  width={160}
                  shrink={0}
                  aria-label={t('storeLabel')}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_STORE}>{t('noStore')}</SelectItem>
                  {storeValues.map((value) => (
                    <SelectItem key={value} value={value}>
                      {storeLabels[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                items={{ [NO_MEDIUM]: t('noMedium'), ...mediumLabels }}
                value={medium}
                onValueChange={(next) => setMedium(next as string)}
              >
                <SelectTrigger
                  width={160}
                  shrink={0}
                  aria-label={t('mediumLabel')}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_MEDIUM}>{t('noMedium')}</SelectItem>
                  {mediumValues.map((value) => (
                    <SelectItem key={value} value={value}>
                      {mediumLabels[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="outline"
                shrink={0}
                disabled={platformSlug === null}
                onClick={addPending}
              >
                {t('addPlatform')}
              </Button>
            </div>

            {/* Togliere un possesso già salvato non c'è: cancellarlo non
                basterebbe, perché il prossimo import lo ricrea. Serve prima una
                logica di scarto. */}
            <p className="text-muted-foreground">{t('ownershipHint')}</p>
          </div>
        </div>

        <DialogFooter>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending ? t('saving') : t('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
