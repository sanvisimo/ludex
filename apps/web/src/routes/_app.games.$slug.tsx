import type { BacklogStatus, GameDetail } from '@repo/contracts';
import {
  Button,
  Skeleton,
  Spinner,
  Text,
  XStack,
  YStack,
  toast,
} from '@repo/ui';
import {
  BookOpen,
  Compass,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Pencil,
  Puzzle,
  Shield,
  Trash2,
} from '@repo/ui/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslations } from 'use-intl';

import { AddGameDialog } from '@/components/add-game-dialog';
import { CuratedPlaylistControl } from '@/components/curated-playlist-control';
import { Muted } from '@/components/detail-text';
import { EditEntryDialog } from '@/components/edit-entry-dialog';
import {
  BacklogPanel,
  DurationAndCritics,
  GamePriceCard,
  ReleasePlatforms,
  StoreLinks,
  GAME_PAGE_WIDTH,
  GameGallery,
  GameHero,
  GamePersonalBar,
  RelatedRow,
} from '@/components/game-page';
import { RemoveEntryDialog } from '@/components/remove-entry-dialog';
import { SectionTitle } from '@/components/section-title';
import { WishlistControl } from '@/components/wishlist-control';
import { useApiErrorMessage } from '@/lib/api-error';
import { validateRandomSearch } from '@/lib/backlog-filter';
import { useSetEntryHidden } from '@/lib/hide-entry';
import { igdbCoverUrl, igdbImageUrl } from '@/lib/igdb-image';
import { api, client } from '@/lib/orpc';
import { loadOnServer, pagePreviewMeta } from '@/src/link-preview-head';
import { splitRelated } from '@/lib/related-games';
import { ButtonLink } from '@/src/components/button-link';
import { Page } from '@/src/components/page';
import { ReportError } from '@/components/report-error';
import { useSession } from '@/src/use-session';

import '@/components/game-page.css';

/**
 * Quanto si aspetta l'enrichment di un gioco appena nato prima di arrendersi
 * e mostrare la pagina com'è. Di solito bastano pochi secondi; oltre, la coda
 * è ferma o IGDB non risponde, e uno skeleton per sempre sarebbe peggio.
 */
const ENRICHING_WINDOW_MS = 2 * 60_000;

/** Ogni quanto si rilegge la scheda mentre si aspetta, se l'evento non arriva. */
const ENRICHING_REFETCH_MS = 5_000;

/**
 * Un gioco appena entrato in Ludex, dalla ricerca o da un simile (12f): ha un
 * id IGDB, i dati non sono ancora arrivati, ed è nato da poco. Al posto della
 * pagina vuota, che sembrava rotta, lo skeleton. Un gioco importato e mai
 * arricchito non è questo caso: è vecchio, e la sua pagina lo dice.
 */
function isEnriching(game: GameDetail) {
  return (
    game.igdbId !== null &&
    game.igdbSyncedAt === null &&
    Date.now() - game.createdAt.getTime() < ENRICHING_WINDOW_MS
  );
}

// Pagina auth/no-auth: il gioco si vede sempre, `entry` arriva popolata solo se
// chi guarda è autenticato e ce l'ha nel backlog. L'URL tiene il giro del dado
// (15c), se si arriva da lì: la pagina non lo legge, lo legge il dado.
export const Route = createFileRoute('/_app/games/$slug')({
  validateSearch: validateRandomSearch,
  loader: ({ params }) =>
    loadOnServer(async () => {
      const { game } = await client.games.bySlug({ slug: params.slug });
      const artwork = game.artworkImageIds?.[0];
      return {
        name: game.name,
        summary: game.summary,
        image: artwork
          ? igdbImageUrl(artwork, '1080p', false)
          : game.coverImageId
            ? igdbCoverUrl(game.coverImageId, 'cover_big', false)
            : undefined,
      };
    }),
  head: ({ loaderData, matches }) => ({
    meta: pagePreviewMeta(matches, (t) =>
      loaderData
        ? {
            title: loaderData.name,
            description:
              loaderData.summary ?? t('game', { name: loaderData.name }),
            image: loaderData.image,
          }
        : null,
    ),
  }),
  component: GamePage,
});

