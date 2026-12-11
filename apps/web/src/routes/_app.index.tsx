import { Card, CardContent, Skeleton, Text, XStack, YStack } from '@repo/ui';
import { Gamepad2, Trophy } from '@repo/ui/icons';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useTranslations } from 'use-intl';

import {
  CARD_WIDTH,
  SMALL_CARD_WIDTH,
  HomeBandRow,
} from '@/components/home-band';
import { api } from '@/lib/orpc';
import { ButtonLink } from '@/src/components/button-link';
import { Page } from '@/src/components/page';
import { useSession } from '@/src/use-session';

// La home (12e): il catalogo a fasce, uguale per tutti. Da loggati le card
// dei giochi che hai portano lo stato; nient'altro cambia. Volutamente
// anonima: non dice chi ha aggiunto cosa, solo che esiste.
export const Route = createFileRoute('/_app/')({ component: HomePage });

function HomePage() {
  const t = useTranslations('catalog');
  const { data, isPending, error } = useQuery(api.games.home.queryOptions());
  const { data: session } = useSession();

  return (
    // Larga come il backlog: le fasce vivono di card, e su uno schermo largo
    // se ne vedono di più.
    <Page
      title={t('title')}
      subtitle={t('subtitle')}
      maxW={1280}
      largeTitle
      actions={
        session && (
          <XStack gap={8} flexWrap="wrap">
            {/* Il Wrapped si annuncia solo a dicembre, quando l'anno è fatto. */}
            {new Date().getMonth() === 11 && (
              <ButtonLink href={`/wrapped/${new Date().getFullYear()}`}>
                <Trophy size={16} color="color1" />
                {t('wrapped', { year: new Date().getFullYear() })}
              </ButtonLink>
            )}
            <ButtonLink href="/backlog" variant="outline">
              <Gamepad2 size={16} color="color12" />
              {t('goToBacklog')}
            </ButtonLink>
          </XStack>
        )
      }
    >
      {error ? (
        <Text fontSize={14} color="red11">
          {t('error')}
        </Text>
      ) : isPending ? (
        <YStack gap={32}>
          {Array.from({ length: 3 }).map((_, band) => (
            <YStack key={band} gap={8}>
              <Skeleton height={24} width={160} rounded={6} />
              <XStack gap={12} overflow="hidden">
                {Array.from({ length: 8 }).map((_, card) => (
                  <YStack
                    key={card}
                    width={`${CARD_WIDTH}px max-sm:${SMALL_CARD_WIDTH}px`}
                  >
                    <Skeleton
                      width="100%"
                      height={(CARD_WIDTH * 374) / 264}
                      rounded={12}
                    />
                    <Skeleton height={64} width="100%" rounded={6} />
                  </YStack>
                ))}
              </XStack>
            </YStack>
          ))}
        </YStack>
      ) : data.length === 0 ? (
        <Card>
          <CardContent>
            <Text color="color11">{t('empty')}</Text>
          </CardContent>
        </Card>
      ) : (
        <YStack gap={32}>
          {data.map((band) => (
            <HomeBandRow
              key={
                band.kind === 'genre' ? `genre-${band.genre!.id}` : band.kind
              }
              band={band}
            />
          ))}
        </YStack>
      )}
    </Page>
  );
}
