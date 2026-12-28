import type {
  BacklogEntry,
  BacklogStatus,
  GameDetail,
  GameScore,
  RelatedGame,
  SeriesGame,
} from '@repo/contracts';
import { storePageUrl } from '@repo/contracts';
import {
  Badge,
  BrandIcon,
  brandTitle,
  Button,
  CopyTile,
  CornerLabel,
  CriticScoreRow,
  DetailPanel,
  DetailPanelTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DurationTiles,
  Gallery,
  LinkRow,
  RatingStars,
  Text,
  Theme,
  XStack,
  YStack,
  type Brand,
  type GalleryItem,
} from '@repo/ui';
import {
  ArrowDown,
  Award,
  Check,
  Gamepad2,
  Globe,
  Info,
  Joystick,
  Layers,
  Library,
  Link2,
  Monitor,
  Tag,
  Users,
  type IconProps,
} from '@repo/ui/icons';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type ComponentType, type ReactNode } from 'react';
import { useFormatter, useTranslations } from 'use-intl';

import { BadgeLink } from '@/components/badge-link';
import { StatusButton } from '@/components/backlog-views';
import { CriticScores } from '@/components/critic-scores';
import { Muted, Strong } from '@/components/detail-text';
import { EntryTags } from '@/components/entry-tags';
import { GameCover } from '@/components/game-cover';
import { useOpenIgdbHit } from '@/components/game-search';
import { GameTypeBadge } from '@/components/game-type-badge';
import { PlayedTime } from '@/components/played-time';
import { HltbTimes } from '@/components/hltb-times';
import { useRatingLabels } from '@/lib/rating-labels';
import { ScrollRow } from '@/components/scroll-row';
import { statusIcons } from '@/components/status-icon';
import { useBacklogHref } from '@/lib/backlog-filter';
import { SectionTitle } from '@/components/section-title';
import { useDuration } from '@/lib/duration';
import { platformIcon, type PlatformIcon } from '@/lib/platform-family';
import { igdbImageUrl } from '@/lib/igdb-image';
import { discountPercent } from '@/lib/card-price';
import { STORE_BRAND } from '@/lib/store-brand';
import { useGenreLabels, useStatusLabels, useStoreLabels } from '@/lib/labels';
import { api } from '@/lib/orpc';
import { useSession } from '@/src/use-session';

export const GAME_PAGE_WIDTH = 1200;