/**
 * La hero mentre si aspetta: alta quanto quella vera di `GameHero`, 320 da
 * `$md` e 240 sotto. La media query sta sullo `YStack` e non sullo
 * `Skeleton`: su un componente di `@repo/ui` l'idratazione non torna.
 */
function HeroSkeleton() {
  return (
    <YStack width="100%" height="320px max-md:240px">
      <Skeleton height="100%" width="100%" rounded={0} />
    </YStack>
  );
}

function GamePage() {
  const t = useTranslations('game');
  const tHidden = useTranslations('hidden');
  const tBacklog = useTranslations('backlog');
  const tReport = useTranslations('game.report');
  const errorMessage = useApiErrorMessage();
  const queryClient = useQueryClient();
  const setHidden = useSetEntryHidden();
  const session = useSession();

  const { slug } = Route.useParams();
  const { data, isPending, error } = useQuery({
    ...api.games.bySlug.queryOptions({ input: { slug } }),
    // I dati arrivano con l'evento in push dell'enrichment; questa è la
    // riserva, e scandisce anche la fine dell'attesa.
    refetchInterval: (query) =>
      query.state.data && isEnriching(query.state.data.game)
        ? ENRICHING_REFETCH_MS
        : false,
  });

  // Solo un interruttore: la riga da passare al dialog è sempre quella fresca
  // della query, non una copia congelata al momento del click.
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);

  const setStatus = useMutation({
    mutationFn: (input: { id: string; status: BacklogStatus }) =>
      client.backlog.setStatus(input),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: api.games.bySlug.key() }),
        queryClient.invalidateQueries({ queryKey: api.backlog.list.key() }),
      ]),
    onError: (error) =>
      toast.error(errorMessage(error, { fallback: tBacklog('statusFailed') })),
  });

  // Il voto al volo dalla fascia personale: gli altri campi assenti non si
  // toccano (vedi `backlog.update` nel contratto).
  const setRating = useMutation({
    mutationFn: (input: { id: string; rating: number | null }) =>
      client.backlog.update(input),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: api.games.bySlug.key() }),
        queryClient.invalidateQueries({ queryKey: api.backlog.list.key() }),
      ]),
    onError: (error) =>
      toast.error(errorMessage(error, { fallback: tBacklog('ratingFailed') })),
  });

  if (isPending) {
    return (
      <Page maxW={GAME_PAGE_WIDTH} hero={<HeroSkeleton />}>
        <Skeleton height={320} width="100%" rounded={12} />
      </Page>
    );
  }

  if (error) {
    return (
      <Page maxW={768} title={t('notFoundTitle')} subtitle={t('notFoundHint')}>
        <ButtonLink variant="outline" width="max-content" href="/">
          {t('backToCatalog')}
        </ButtonLink>
      </Page>
    );
  }

  const { game, entry } = data;

  if (isEnriching(game)) {
    return (
      <Page maxW={GAME_PAGE_WIDTH} hero={<HeroSkeleton />} title={game.name}>
        <XStack items="center" gap={8} role="status">
          <Spinner />
          <Text fontSize={14} color="color11">
            {t('enriching')}
          </Text>
        </XStack>
        <Skeleton height={320} width="100%" rounded={12} />
      </Page>
    );
  }

  const { mainGame, versions, similar } = splitRelated(
    game.gameType,
    game.related,
  );

  return (
    <Page maxW={GAME_PAGE_WIDTH} hero={<GameHero game={game} />}>
      {/* Il campo distingue "non ha metadati" da "non ancora arricchito": senza,
          una pagina vuota sembrerebbe un gioco senza niente da dire. */}
      {game.igdbSyncedAt === null && (
        <Muted>
          {game.igdbId === null ? t('notLinked') : t('notEnriched')}
        </Muted>
      )}

      {entry ? (
        <GamePersonalBar
          entry={
            setRating.isPending
              ? { ...entry, rating: setRating.variables.rating }
              : entry
          }
          onStatus={(row, status) => setStatus.mutate({ id: row.id, status })}
          onRating={(row, rating) => setRating.mutate({ id: row.id, rating })}
        />
      ) : session.data ? (
        <XStack flexWrap="wrap" items="center" gap={8}>
          <AddGameDialog game={game} />
          <WishlistControl game={game} />
          <CuratedPlaylistControl game={game} />
        </XStack>
      ) : null}

      {/* Un solo DOM nell'ordine mobile; la griglia dispone le due colonne desktop. */}
      <div className="game-detail-layout">
        <YStack className="game-detail-facts" minW={0}>
          <DurationAndCritics game={game} entry={entry} />
        </YStack>
        <YStack className="game-detail-content" minW={0} gap={24}>
          <GameGallery game={game} />

          {game.summary && (
            <YStack gap={8} render="section">
              <SectionTitle icon={BookOpen}>{t('description')}</SectionTitle>
              <Text
                fontSize={15}
                lineHeight="24px"
                color="color12"
                style={{ whiteSpace: 'pre-line' }}
              >
                {game.summary}
              </Text>
            </YStack>
          )}
          <ReleasePlatforms platforms={game.releasePlatforms} entry={entry} />
        </YStack>
        <YStack className="game-detail-collection" minW={0} gap={16}>
          {/* Il prezzo serve a chi il gioco non ce l'ha: nel backlog è già tuo. */}
          {!entry && <GamePriceCard game={game} />}
          {!!entry && session.data && <CuratedPlaylistControl game={game} />}
          {entry ? (
            <BacklogPanel
              entry={entry}
              storeLinks={game.storeLinks}
              actions={
                <>
                  <Button variant="outline" onPress={() => setEditing(true)}>
                    <Pencil size={16} color="color12" />
                    {t('edit')}
                  </Button>
                  <Button
                    variant="ghost"
                    onPress={() =>
                      setHidden.mutate({
                        id: entry.id,
                        hidden: entry.hiddenAt === null,
                      })
                    }
                    disabled={setHidden.isPending}
                  >
                    {entry.hiddenAt === null ? (
                      <EyeOff size={16} color="color11" />
                    ) : (
                      <Eye size={16} color="color11" />
                    )}
                    {entry.hiddenAt === null
                      ? tHidden('hide')
                      : tHidden('unhide')}
                  </Button>
                  <Button
                    variant="destructive"
                    onPress={() => setRemoving(true)}
                  >
                    <Trash2 size={16} color="red11" />
                    {t('remove')}
                  </Button>
                </>
              }
            />
          ) : null}
          <StoreLinks game={game} />
          {session.data ? (
            <XStack gap={8} items="center" flexWrap="wrap">
              <ReportError game={game} entry={entry} />
              {/* Per l'admin, la scheda dove si corregge. È comodità: la
                  sezione la protegge il server. */}
              {session.data.user.role === 'admin' ? (
                <ButtonLink
                  size="sm"
                  variant="ghost"
                  href={`/admin/games/${game.slug}`}
                >
                  <Shield size={14} color="color11" />
                  {tReport('admin')}
                </ButtonLink>
              ) : null}
            </XStack>
          ) : null}
        </YStack>
        {(!!mainGame.length ||
          !!versions.length ||
          !!game.seriesGames.length ||
          !!similar.length) && (
          <YStack className="game-detail-related" minW={0} gap={24}>
            <RelatedRow title={t('mainGame')} icon={Puzzle} games={mainGame} />
            <RelatedRow
              title={t('versions')}
              icon={Copy}
              games={versions}
              showKind
            />
            <RelatedRow
              title={t('sameSeries')}
              icon={Layers}
              games={game.seriesGames}
            />
            <RelatedRow title={t('similar')} icon={Compass} games={similar} />
          </YStack>
        )}
      </div>

      {entry && (
        <XStack>
          <ButtonLink variant="ghost" href="/backlog">
            {t('goToBacklog')}
          </ButtonLink>
        </XStack>
      )}

      <EditEntryDialog
        entry={editing ? entry : null}
        onOpenChange={setEditing}
      />

      <RemoveEntryDialog
        entry={removing ? entry : null}
        onOpenChange={setRemoving}
      />
    </Page>
  );
}
