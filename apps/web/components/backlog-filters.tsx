import type {
  BacklogStatus,
  DurationBasis,
  GameType,
  GenreLabel,
  Medium,
  PlaylistQuery,
  ScoreSource,
  Store,
  Subscription,
  UserTagKind,
} from '@repo/contracts';
import {
  attributeKindValues,
  backlogStatusValues,
  durationBasisValues,
} from '@repo/contracts';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
  Badge,
  Button,
  Checkbox,
  Label,
  ScrollView,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Slider,
  Text,
  XStack,
  YStack,
} from '@repo/ui';
import { SlidersHorizontal, X } from '@repo/ui/icons';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'use-intl';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { SearchInput, SortSelect } from '@/components/list-controls';
import { NumberField } from '@/components/number-field';
import { SavePlaylistButton } from '@/components/save-playlist-dialog';
import { SeriesCombobox } from '@/components/series-combobox';
import { statusIcons } from '@/components/status-icon';
import {
  type BacklogFilterState,
  defaultStatus,
  fromPlaylistQuery,
  toggle,
  useBacklogFilter,
  without,
} from '@/lib/backlog-filter';
import {
  useGameTypeLabels,
  useGenreLabels,
  useMediumLabels,
  useStatusLabels,
  useStoreLabels,
  useSubscriptionLabels,
} from '@/lib/labels';
import { api } from '@/lib/orpc';
import { parseRangeInput } from '@/lib/range-input';

/**
 * I filtri del backlog: la barra in alto e il pannello.
 *
 * Non tengono stato loro: leggono e scrivono quello dell'URL tramite
 * `useBacklogFilter`, lo stesso hook che usa la pagina per costruire la query.
 * Sono due letture della stessa cosa, non due copie da tenere allineate. Le
 * regole stanno sul contratto (`BacklogFilterSchema`): generi e tag in AND,
 * copie, stato e tipo in OR, i range nulli che non filtrano.
 */

// I limiti degli slider. Una maniglia a un estremo vale «non filtrare», come
// prima la casella vuota: 100 ore in fondo alla durata è «nessun massimo».
const DURATION_MAX_HOURS = 100;
const RATING_MIN = 0.5;
const RATING_MAX = 5;
const RELEASED_MIN = 1970;
const RELEASED_MAX = new Date().getFullYear();
// Nell'ordine della precedenza delle card, non in quello dell'enum.
const criticSourceOrder: ScoreSource[] = ['metacritic', 'igdb', 'opencritic'];

/**
 * Gli stati rapidi precedono la barra di ricerca, filtri, ordine e vista.
 * Sotto `$md` l’ordine resta nel drawer per lasciare spazio alla ricerca.
 *
 * I chip ci sono perché il pannello, chiuso, non dice niente: prima l'unico
 * segno di un filtro acceso era il numero su «azzera».
 */
export function BacklogToolbar({
  onOpenFilters,
  onSave,
  view,
}: {
  onOpenFilters: () => void;
  /** Apre il dialogo «Salva come playlist», che sta nella pagina. */
  onSave: () => void;
  /** La scelta della vista, messa dalla pagina in fondo alla prima riga. */
  view?: ReactNode;
}) {
  const t = useTranslations('filters');
  const statusLabels = useStatusLabels();
  const { filter, setFilter, activeCount } = useBacklogFilter();

  return (
    <YStack gap={12}>
      {/* Gli stati si combinano in OR; l’ultima deselezione ripristina il
          default. Le icone sono le stesse dei pulsanti sulle card. */}
      <XStack flexWrap="wrap" gap={4}>
        {backlogStatusValues.map((status) => {
          const active = filter.status.includes(status);
          const Icon = statusIcons[status];
          const color = active ? 'selectionColor' : 'color12';
          return (
            <Button
              key={status}
              type="button"
              size="sm"
              variant={active ? 'selection' : 'ghost'}
              aria-pressed={active}
              aria-label={statusLabels[status]}
              onClick={() =>
                setFilter({
                  status: toggle<BacklogStatus>(filter.status, status),
                })
              }
            >
              <Icon size={14} color={color} />
              <XStack display="none sm:flex" aria-hidden>
                <Text fontSize={13} fontWeight="500" color={color}>
                  {statusLabels[status]}
                </Text>
              </XStack>
            </Button>
          );
        })}
      </XStack>
      {/* Da `$sm` una riga sola: la ricerca prende lo spazio che resta, fino
          a 320. Sotto, su un telefono, la ricerca ha una riga sua e i bottoni
          vanno sotto: sulla stessa riga le restava la larghezza di «Search». */}
      <XStack items="center" flexWrap="wrap" gap={8}>
        {/* La base, non la larghezza: con `flex={1}` la base è 0 e vince su
            `width`, e la ricerca resterebbe sulla riga dei bottoni. */}
        <YStack grow={1} shrink={1} minW={0} flexBasis="100% sm:160px">
          <SearchInput
            value={filter.q}
            onChange={(q) => void setFilter({ q: q || null })}
          />
        </YStack>
        <Button variant="outline" onClick={onOpenFilters}>
          <SlidersHorizontal size={16} color="color12" />
          {t('filtersButton', { count: activeCount })}
        </Button>
        <YStack width={224} display="none md:flex">
          <SortControl labelled={false} />
        </YStack>
        {/* Salvare i filtri in una playlist ha senso con almeno un filtro
            acceso: senza, la playlist sarebbe il backlog intero. */}
        {activeCount > 0 && <SavePlaylistButton onOpen={onSave} />}
        {view && <XStack ml="auto">{view}</XStack>}
      </XStack>

      <ActiveChips />
    </YStack>
  );
}