export function GameHero({ game }: { game: GameDetail }) {
  const t = useTranslations('game');
  const year = game.firstReleaseDate?.getFullYear() ?? null;
  // Da loggati generi, temi e tipo portano a `/backlog` filtrato; da anonimi
  // restano semplici, perché `/backlog` è privato. E solo se sono fra le voci
  // del pannello dei filtri, cioè se il tuo backlog ne ha almeno uno: altrimenti
  // il link aprirebbe una lista vuota, con un chip che il nome non lo sa.
  const { data: session } = useSession();
  const backlogHref = useBacklogHref();
  const { data: options } = useQuery({
    ...api.backlog.filterOptions.queryOptions(),
    enabled: !!session,
  });
  const attributeIds = new Set(
    options?.attributes
      .filter((row) => row.kind !== 'series' || row.games > 1)
      .map((row) => row.id),
  );
  const genreLabels = useGenreLabels();
  const genreOptions = new Set(options?.genreLabels);
  // Un genere o tema IGDB che si chiama come un'etichetta già mostrata
  // (Puzzle, Open world, Sandbox) sarebbe un doppione.
  const shownLabels = new Set(
    game.genreLabels.map((label) => genreLabels[label].toLowerCase()),
  );
  const attributes = game.attributes.filter(
    (attribute) =>
      attribute.kind !== 'series' &&
      !shownLabels.has(attribute.name.toLowerCase()),
  );
  const series = game.attributes.filter(
    (attribute) => attribute.kind === 'series',
  );
  const typeHref =
    game.gameType && options?.gameTypes.includes(game.gameType)
      ? backlogHref({ gameTypes: [game.gameType] })
      : undefined;

  const artwork = game.artworkImageIds?.[0] ?? game.screenshotImageIds?.[0];
  const background = artwork
    ? { src: igdbImageUrl(artwork, '1080p', false), blur: false }
    : game.coverImageId
      ? { src: igdbImageUrl(game.coverImageId, 'cover_big'), blur: true }
      : null;

  const meta = [
    year,
    game.developers?.length ? game.developers.join(', ') : null,
    game.publishers?.length &&
    game.publishers.join(', ') !== game.developers?.join(', ')
      ? game.publishers.join(', ')
      : null,
  ].filter(Boolean);

  return (
    <Theme name="dark">
      <YStack
        position="relative"
        overflow="hidden"
        bg="color2"
        minH="320px max-md:240px"
        justify="flex-end"
      >
        {background && (
          <img
            src={background.src}
            alt=""
            aria-hidden
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              ...(background.blur && {
                filter: 'blur(24px)',
                transform: 'scale(1.2)',
              }),
            }}
          />
        )}
        <YStack
          position="absolute"
          t={0}
          r={0}
          b={0}
          l={0}
          style={{
            backgroundImage:
              'linear-gradient(to top, rgba(10,12,14,0.95) 0%, rgba(10,12,14,0.6) 45%, rgba(10,12,14,0.1) 100%)',
          }}
        />

        <XStack
          position="relative"
          width="100%"
          maxW={GAME_PAGE_WIDTH}
          mx="auto"
          p={24}
          gap={20}
          items="flex-end"
        >
          <YStack display="max-sm:none">
            <GameCover
              imageId={game.coverImageId}
              name={game.name}
              size="cover_big"
              width={132}
            />
          </YStack>
          <YStack flex={1} minW={0} gap={8}>
            <XStack flexWrap="wrap" items="center" gap={8}>
              <Text
                render="h1"
                fontFamily="heading"
                fontSize="30px max-sm:24px"
                lineHeight="36px max-sm:30px"
                fontWeight="700"
                color="color12"
                m={0}
              >
                {game.name}
              </Text>
              <GameTypeBadge type={game.gameType} href={typeHref} />
              {game.owners > 0 && (
                <Badge variant="outline">
                  <Users size={12} color="color12" aria-hidden />
                  {t('owners', { count: game.owners })}
                </Badge>
              )}
            </XStack>
            {meta.length > 0 && <Muted>{meta.join(' · ')}</Muted>}
            {game.genreLabels.length > 0 && (
              <XStack flexWrap="wrap" gap={6}>
                {game.genreLabels.map((label) =>
                  genreOptions.has(label) ? (
                    <BadgeLink
                      key={label}
                      href={backlogHref({ genres: [label] })}
                    >
                      {genreLabels[label]}
                    </BadgeLink>
                  ) : (
                    <Badge key={label}>{genreLabels[label]}</Badge>
                  ),
                )}
              </XStack>
            )}
            {series.length > 0 && (
              <XStack flexWrap="wrap" gap={6}>
                {series.map((row) =>
                  attributeIds.has(row.id) ? (
                    <BadgeLink
                      key={row.id}
                      variant="outline"
                      href={backlogHref({ attributes: [row.id] })}
                    >
                      <Layers size={12} color="color12" aria-hidden />
                      {row.name}
                    </BadgeLink>
                  ) : (
                    <Badge key={row.id} variant="outline">
                      <Layers size={12} color="color12" aria-hidden />
                      {row.name}
                    </Badge>
                  ),
                )}
              </XStack>
            )}
            {attributes.length > 0 && (
              <XStack flexWrap="wrap" gap={6}>
                {attributes.map((attribute) =>
                  attributeIds.has(attribute.id) ? (
                    <BadgeLink
                      key={attribute.id}
                      variant="secondary"
                      href={backlogHref({ attributes: [attribute.id] })}
                    >
                      {attribute.name}
                    </BadgeLink>
                  ) : (
                    <Badge key={attribute.id} variant="secondary">
                      {attribute.name}
                    </Badge>
                  ),
                )}
              </XStack>
            )}
          </YStack>
        </XStack>
      </YStack>
    </Theme>
  );
}

