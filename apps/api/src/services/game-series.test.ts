import { db, schema } from '@repo/db';
import { eq } from '@repo/db/orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createGame } from '../../test/factories';
import { fetchIgdbGameSeries, fetchIgdbSeries } from '../external/igdb';
import { backfillGameSeries } from './game-series';

vi.mock('../external/igdb', () => ({
  fetchIgdbGameSeries: vi.fn(),
  fetchIgdbSeries: vi.fn(),
}));
vi.mock('../queue/enrichment', () => ({ enqueueEnrichment: vi.fn() }));

const mockedFetch = vi.mocked(fetchIgdbGameSeries);
const mockedSeries = vi.mocked(fetchIgdbSeries);

const namesOf = async (gameId: string) =>
  (
    await db
      .select({ name: schema.igdbAttributes.name })
      .from(schema.gameAttributes)
      .innerJoin(
        schema.igdbAttributes,
        eq(schema.igdbAttributes.id, schema.gameAttributes.attributeId),
      )
      .where(eq(schema.gameAttributes.gameId, gameId))
      .orderBy(schema.igdbAttributes.name)
  ).map((row) => row.name);

describe('backfillGameSeries', () => {
  beforeEach(() => mockedFetch.mockReset());

  it('aggiunge le serie senza toccare gli altri attributi, e rilanciato non duplica', async () => {
    const prime = await createGame({ igdbId: 1105 });
    const solo = await createGame({ igdbId: 26226 });
    const [action] = await db
      .insert(schema.igdbAttributes)
      // Lo stesso id IGDB di una serie: gli id sono unici solo dentro il tipo.
      .values({ kind: 'theme', igdbId: 1, name: 'Action' })
      .returning({ id: schema.igdbAttributes.id });
    await db
      .insert(schema.gameAttributes)
      .values({ gameId: prime.id, attributeId: action!.id });
    mockedFetch.mockResolvedValue(
      new Map([
        [
          1105,
          [
            { kind: 'series' as const, igdbId: 1, name: 'Metroid' },
            { kind: 'series' as const, igdbId: 2, name: 'Metroid Prime' },
          ],
        ],
        [26226, []],
      ]),
    );
    mockedSeries.mockImplementation(async (ids) =>
      ids.map((igdbId) => ({
        igdbId,
        games: [
          {
            igdbId: 1105,
            name: 'Metroid Prime',
            coverImageId: null,
            firstReleaseDate: null,
          },
        ],
      })),
    );

    await expect(backfillGameSeries()).resolves.toMatchObject({
      written: 1,
      seriesFilled: 2,
    });
    await expect(backfillGameSeries()).resolves.toMatchObject({
      candidates: 1,
      written: 0,
      seriesFilled: 0,
    });

    expect(await namesOf(prime.id)).toEqual([
      'Action',
      'Metroid',
      'Metroid Prime',
    ]);
    expect(await namesOf(solo.id)).toEqual([]);
  });
});