/** Una tendina con l'etichetta sopra, come l'ordinamento. */
function ChoiceSelect({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: Record<string, string>;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <YStack gap={8}>
      <Label htmlFor={id} color="color11">
        {label}
      </Label>
      <Select items={items} value={value} onValueChange={onChange}>
        <SelectTrigger id={id} width="100%">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {Object.entries(items).map(([key, text]) => (
            <SelectItem key={key} value={key}>
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </YStack>
  );
}

/**
 * L'ordinamento, in cima al pannello: criterio e direzione. Non è un filtro,
 * quindi sta fuori dalle sezioni e non conta fra i filtri accesi.
 */
function SortControl({ labelled = true }: { labelled?: boolean }) {
  const t = useTranslations('filters');
  const { filter, setFilter } = useBacklogFilter();
  const id = useId();

  return (
    <YStack gap={8}>
      {labelled && (
        <Label htmlFor={id} color="color11">
          {t('sortLabel')}
        </Label>
      )}
      <SortSelect
        id={id}
        sort={filter.sort}
        direction={filter.direction}
        onSortChange={(sort) => setFilter({ sort })}
        onDirectionChange={(direction) => setFilter({ direction })}
      />
    </YStack>
  );
}

/**
 * Le voci del pannello: solo quelle presenti nel backlog di chi guarda. Una
 * tendina con 96 piattaforme di cui ne possiedi tre nasconde le tre che
 * contano.
 */
function useFilterOptions() {
  const options = useQuery(api.backlog.filterOptions.queryOptions());
  const tags = useQuery(api.tags.list.queryOptions());
  return { options: options.data, tags: tags.data ?? [] };
}

/** Come si scrive un intervallo: «2–20 h», «da 2 h», «fino a 20 h». */
function useRangeText() {
  const t = useTranslations('filters');
  const format = useFormatter();
  return (
    min: number | null,
    max: number | null,
    unit: (value: string) => string = (value) => value,
  ) => {
    const n = (value: number) => unit(format.number(value));
    if (min !== null && max !== null)
      return t('rangeBoth', { min: n(min), max: n(max) });
    if (min !== null) return t('rangeMin', { min: n(min) });
    if (max !== null) return t('rangeMax', { max: n(max) });
    return t('any');
  };
}

const hours = (minutes: number | null) =>
  minutes === null ? null : Math.round((minutes / 60) * 10) / 10;

type Chip = {
  key: string;
  label: string;
  /** Cosa `setFilter` deve scrivere per spegnerlo: un dato, non un gesto. */
  clear: Parameters<ReturnType<typeof useBacklogFilter>['setFilter']>[0];
};

/**
 * I filtri accesi di uno stato, uno per chip. Una funzione dello stato e non
 * dell'URL, perché li disegnano due pagine: `/backlog`, dove ogni chip si
 * spegne, e la playlist, dove sono solo un riassunto.
 */
function useFilterChips(filter: BacklogFilterState): Chip[] {
  const t = useTranslations('filters');
  const storeLabels = useStoreLabels();
  const subscriptionLabels = useSubscriptionLabels();
  const mediumLabels = useMediumLabels();
  const gameTypeLabels = useGameTypeLabels();
  const genreLabels = useGenreLabels();
  const range = useRangeText();
  const { options, tags } = useFilterOptions();

  const hltb = useTranslations('hltb');
  const critic = useTranslations('critic');
  const h = (value: string) => t('hoursValue', { value });
  const durata = (label: string) =>
    filter.durationBasis === 'main'
      ? label
      : t('withQualifier', { label, qualifier: hltb(filter.durationBasis) });
  const chips: Chip[] = [
    ...filter.platforms.map((slug) => ({
      key: `platform-${slug}`,
      label:
        options?.platforms.find((platform) => platform.slug === slug)?.name ??
        slug,
      clear: { platforms: toggle(filter.platforms, slug) },
    })),
    ...filter.stores.map((store) => ({
      key: `store-${store}`,
      label: storeLabels[store],
      clear: { stores: toggle(filter.stores, store) },
    })),
    ...filter.subscriptions.map((subscription) => ({
      key: `subscription-${subscription}`,
      label: subscriptionLabels[subscription],
      clear: { subscriptions: toggle(filter.subscriptions, subscription) },
    })),
    ...filter.excludeSubscriptions.map((subscription) => ({
      key: `exclude-subscription-${subscription}`,
      label: t('withoutSubscription', {
        label: subscriptionLabels[subscription],
      }),
      clear: {
        excludeSubscriptions: toggle(filter.excludeSubscriptions, subscription),
      },
    })),
    ...filter.media.map((medium) => ({
      key: `medium-${medium}`,
      label: mediumLabels[medium],
      clear: { media: toggle(filter.media, medium) },
    })),
    ...filter.gameTypes.map((type) => ({
      key: `type-${type}`,
      label: gameTypeLabels[type],
      clear: { gameTypes: toggle(filter.gameTypes, type) },
    })),
    ...filter.genres.map((label) => ({
      key: `genre-${label}`,
      label: genreLabels[label],
      clear: { genres: toggle(filter.genres, label) },
    })),
    ...filter.attributes.map((id) => ({
      key: `attribute-${id}`,
      label:
        options?.attributes.find((row) => row.id === id)?.name ?? String(id),
      clear: { attributes: toggle(filter.attributes, id) },
    })),
    ...filter.tags.map((id) => ({
      key: `tag-${id}`,
      label: tags.find((tag) => tag.id === id)?.name ?? id,
      clear: { tags: toggle(filter.tags, id) },
    })),
  ];
  if (filter.durationMin !== null || filter.durationMax !== null)
    chips.push({
      key: 'duration',
      label: `${durata(t('durationShort'))} ${range(hours(filter.durationMin), hours(filter.durationMax), h)}`,
      clear: { durationMin: null, durationMax: null },
    });
  if (filter.ratingMin !== null || filter.ratingMax !== null)
    chips.push({
      key: 'rating',
      label: `${t('ratingShort')} ${range(filter.ratingMin, filter.ratingMax)}`,
      clear: { ratingMin: null, ratingMax: null },
    });
  if (filter.releasedFrom !== null || filter.releasedTo !== null)
    chips.push({
      key: 'released',
      label: `${t('releasedShort')} ${range(filter.releasedFrom, filter.releasedTo, String)}`,
      clear: { releasedFrom: null, releasedTo: null },
    });
  if (filter.criticMin !== null || filter.criticMax !== null)
    chips.push({
      key: 'critic',
      label: `${
        filter.criticSource
          ? t('withQualifier', {
              label: t('criticShort'),
              qualifier: critic(filter.criticSource),
            })
          : t('criticShort')
      } ${range(filter.criticMin, filter.criticMax)}`,
      clear: { criticMin: null, criticMax: null },
    });
  if (filter.noDuration)
    chips.push({
      key: 'no-duration',
      label: durata(t('noDuration')),
      clear: { noDuration: null },
    });
  if (filter.neverPlayed)
    chips.push({
      key: 'never-played',
      label: t('neverPlayed'),
      clear: { neverPlayed: null },
    });
  return chips;
}

/** I filtri accesi, uno per chip, ciascuno con la sua x. */
function ActiveChips() {
  const t = useTranslations('filters');
  const { filter, setFilter, reset, activeCount } = useBacklogFilter();
  const chips = useFilterChips(filter);

  // Il numero su «azzera» conta anche ricerca e stato, che hanno il loro
  // posto a vista e non un chip: il bottone resta anche senza chip.
  if (activeCount === 0) return null;

  return (
    <XStack flexWrap="wrap" items="center" gap={6}>
      {chips.map((chip) => (
        <Button
          key={chip.key}
          size="sm"
          variant="secondary"
          onClick={() => setFilter(chip.clear)}
          aria-label={t('removeChip', { label: chip.label })}
        >
          {chip.label}
          <X size={14} color="color11" />
        </Button>
      ))}
      <Button size="sm" variant="ghost" onClick={() => void reset()}>
        {t('reset', { count: activeCount })}
      </Button>
    </XStack>
  );
}

/**
 * I filtri salvati di una playlist, in sola lettura: gli stessi chip di
 * `/backlog`, senza la x. Per cambiarli si apre il backlog.
 *
 * I tag stanno nella playlist per id: quelli che il vocabolario non ha più non
 * hanno un nome da mostrare, e li dice già l'avviso sopra. Si tolgono qui, ma
 * solo a vocabolario arrivato: prima, ogni tag sembrerebbe cancellato.
 */
export function PlaylistChips({ query }: { query: PlaylistQuery }) {
  const { tags } = useFilterOptions();
  const known = new Set(tags.map((tag) => tag.id));
  const filter = fromPlaylistQuery(query);
  const chips = useFilterChips({
    ...filter,
    tags: tags.length > 0 ? filter.tags.filter((id) => known.has(id)) : [],
  });
  // In `/backlog` lo stato ha i suoi bottoni sempre a vista e non un chip; qui
  // non ci sono, e una playlist che mostra solo i giochi «in corso» deve dirlo.
  // Le playlist senza stato, o con quello di default, non hanno niente da dire.
  const statusLabels = useStatusLabels();
  const sameAsDefault =
    query.status === undefined ||
    (query.status.length === defaultStatus.length &&
      defaultStatus.every((status) => query.status?.includes(status)));

  return (
    <XStack flexWrap="wrap" items="center" gap={6}>
      {/* In `/backlog` la ricerca ha il suo campo; qui il campo è un'altra
          cosa (la ricerca di chi guarda), e quella salvata nella playlist
          deve restare visibile. */}
      {query.q && <Badge variant="secondary">{`“${query.q}”`}</Badge>}
      {!sameAsDefault && (
        <Badge variant="secondary">
          {query.status?.map((status) => statusLabels[status]).join(', ')}
        </Badge>
      )}
      {chips.map((chip) => (
        <Badge key={chip.key} variant="secondary">
          {chip.label}
        </Badge>
      ))}
    </XStack>
  );
}

/**
 * Il pannello: l'ordinamento in cima, poi una sezione per criterio, con
 * quanti valori sono accesi accanto al titolo anche a sezione chiusa, e in
 * fondo «azzera». Sta nel `Drawer`, a ogni larghezza.
 *
 * Gli id delle spunte portano un prefisso suo (`useId`): è montato solo a
 * drawer aperto, ma due pannelli in pagina non devono scontrarsi.
 */
export function FilterPanel({
  onSave,
  onShow,
  resultCount,
  isLoading,
}: {
  onSave: () => void;
  onShow: () => void;
  resultCount: number;
  isLoading: boolean;
}) {
  const t = useTranslations('filters');
  const storeLabels = useStoreLabels();
  const subscriptionLabels = useSubscriptionLabels();
  const mediumLabels = useMediumLabels();
  const gameTypeLabels = useGameTypeLabels();
  const genreLabels = useGenreLabels();
  const attributeKindLabels = useTranslations('attributeKind');
  const range = useRangeText();
  const { filter, setFilter, reset, activeCount } = useBacklogFilter();
  const { options, tags } = useFilterOptions();
  const prefix = useId();

  const statusLabels = useStatusLabels();
  const statusFiltered =
    filter.status.length !== defaultStatus.length ||
    defaultStatus.some((status) => !filter.status.includes(status));

  const attributi = options?.attributes ?? [];
  const allSeries = attributi.filter((row) => row.kind === 'series');
  const seriesIds = new Set(allSeries.map((row) => row.id));
  const selectedSeries = filter.attributes.filter((id) => seriesIds.has(id));
  // Una serie con un gioco solo non raggruppa niente; se è già scelta, da un
  // URL o da una playlist, resta in elenco.
  const series = allSeries.filter(
    (row) => row.games > 1 || selectedSeries.includes(row.id),
  );
  const hltb = useTranslations('hltb');
  const critic = useTranslations('critic');
  const h = (value: string) => t('hoursValue', { value });
  const durationBases = Object.fromEntries(
    durationBasisValues.map((basis) => [basis, hltb(basis)]),
  );
  const criticSources = {
    shown: t('criticSourceShown'),
    ...Object.fromEntries(
      criticSourceOrder
        .filter((source) => source !== 'opencritic' || options?.showOpenCritic)
        .map((source) => [source, critic(source)]),
    ),
  };
  const subscriptionItems = (options?.subscriptions ?? []).map(
    (subscription) => ({
      value: subscription,
      label: subscriptionLabels[subscription],
    }),
  );

  const sections: {
    value: string;
    label: string;
    active: number;
    body: ReactNode;
  }[] = [
    {
      // Gli stessi sei dei bottoni in barra, sulla stessa selezione: spuntare
      // qui o là è lo stesso gesto. Il numero compare solo se la selezione non
      // è il default, che nasconde `excluded`.
      value: 'status',
      label: t('statusSection'),
      active: statusFiltered ? filter.status.length : 0,
      body: (
        <CheckList
          prefix={`${prefix}-status`}
          items={backlogStatusValues.map((status) => ({
            value: status,
            label: statusLabels[status],
          }))}
          selected={filter.status}
          onToggle={(value) =>
            setFilter({
              status: toggle<BacklogStatus>(
                filter.status,
                value as BacklogStatus,
              ),
            })
          }
        />
      ),
    },
    {
      value: 'platforms',
      label: t('platformsLabel'),
      active: filter.platforms.length,
      body: (
        <CheckList
          prefix={`${prefix}-platforms`}
          hint={t('oneOfThem')}
          items={(options?.platforms ?? []).map((platform) => ({
            value: platform.slug,
            label: platform.name,
          }))}
          selected={filter.platforms}
          onToggle={(value) =>
            setFilter({ platforms: toggle(filter.platforms, value) })
          }
          empty={t('noPlatforms')}
        />
      ),
    },
    {
      value: 'stores',
      label: t('storesLabel'),
      active: filter.stores.length,
      body: (
        <CheckList
          prefix={`${prefix}-stores`}
          hint={t('oneOfThem')}
          items={(options?.stores ?? []).map((store) => ({
            value: store,
            label: storeLabels[store],
          }))}
          selected={filter.stores}
          onToggle={(value) =>
            setFilter({ stores: toggle<Store>(filter.stores, value as Store) })
          }
          empty={t('noStores')}
        />
      ),
    },
    {
      // Che cosa hai in mano: digitale o fisico. Solo i supporti che l'utente
      // ha davvero, come gli store.
      value: 'media',
      label: t('mediaLabel'),
      active: filter.media.length,
      body: (
        <CheckList
          prefix={`${prefix}-media`}
          hint={t('oneOfThem')}
          items={(options?.media ?? []).map((medium) => ({
            value: medium,
            label: mediumLabels[medium],
          }))}
          selected={filter.media}
          onToggle={(value) =>
            setFilter({ media: toggle<Medium>(filter.media, value as Medium) })
          }
          empty={t('noMedia')}
        />
      ),
    },
    {
      // A che titolo si ha la copia: la famiglia Steam, il PS Plus. Un gruppo
      // suo e non righe dentro «Store»: è un'altra colonna (`subscriptions`
      // contro `stores`), e il chip dice «Famiglia Steam» senza passare per un
      // posto che si chiama Store. Solo i valori che l'utente ha davvero.
      value: 'subscriptions',
      label: t('subscriptionsLabel'),
      active: filter.subscriptions.length + filter.excludeSubscriptions.length,
      body: (
        <YStack gap={10}>
          {/* Due liste degli stessi valori. Spuntare un valore in una lo toglie
              dall'altra: «ha una copia dal Plus» e «tienilo anche senza» non
              si possono chiedere insieme, e non si lasciano chiedere. */}
          <Text fontSize={13} fontWeight="600">
            {t('includeSubscriptions')}
          </Text>
          <CheckList
            prefix={`${prefix}-subscriptions`}
            hint={t('oneOfThem')}
            items={subscriptionItems}
            selected={filter.subscriptions}
            onToggle={(value) =>
              setFilter({
                subscriptions: toggle<Subscription>(
                  filter.subscriptions,
                  value as Subscription,
                ),
                excludeSubscriptions: without(
                  filter.excludeSubscriptions,
                  value as Subscription,
                ),
              })
            }
            empty={t('noSubscriptions')}
          />
          {subscriptionItems.length > 0 && (
            <>
              <Text fontSize={13} fontWeight="600">
                {t('excludeSubscriptions')}
              </Text>
              <CheckList
                prefix={`${prefix}-exclude-subscriptions`}
                items={subscriptionItems}
                selected={filter.excludeSubscriptions}
                onToggle={(value) =>
                  setFilter({
                    excludeSubscriptions: toggle<Subscription>(
                      filter.excludeSubscriptions,
                      value as Subscription,
                    ),
                    subscriptions: without(
                      filter.subscriptions,
                      value as Subscription,
                    ),
                  })
                }
              />
            </>
          )}
        </YStack>
      ),
    },
    {
      // In OR, al contrario di tutto il resto del pannello: un gioco ha
      // esattamente un tipo, quindi «DLC e Espansione» non esiste.
      value: 'gameTypes',
      label: t('gameTypesLabel'),
      active: filter.gameTypes.length,
      body: (
        <CheckList
          prefix={`${prefix}-types`}
          hint={t('oneOfThem')}
          items={(options?.gameTypes ?? []).map((type) => ({
            value: type,
            label: gameTypeLabels[type],
          }))}
          selected={filter.gameTypes}
          onToggle={(value) =>
            setFilter({
              gameTypes: toggle<GameType>(filter.gameTypes, value as GameType),
            })
          }
          empty={t('noGameTypes')}
        />
      ),
    },
    ...((options?.genreLabels.length ?? 0) > 0
      ? [
          {
            value: 'genres',
            label: t('genresLabel'),
            active: filter.genres.length,
            body: (
              <CheckList
                prefix={`${prefix}-genres`}
                hint={t('allOfThem')}
                items={(options?.genreLabels ?? []).map((label) => ({
                  value: label,
                  label: genreLabels[label],
                }))}
                selected={filter.genres}
                onToggle={(value) =>
                  setFilter({
                    genres: toggle<GenreLabel>(
                      filter.genres,
                      value as GenreLabel,
                    ),
                  })
                }
              />
            ),
          },
        ]
      : []),
    ...(series.length > 0
      ? [
          {
            value: 'attribute-series',
            label: attributeKindLabels('series'),
            active: selectedSeries.length,
            body: (
              <SeriesCombobox
                aria-label={attributeKindLabels('series')}
                series={series}
                value={selectedSeries[0] ?? null}
                onValueChange={(id) => {
                  const next = filter.attributes.filter(
                    (other) => !seriesIds.has(other),
                  );
                  if (id !== null) next.push(id);
                  setFilter({ attributes: next.length > 0 ? next : null });
                }}
              />
            ),
          },
        ]
      : []),
    ...attributeKindValues.flatMap((kind) => {
      if (kind === 'series') return [];
      const voci = attributi.filter((row) => row.kind === kind);
      if (voci.length === 0) return [];
      const ids = new Set(voci.map((row) => row.id));
      return [
        {
          value: `attribute-${kind}`,
          label: attributeKindLabels(kind),
          active: filter.attributes.filter((id) => ids.has(id)).length,
          body: (
            <CheckList
              prefix={`${prefix}-${kind}`}
              hint={t('allOfThem')}
              items={voci.map((row) => ({
                value: String(row.id),
                label: row.name,
              }))}
              selected={filter.attributes.map(String)}
              onToggle={(value) =>
                setFilter({
                  attributes: toggle(filter.attributes, Number(value)),
                })
              }
            />
          ),
        },
      ];
    }),
    ...(['category', 'tag'] as UserTagKind[]).flatMap((kind) => {
      const voci = tags.filter((tag) => tag.kind === kind);
      if (voci.length === 0) return [];
      const ids = new Set(voci.map((tag) => tag.id));
      return [
        {
          value: kind,
          label: t(kind === 'tag' ? 'tagsLabel' : 'categoriesLabel'),
          active: filter.tags.filter((id) => ids.has(id)).length,
          body: (
            <CheckList
              prefix={`${prefix}-${kind}`}
              hint={t('allOfThem')}
              items={voci.map((tag) => ({ value: tag.id, label: tag.name }))}
              selected={filter.tags}
              onToggle={(value) =>
                setFilter({ tags: toggle(filter.tags, value) })
              }
            />
          ),
        },
      ];
    }),
    {
      value: 'duration',
      label: t('durationShort'),
      active:
        filter.durationMin !== null ||
        filter.durationMax !== null ||
        filter.noDuration
          ? 1
          : 0,
      body: (
        <YStack gap={12}>
          <ChoiceSelect
            label={t('durationBasisLabel')}
            items={durationBases}
            value={filter.durationBasis}
            onChange={(basis) =>
              setFilter({ durationBasis: basis as DurationBasis })
            }
          />
          <RangeFilter
            min={0}
            max={DURATION_MAX_HOURS}
            step={0.5}
            low={hours(filter.durationMin)}
            high={hours(filter.durationMax)}
            text={(low, high) => range(low, high, h)}
            thumbLabels={[t('durationMinThumb'), t('durationMaxThumb')]}
            // Il filtro esclude chi una durata non ce l'ha, e chi una fine non
            // ce l'ha. Detto qui una volta, invece di lasciar credere che quei
            // giochi siano spariti.
            hint={t('durationHint')}
            disabled={filter.noDuration}
            onCommit={(low, high) =>
              setFilter({
                durationMin: low === null ? null : Math.round(low * 60),
                durationMax: high === null ? null : Math.round(high * 60),
              })
            }
          />
          <XStack gap={8} items="center">
            <Checkbox
              id={`${prefix}-no-duration`}
              checked={filter.noDuration}
              // Esclusivo con l'intervallo: accenderla lo azzera, o il chip e lo
              // slider direbbero due cose.
              onCheckedChange={(checked) =>
                setFilter({
                  noDuration: checked === true || null,
                  ...(checked === true && {
                    durationMin: null,
                    durationMax: null,
                  }),
                })
              }
            />
            <Label htmlFor={`${prefix}-no-duration`}>{t('noDuration')}</Label>
          </XStack>
        </YStack>
      ),
    },
    {
      value: 'rating',
      label: t('ratingShort'),
      active: filter.ratingMin !== null || filter.ratingMax !== null ? 1 : 0,
      body: (
        <RangeFilter
          min={RATING_MIN}
          max={RATING_MAX}
          step={0.5}
          low={filter.ratingMin}
          high={filter.ratingMax}
          text={(low, high) => range(low, high)}
          thumbLabels={[t('ratingMinThumb'), t('ratingMaxThumb')]}
          hint={t('ratingHint')}
          onCommit={(ratingMin, ratingMax) =>
            setFilter({ ratingMin, ratingMax })
          }
        />
      ),
    },
    {
      value: 'critic',
      label: t('criticShort'),
      active: filter.criticMin !== null || filter.criticMax !== null ? 1 : 0,
      body: (
        <YStack gap={12}>
          <ChoiceSelect
            label={t('criticSourceLabel')}
            items={criticSources}
            // Una playlist con OpenCritic, aperta con OpenCritic spento: il
            // server la tratta come nessuna fonte, e così la dice la tendina.
            value={
              filter.criticSource && filter.criticSource in criticSources
                ? filter.criticSource
                : 'shown'
            }
            onChange={(source) =>
              setFilter({
                criticSource:
                  source === 'shown' ? null : (source as ScoreSource),
              })
            }
          />
          <RangeFilter
            min={0}
            max={100}
            step={1}
            low={filter.criticMin}
            high={filter.criticMax}
            text={(low, high) => range(low, high)}
            thumbLabels={[t('criticMin'), t('criticMaxThumb')]}
            hint={t('criticHint')}
            onCommit={(criticMin, criticMax) =>
              setFilter({ criticMin, criticMax })
            }
          />
        </YStack>
      ),
    },
    {
      value: 'released',
      label: t('releasedShort'),
      active:
        filter.releasedFrom !== null || filter.releasedTo !== null ? 1 : 0,
      body: (
        <RangeFilter
          min={RELEASED_MIN}
          max={RELEASED_MAX}
          step={1}
          low={filter.releasedFrom}
          high={filter.releasedTo}
          text={(low, high) => range(low, high, String)}
          thumbLabels={[t('releasedMinThumb'), t('releasedMaxThumb')]}
          onCommit={(releasedFrom, releasedTo) =>
            setFilter({ releasedFrom, releasedTo })
          }
        />
      ),
    },
  ];

  // Aperte all'inizio le sezioni che hanno qualcosa di acceso: chi apre il
  // pannello cerca per prima cosa quello che ha già scelto. Senza niente
  // acceso, le piattaforme — il filtro di «stasera ho la Switch accesa».
  const [open, setOpen] = useState(() => {
    const accese = sections.filter((s) => s.active > 0).map((s) => s.value);
    return accese.length > 0 ? accese : ['platforms'];
  });

  return (
    <YStack gap={16}>
      {/* Sul telefono il pannello copre la barra, e con lei la ricerca: qui
          la stessa, sullo stesso `q`. Da `sm` la barra resta visibile
          accanto al pannello, e due caselle sarebbero una di troppo. */}
      <YStack display="sm:none">
        <SearchInput
          value={filter.q}
          onChange={(q) => void setFilter({ q: q || null })}
        />
      </YStack>
      <YStack display="md:none">
        <SortControl />
      </YStack>
      {/* Un sì o un no, non un elenco: fuori dalle sezioni. */}
      <XStack gap={8} items="center">
        <Checkbox
          id={`${prefix}-never-played`}
          checked={filter.neverPlayed}
          onCheckedChange={(checked) =>
            setFilter({ neverPlayed: checked === true || null })
          }
        />
        <Label htmlFor={`${prefix}-never-played`}>{t('neverPlayed')}</Label>
      </XStack>
      <Accordion value={open} onValueChange={setOpen}>
        {sections.map((section) => (
          <AccordionItem key={section.value} value={section.value}>
            <AccordionTrigger
              hint={
                section.active > 0 ? (
                  <Badge variant="secondary">{String(section.active)}</Badge>
                ) : undefined
              }
            >
              {section.label}
            </AccordionTrigger>
            <AccordionContent>{section.body}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
      {activeCount > 0 && (
        // Salvare è ciò che si vuole fare dopo aver messo a punto i filtri, e
        // a pannello aperto: il bottone sta qui oltre che in barra.
        <XStack flexWrap="wrap" gap={8}>
          <Button variant="outline" onClick={() => void reset()}>
            {t('reset', { count: activeCount })}
          </Button>
          <SavePlaylistButton onOpen={onSave} labelled />
        </XStack>
      )}
      <Button onPress={onShow} disabled={isLoading}>
        {isLoading
          ? t('updatingResults')
          : t('showResults', { count: resultCount })}
      </Button>
    </YStack>
  );
}

/**
 * Una lista di spunte per un criterio multiplo.
 *
 * Stessa forma della scelta dei tag dello step 5, e per la stessa ragione:
 * dopo qualche settimana si sceglie molto più spesso di quanto si scriva.
 */
function CheckList({
  prefix,
  hint,
  items,
  selected,
  onToggle,
  empty,
}: {
  prefix: string;
  hint?: string;
  items: { value: string; label: string }[];
  selected: string[];
  onToggle: (value: string) => void;
  empty?: string;
}) {
  if (items.length === 0)
    return empty ? (
      <Text fontSize={13} color="color11">
        {empty}
      </Text>
    ) : null;

  return (
    <YStack gap={6}>
      {/* Nel pannello, più spunte dello stesso criterio significano "tutte":
          due tag selezionati restringono ai giochi che hanno entrambi. */}
      {hint &&
        selected.filter((value) => items.some((i) => i.value === value))
          .length > 1 && (
          <Text fontSize={13} color="color11">
            {hint}
          </Text>
        )}
      <ScrollView maxH={224}>
        <YStack gap={6} py={2} px={2}>
          {items.map((item, index) => {
            const id = `${prefix}-${index}`;
            return (
              <XStack key={item.value} gap={8} items="center">
                <Checkbox
                  id={id}
                  checked={selected.includes(item.value)}
                  onCheckedChange={() => onToggle(item.value)}
                />
                <Label htmlFor={id} fontSize={14} lineHeight="20px">
                  {item.label}
                </Label>
              </XStack>
            );
          })}
        </YStack>
      </ScrollView>
    </YStack>
  );
}

/**
 * Un intervallo su uno slider: una maniglia se c'è solo `low`, due se c'è
 * anche `high`.
 *
 * Ha uno stato locale per la stessa ragione del campo di ricerca: lo slider
 * risponde a ogni pixel, l'URL si scrive quando la mano si ferma. Una maniglia
 * all'estremo vale `null`, cioè «non filtrare».
 */
function RangeFilter({
  min,
  max,
  step,
  low,
  high,
  text,
  thumbLabels,
  hint,
  disabled = false,
  onCommit,
}: {
  min: number;
  max: number;
  step: number;
  low: number | null;
  high?: number | null;
  text: (low: number | null, high: number | null) => string;
  thumbLabels: string[];
  hint?: string;
  disabled?: boolean;
  onCommit: (low: number | null, high: number | null) => void;
}) {
  const double = high !== undefined;
  const fromFilter = double ? [low ?? min, high ?? max] : [low ?? min];
  const [value, setValue] = useState(fromFilter);
  const key = fromFilter.join(',');

  // Riallinea quando il filtro cambia da fuori: il chip, «azzera», un URL.
  useEffect(() => setValue(key.split(',').map(Number)), [key]);

  // In un ref: la funzione è nuova a ogni render della pagina, e fra le
  // dipendenze farebbe ripartire l'attesa a ogni risposta del server.
  const commit = useRef(onCommit);
  commit.current = onCommit;

  useEffect(() => {
    if (value.join(',') === key) return;
    const timer = setTimeout(() => {
      const [a = min, b = max] = value;
      commit.current(a <= min ? null : a, double && b < max ? b : null);
    }, 300);
    return () => clearTimeout(timer);
  }, [value, key, min, max, double]);

  const [a = min, b = max] = value;
  const lowValue = a <= min ? null : a;
  const highValue = double && b < max ? b : null;

  // I campi accanto allo slider scrivono sullo stesso `value`: lo slider si
  // sposta, e l'attesa di sopra porta il numero al filtro. Il minimo non supera
  // il massimo, e viceversa. Un testo che non è un numero lascia tutto com'è.
  const t = useTranslations('filters');
  const setLow = (text: string) => {
    const parsed = parseRangeInput(text, { min, max, step });
    if (parsed === undefined) return;
    const next = parsed ?? min;
    setValue(double ? [Math.min(next, b), b] : [next]);
  };
  const setHigh = (text: string) => {
    const parsed = parseRangeInput(text, { min, max, step });
    if (parsed === undefined) return;
    setValue([a, Math.max(parsed ?? max, a)]);
  };

  // Lo slider solo nel browser: Tamagui calcola la posizione delle maniglie
  // misurando il binario, che sul server non c'è, e l'idratazione trovava
  // maniglie senza posizione. Al suo posto, lo stesso spazio vuoto.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <YStack gap={8}>
      <Text fontSize={14} color="color12">
        {text(lowValue, highValue)}
      </Text>
      {mounted ? (
        <Slider
          min={min}
          max={max}
          step={step}
          value={value}
          onValueChange={setValue}
          thumbLabels={thumbLabels}
          disabled={disabled}
          mx={8}
        />
      ) : (
        <YStack height={20} />
      )}
      {/* Gli stessi estremi, scritti a mano: lo slider è comodo per un'idea,
          il campo per un numero preciso. */}
      <XStack flexWrap="wrap" gap={12}>
        <NumberField
          label={double ? t('rangeFrom') : t('rangeMinimum')}
          ariaLabel={thumbLabels[0] ?? t('rangeFrom')}
          value={lowValue}
          placeholder={String(min)}
          disabled={disabled}
          onCommit={setLow}
        />
        {double && (
          <NumberField
            label={t('rangeTo')}
            ariaLabel={thumbLabels[1] ?? t('rangeTo')}
            value={highValue}
            placeholder={String(max)}
            disabled={disabled}
            onCommit={setHigh}
          />
        )}
      </XStack>
      {hint && (lowValue !== null || highValue !== null) && (
        <Text fontSize={13} color="color11">
          {hint}
        </Text>
      )}
    </YStack>
  );
}