export function ReleasePlatforms({
  platforms,
  entry,
}: {
  platforms: GameDetail['releasePlatforms'];
  entry: BacklogEntry | null;
}) {
  const t = useTranslations('game');
  if (!platforms?.length) return null;
  const owned = new Set(entry?.ownerships.map((o) => o.platformSlug));

  return (
    <YStack gap={8} render="section">
      <SectionTitle icon={Joystick}>{t('releasePlatforms')}</SectionTitle>
      <XStack render="ul" flexWrap="wrap" gap={6} m={0} p={0}>
        {platforms.map((platform) => {
          const mine = platform.slug !== null && owned.has(platform.slug);
          return (
            <XStack key={platform.name} render="li">
              <Badge variant={mine ? 'default' : 'outline'}>
                <PlatformGlyph
                  icon={platformIcon(platform)}
                  color={mine ? 'actionColor' : 'color11'}
                />
                {platform.name}
                {mine ? <Check size={12} color="actionColor" /> : null}
                {mine ? (
                  <span className="sr-only">{t('ownedPlatform')}</span>
                ) : null}
              </Badge>
            </XStack>
          );
        })}
      </XStack>
    </YStack>
  );
}

function PlatformGlyph({
  icon,
  color,
}: {
  icon: PlatformIcon;
  color: 'actionColor' | 'color11';
}) {
  if (icon.kind === 'brand') return <BrandIcon brand={icon.brand} size={14} />;
  const Glyph = icon.kind === 'computer' ? Monitor : Gamepad2;
  return <Glyph size={12} color={color} aria-hidden />;
}

export function GameGallery({ game }: { game: GameDetail }) {
  const t = useTranslations('game');

  const items: GalleryItem[] = [
    ...(game.videos ?? []).map((video): GalleryItem => ({
      kind: 'video',
      videoId: video.videoId,
      title: video.name ?? 'Trailer',
    })),
    ...(game.screenshotImageIds ?? []).map((imageId, index): GalleryItem => ({
      kind: 'image',
      src: igdbImageUrl(imageId, 'screenshot_big'),
      thumb: igdbImageUrl(imageId, 'screenshot_med', false),
      full: igdbImageUrl(imageId, '1080p', false),
      alt: t('screenshotAlt', { index: index + 1, name: game.name }),
    })),
  ];

  if (items.length === 0) return null;

  return (
    <Gallery
      items={items}
      labels={{
        previous: t('galleryPrevious'),
        next: t('galleryNext'),
        play: t('galleryPlay'),
        enlarge: t('galleryEnlarge'),
        close: t('galleryClose'),
        item: (index, total) => t('galleryItem', { index, total }),
      }}
    />
  );
}

/**
 * Il voto Metacritic da mostrare: quello della piattaforma su cui ce l'hai, se
 * Metacritic lo dà, altrimenti il complessivo. Su Mafia il complessivo è 66,
 * il port Xbox; chi ce l'ha su PC deve leggere 88.
 */
function metacriticFor(
  scores: GameScore[],
  platformSlugs: string[],
): GameScore | undefined {
  const mine = scores.find(
    (score) =>
      score.source === 'metacritic' &&
      score.platformSlug !== null &&
      platformSlugs.includes(score.platformSlug),
  );
  return (
    mine ??
    scores.find(
      (score) => score.source === 'metacritic' && score.platformSlug === null,
    )
  );
}

export function DurationAndCritics({
  game,
  entry,
}: {
  game: GameDetail;
  entry: BacklogEntry | null;
}) {
  const t = useTranslations('game');
  const tHltb = useTranslations('hltb');
  const tCritic = useTranslations('critic');
  const duration = useDuration();
  const [open, setOpen] = useState(false);

  // Su un gioco non collegato a IGDB non arriva niente: meglio nessun
  // riquadro che uno che promette dati.
  if (game.igdbId === null) return null;

  const times = (
    [
      ['main', game.hltbMainMinutes],
      ['plus', game.hltbPlusMinutes],
      ['completionist', game.hltbCompletionistMinutes],
    ] as const
  ).filter(([, minutes]) => minutes !== null);

  const platforms = (entry?.ownerships ?? []).map((o) => o.platformSlug);
  // Una fonte senza voto resta in elenco se sappiamo dov'è la sua pagina: il
  // link serve lo stesso, e così non sta in due posti (OpenCritic lo vuole
  // vicino al voto, e senza voto la riga è il posto).
  const scores = [
    {
      source: 'opencritic' as const,
      score: game.scores.find(
        (s) => s.source === 'opencritic' && s.platformSlug === null,
      ),
      link: game.links.opencritic,
    },
    {
      source: 'metacritic' as const,
      score: metacriticFor(game.scores, platforms),
      link: game.links.metacritic,
    },
    {
      source: 'igdb' as const,
      score: game.scores.find(
        (s) => s.source === 'igdb' && s.platformSlug === null,
      ),
      link: game.links.igdb,
    },
  ].filter((row) => row.score !== undefined || row.link !== null);

  return (
    <DetailPanel>
      <YStack gap={12}>
        <LinkRow
          href={game.links.hltb}
          title={t('openOn', { name: 'HowLongToBeat' })}
        >
          <BrandIcon brand="hltb" size={20} />
          <DetailPanelTitle>{tHltb('title')}</DetailPanelTitle>
        </LinkRow>
        {times.length === 0 ? (
          <Muted>
            {game.hltbSyncedAt === null
              ? tHltb('notFetched')
              : tHltb('noTimes')}
          </Muted>
        ) : (
          <DurationTiles
            tiles={times.map(([key, minutes]) => ({
              key,
              label: tHltb(key),
              value: duration(minutes!),
              main: key === 'main',
            }))}
          />
        )}
      </YStack>

      <YStack
        gap={10}
        pt={16}
        mt={4}
        borderTopWidth={1}
        borderColor="border-color"
      >
        <SectionTitle icon={Award}>{tCritic('title')}</SectionTitle>
        {scores.length === 0 ? (
          <Muted>{tCritic('none')}</Muted>
        ) : (
          <YStack gap={8}>
            {scores.map(({ source, score, link }) => (
              <CriticScoreRow
                key={source}
                brand={source}
                name={tCritic(source)}
                tier={score?.tier}
                score={score?.score ?? null}
                noScoreLabel={tCritic('noScore')}
                href={link}
                title={t('openOn', { name: tCritic(source) })}
              />
            ))}
          </YStack>
        )}
        <Button variant="outline" onPress={() => setOpen(true)}>
          <Info size={16} color="color12" />
          {t('details')}
        </Button>
      </YStack>
      <Dialog modal open={open} onOpenChange={setOpen}>
        <DialogContent closeLabel={t('close')} maxW="lg:960px">
          <DialogHeader>
            <DialogTitle>{t('durationAndCritics')}</DialogTitle>
            <DialogDescription>{game.name}</DialogDescription>
          </DialogHeader>
          <YStack gap={24} flexDirection="lg:row" items="lg:flex-start">
            <YStack minW={0} width="lg:320px" shrink="lg:0px">
              <HltbTimes game={game} />
            </YStack>
            <YStack
              minW={0}
              pt="24px lg:0px"
              borderTopWidth="1px lg:0px"
              borderColor="border-color"
              flex="lg:1"
              pl="lg:24px"
              borderLeftWidth="lg:1px"
            >
              <CriticScores game={game} />
            </YStack>
          </YStack>
        </DialogContent>
      </Dialog>
    </DetailPanel>
  );
}

export function GamePriceCard({ game }: { game: GameDetail }) {
  const t = useTranslations('game');
  const format = useFormatter();
  const storeLabels = useStoreLabels();
  const { data } = useQuery(
    api.games.price.queryOptions({ input: { gameId: game.id } }),
  );
  if (!data || (!data.itad && data.stores.length === 0)) return null;

  const money = (amount: number, currency: string) =>
    amount === 0
      ? t('itadFree')
      : format.number(amount, { style: 'currency', currency });
  const itad = data.itad;
  const itadName = brandTitle('itad');

  return (
    <DetailPanel label={t('prices')}>
      <SectionTitle icon={Tag}>{t('prices')}</SectionTitle>
      <YStack gap={8}>
        {itad && (
          <PriceRow
            href={itad.url}
            title={t('openOn', { name: itadName })}
            brand="itad"
            name={itad.current?.shop ?? itadName}
            note={t('pricePcVia', { name: itadName })}
            price={
              itad.current
                ? money(itad.current.amount, itad.current.currency)
                : null
            }
            extra={
              itad.current?.historicalLow ? (
                <Badge variant="success">{t('itadHistoricalLow')}</Badge>
              ) : null
            }
          />
        )}
        {data.stores.map((row) => {
          const cut = discountPercent(row);
          const name = storeLabels[row.store];
          return (
            <PriceRow
              key={row.store}
              href={row.url}
              title={t('openOn', { name })}
              brand={STORE_BRAND[row.store] ?? 'itad'}
              name={name}
              note={
                cut > 0 && row.endsAt
                  ? t('priceSaleEnds', {
                      date: format.dateTime(new Date(row.endsAt), {
                        day: 'numeric',
                        month: 'numeric',
                      }),
                    })
                  : null
              }
              price={money(row.amount, row.currency)}
              extra={
                cut > 0 ? (
                  <XStack items="center" gap={6}>
                    <span className="sr-only">
                      {t('priceRegular', {
                        price: money(row.regular, row.currency),
                      })}
                    </span>
                    <Text
                      render="s"
                      aria-hidden
                      fontSize={12}
                      lineHeight="16px"
                      color="color11"
                    >
                      {money(row.regular, row.currency)}
                    </Text>
                    <Badge variant="success">
                      {format.number(-cut / 100, { style: 'percent' })}
                    </Badge>
                  </XStack>
                ) : null
              }
            />
          );
        })}
      </YStack>
    </DetailPanel>
  );
}

function PriceRow({
  href,
  title,
  brand,
  name,
  note,
  price,
  extra,
}: {
  href: string;
  title: string;
  brand: Brand;
  name: string;
  note: string | null;
  price: string | null;
  extra: ReactNode;
}) {
  const t = useTranslations('game');
  return (
    <LinkRow href={href} title={title} tile>
      <XStack shrink={0}>
        <BrandIcon brand={brand} size={20} />
      </XStack>
      <YStack grow={1} shrink={1} minW={0} gap={2}>
        <Text
          fontSize={13}
          lineHeight="18px"
          fontWeight="500"
          color="color12"
          numberOfLines={1}
        >
          {name}
        </Text>
        {note && (
          <Text fontSize={12} lineHeight="16px" color="color11">
            {note}
          </Text>
        )}
      </YStack>
      <YStack shrink={0} items="flex-end" gap={4}>
        {price ? (
          <Text
            fontSize={15}
            lineHeight="20px"
            fontWeight="600"
            color="color12"
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {price}
          </Text>
        ) : (
          <Text fontSize={13} lineHeight="18px" color="color11">
            {t('itadPriceUnavailable')}
          </Text>
        )}
        {extra}
      </YStack>
    </LinkRow>
  );
}

export function GamePersonalBar({
  entry,
  onStatus,
  onRating,
}: {
  entry: BacklogEntry;
  onStatus: (entry: BacklogEntry, status: BacklogStatus) => void;
  onRating: (entry: BacklogEntry, rating: number | null) => void;
}) {
  const t = useTranslations('game');
  const statusLabels = useStatusLabels();
  const ratingLabels = useRatingLabels();
  return (
    <YStack
      render="section"
      aria-label={t('inBacklog')}
      gap={12}
      px="20px max-sm:12px"
      py={16}
      rounded={12}
      bg="surface"
      borderWidth={1}
      borderColor="border-color"
    >
      <div className="game-personal-fields">
        <YStack gap={6} minW={0}>
          <Muted fontSize={12}>{t('inBacklog')}</Muted>
          <XStack items="center" gap={8} minH={32}>
            <StatusButton entry={entry} onStatus={onStatus} />
            <Strong shrink={1}>{statusLabels[entry.status]}</Strong>
          </XStack>
        </YStack>
        <YStack className="game-personal-rating" gap={6} minW={0}>
          <Muted fontSize={12}>{t('yourRating')}</Muted>
          <XStack minH={32} items="center">
            <RatingStars
              size="sm"
              labels={ratingLabels}
              value={entry.rating}
              onChange={(rating) => onRating(entry, rating)}
            />
          </XStack>
        </YStack>
        <YStack
          className="game-personal-collection"
          gap={6}
          minW={0}
          display="none sm:flex"
        >
          <Muted fontSize={12}>{t('yourCollection')}</Muted>
          <XStack flexWrap="wrap" items="center" minH={32} gap={12}>
            <Button
              variant="ghost"
              size="sm"
              render="a"
              role="link"
              {...({ href: '#game-copies' } as object)}
              px={0}
              gap={4}
            >
              {t('copyCount', { count: entry.ownerships.length })}
              <ArrowDown size={13} color="color11" aria-hidden />
            </Button>
            <PlayedTime ownerships={entry.ownerships} />
          </XStack>
        </YStack>
      </div>
      {entry.hiddenAt && <Muted>{t('hiddenNotice')}</Muted>}
    </YStack>
  );
}

export function BacklogPanel({
  entry,
  storeLinks,
  actions,
}: {
  entry: BacklogEntry;
  storeLinks: GameDetail['storeLinks'];
  actions: ReactNode;
}) {
  const t = useTranslations('game');
  const tSubscription = useTranslations('subscription');
  const tMedium = useTranslations('medium');
  const storeLabels = useStoreLabels();
  const duration = useDuration();
  const format = useFormatter();
  const { data: platforms } = useQuery({
    ...api.platforms.list.queryOptions(),
    staleTime: Infinity,
  });
  const nameBySlug = new Map((platforms ?? []).map((p) => [p.slug, p.name]));

  return (
    <DetailPanel id="game-copies" label={t('copies')}>
      <XStack items="center" justify="space-between" gap={8}>
        <SectionTitle icon={Library}>{t('copies')}</SectionTitle>
        <Badge variant="secondary">{entry.ownerships.length}</Badge>
      </XStack>
      <YStack gap={8}>
        {entry.ownerships.map((ownership) => {
          const brand = ownership.store
            ? STORE_BRAND[ownership.store]
            : undefined;
          const storeName = ownership.store
            ? storeLabels[ownership.store]
            : null;
          const platformName =
            nameBySlug.get(ownership.platformSlug) ?? ownership.platformSlug;
          const url =
            storePageUrl(ownership.store, ownership.storePage) ??
            storeLinks.find((link) => link.store === ownership.store)?.url ??
            null;
          const account = [
            ...new Set(
              [
                ownership.storeAccount?.label,
                ownership.storeAccount?.displayName,
              ].filter(Boolean),
            ),
          ];
          const label = [
            ...account,
            ownership.subscription && tSubscription(ownership.subscription),
            ownership.subscriptionEndedAt && t('subscriptionEnded'),
            ownership.medium === 'physical' && tMedium('physical'),
          ]
            .filter(Boolean)
            .join(' · ');
          const dates = [
            ownership.lastPlayedAt
              ? t('lastPlayed', {
                  date: format.dateTime(ownership.lastPlayedAt, {
                    dateStyle: 'medium',
                  }),
                })
              : null,
            ownership.acquiredAt
              ? t('acquired', {
                  date: format.dateTime(ownership.acquiredAt, {
                    dateStyle: 'medium',
                  }),
                })
              : null,
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <CopyTile
              key={ownership.id}
              href={url}
              title={t('openOn', { name: storeName ?? platformName })}
              brand={brand}
              storeName={storeName}
              platformName={platformName}
              details={label}
              played={
                ownership.playtimeMinutes
                  ? t('played', {
                      duration: duration(ownership.playtimeMinutes),
                    })
                  : null
              }
              dates={dates}
            />
          );
        })}
      </YStack>

      {(entry.notes || entry.tags.length > 0) && (
        <YStack gap={10} pt={12} borderTopWidth={1} borderColor="border-color">
          {entry.notes && (
            <YStack gap={4}>
              <Muted fontSize={13}>{t('notes')}</Muted>
              <Text
                fontSize={14}
                lineHeight="20px"
                color="color12"
                style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}
              >
                {entry.notes}
              </Text>
            </YStack>
          )}
          <EntryTags tags={entry.tags} linked />
        </YStack>
      )}
      <XStack
        flexWrap="wrap"
        gap={8}
        pt={12}
        mt={4}
        borderTopWidth={1}
        borderColor="border-color"
      >
        {actions}
      </XStack>
    </DetailPanel>
  );
}

export function StoreLinks({ game }: { game: GameDetail }) {
  const t = useTranslations('game');
  const storeLabels = useStoreLabels();

  const official = game.websites.find((site) => site.type === 'official');
  const otherStores = (['itch', 'app_store', 'google_play'] as const).flatMap(
    (type) => {
      const site = game.websites.find((row) => row.type === type);
      return site ? [{ type, url: site.url }] : [];
    },
  );
  const wikipedia = game.websites.find((site) => site.type === 'wikipedia');
  if (
    !official &&
    game.storeLinks.length === 0 &&
    otherStores.length === 0 &&
    !wikipedia
  )
    return null;

  return (
    <DetailPanel label={t('links')}>
      <SectionTitle icon={Link2}>{t('links')}</SectionTitle>
      {official && (
        <LinkRow href={official.url} title={t('officialSite')} tile>
          <Globe size={20} color="color11" aria-hidden />
          <Text
            grow={1}
            shrink={1}
            minW={0}
            fontSize={13}
            fontWeight="500"
            color="color12"
          >
            {t('officialSite')}
          </Text>
        </LinkRow>
      )}
      {(game.storeLinks.length > 0 || otherStores.length > 0) && (
        <div className="game-store-links">
          {game.storeLinks.map(({ store, url }) => {
            const brand = STORE_BRAND[store];
            return (
              <LinkRow
                key={store}
                href={url}
                title={t('openOn', { name: storeLabels[store] })}
                tile
              >
                {brand && (
                  <XStack shrink={0}>
                    <BrandIcon brand={brand} size={20} />
                  </XStack>
                )}
                <Text
                  grow={1}
                  shrink={1}
                  minW={0}
                  fontSize={13}
                  lineHeight="18px"
                  fontWeight="500"
                  color="color12"
                  style={{ overflowWrap: 'anywhere' }}
                >
                  {storeLabels[store].replace(/ (store|eshop)/i, '')}
                </Text>
              </LinkRow>
            );
          })}
          {otherStores.map(({ type, url }) => (
            <LinkRow
              key={type}
              href={url}
              title={t('openOn', { name: brandTitle(type) })}
              tile
            >
              <XStack shrink={0}>
                <BrandIcon brand={type} size={20} />
              </XStack>
              <Text
                grow={1}
                shrink={1}
                minW={0}
                fontSize={13}
                lineHeight="18px"
                fontWeight="500"
                color="color12"
              >
                {brandTitle(type)}
              </Text>
            </LinkRow>
          ))}
        </div>
      )}
      {wikipedia && (
        <YStack pt={12} borderTopWidth={1} borderColor="border-color">
          <LinkRow
            href={wikipedia.url}
            title={t('openOn', { name: brandTitle('wikipedia') })}
            tile
          >
            <BrandIcon brand="wikipedia" size={20} />
            <Text
              grow={1}
              shrink={1}
              minW={0}
              fontSize={13}
              fontWeight="500"
              color="color12"
            >
              {brandTitle('wikipedia')}
            </Text>
          </LinkRow>
        </YStack>
      )}
    </DetailPanel>
  );
}

export function RelatedRow({
  title,
  icon,
  games,
  showKind = false,
}: {
  title: string;
  icon: ComponentType<IconProps>;
  games: (RelatedGame | SeriesGame)[];
  showKind?: boolean;
}) {
  const t = useTranslations('game');
  const kindLabels: Partial<Record<RelatedGame['kind'], string>> = {
    parent: t('relatedOriginal'),
    remake: t('relatedRemake'),
    remaster: t('relatedRemaster'),
    expanded: t('relatedExpanded'),
  };
  const statusLabels = useStatusLabels();
  const { data: session } = useSession();
  const openIgdb = useOpenIgdbHit();

  if (games.length === 0) return null;

  return (
    <ScrollRow
      title={<SectionTitle icon={icon}>{title}</SectionTitle>}
      itemCount={games.length}
    >
      {games.map((game) => {
        const opacity = game.owned ? 1 : 0.55;
        const kindLabel =
          showKind && 'kind' in game ? kindLabels[game.kind] : undefined;
        const year = 'releaseYear' in game ? game.releaseYear : null;
        const card = (
          <YStack
            width={104}
            gap={6}
            aria-label={
              game.owned
                ? undefined
                : [game.name, year, kindLabel, t('notOwned')]
                    .filter(Boolean)
                    .join(', ')
            }
          >
            <YStack position="relative">
              <YStack
                position="relative"
                overflow="hidden"
                rounded={8}
                opacity={opacity}
                borderWidth={game.owned ? 0 : 1}
                borderStyle="dashed"
                borderColor="color8"
              >
                <GameCover
                  imageId={game.coverImageId}
                  name={game.name}
                  size="cover_big"
                  width={104}
                />
                {game.status && (
                  <CornerLabel
                    floating
                    compact
                    maxW={96}
                    icon={statusIcons[game.status]}
                    {...({ title: statusLabels[game.status] } as object)}
                  >
                    {statusLabels[game.status]}
                  </CornerLabel>
                )}
              </YStack>
              {kindLabel && (
                <XStack position="absolute" b={4} l={4}>
                  <Badge variant="secondary">{kindLabel}</Badge>
                </XStack>
              )}
            </YStack>
            <Text
              fontSize={13}
              lineHeight="18px"
              color={game.owned ? 'color12' : 'color11'}
              numberOfLines={2}
              // Dentro il bottone il browser centrerebbe.
              text="left"
            >
              {game.name}
            </Text>
            {year !== null && (
              <Text fontSize={12} lineHeight="16px" color="color11" text="left">
                {year}
              </Text>
            )}
          </YStack>
        );

        const key = `${'kind' in game ? game.kind : 'series'}-${game.igdbId}`;

        if (game.slug)
          return (
            <Link
              key={key}
              to="/games/$slug"
              params={{ slug: game.slug }}
              style={{ color: 'inherit', textDecoration: 'none' }}
            >
              {card}
            </Link>
          );

        // Un bottone e non un link: prima di aprirlo, la riga va creata.
        if (session)
          return (
            <YStack
              key={key}
              render="button"
              p={0}
              bg="transparent"
              borderWidth={0}
              items="stretch"
              cursor="pointer"
              outlineColor="focus-visible:outline-color"
              outlineStyle="focus-visible:solid"
              outlineWidth="focus-visible:2px"
              rounded="focus-visible:8px"
              {...({ type: 'button', disabled: openIgdb.isPending } as object)}
              onPress={() => openIgdb.mutate(game.igdbId)}
            >
              {card}
            </YStack>
          );

        return <YStack key={key}>{card}</YStack>;
      })}
    </ScrollRow>
  );
}
