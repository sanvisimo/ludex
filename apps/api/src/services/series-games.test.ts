import { db, schema } from '@repo/db';
import { beforeEach, describe, expect, it } from 'vitest';

import { createGame, createUser } from '../../test/factories';
import type { IgdbSeries } from '../external/igdb';
import { addToBacklog } from './backlog';
import { findGameDetailById } from './games';
import { saveSeriesGames } from './series-games';

const METROID = 1;
const PRIME = 2;

const entry = (igdbId: number, name: string, year: number | null = null) => ({
  igdbId,
  name,
  coverImageId: null,
  firstReleaseDate: year === null ? null : new Date(Date.UTC(year, 0, 1)),
});

async function createSeries(igdbId: number, name: string) {
  const [row] = await db
    .insert(schema.igdbAttributes)
    .values({ kind: 'series', igdbId, name })
    .returning({ id: schema.igdbAttributes.id });
  return row!.id;
}

const storedNames = async () =>
  (await db.select({ name: schema.seriesGames.name }).from(schema.seriesGames))
    .map((row) => row.name)
    .sort();

describe('saveSeriesGames', () => {
  beforeEach(async () => {
    await createSeries(METROID, 'Metroid');
  });

  it('aggiorna i nomi, aggiunge i nuovi e toglie chi IGDB ha tolto', async () => {
    await saveSeriesGames([
      { igdbId: METROID, games: [entry(10, 'Metroid'), entry(11, 'Vecchio')] },
    ]);
    await saveSeriesGames([
      {
        igdbId: METROID,
        games: [entry(12, 'Super Metroid'), entry(10, 'Metroid (1986)')],
      },
    ]);
    expect(await storedNames()).toEqual(['Metroid (1986)', 'Super Metroid']);

    await saveSeriesGames([{ igdbId: METROID, games: [] }]);
    expect(await storedNames()).toEqual([]);
  });

  it('regge due enrichment insieme sulla stessa serie', async () => {
    const games = Array.from({ length: 60 }, (_, i) => entry(i + 1, `G${i}`));
    const same: IgdbSeries = { igdbId: METROID, games };
    const reversed: IgdbSeries = { ...same, games: [...games].reverse() };

    await Promise.all(
      [same, reversed, same, reversed].map((row) => saveSeriesGames([row])),
    );
    expect(await storedNames()).toHaveLength(60);
  });

  it('salta una serie che non conosciamo', async () => {
    await saveSeriesGames([{ igdbId: 999, games: [entry(10, 'Altro')] }]);
    expect(await storedNames()).toEqual([]);
  });
});

describe('seriesGames nella scheda del gioco', () => {
  it('mostra la serie in ordine di uscita, una volta sola, senza sé né le altre versioni', async () => {
    const userId = await createUser();
    const metroid = await createSeries(METROID, 'Metroid');
    const primeSeries = await createSeries(PRIME, 'Metroid Prime');
    const prime = await createGame({ igdbId: 20, name: 'Metroid Prime' });
    const dread = await createGame({ igdbId: 30, name: 'Metroid Dread' });
    await addToBacklog({
      userId,
      gameId: dread.id,
      status: 'playing',
      ownerships: [{ platformSlug: 'nintendo_switch' }],
    });
    await db.insert(schema.gameAttributes).values([
      { gameId: prime.id, attributeId: metroid },
      { gameId: prime.id, attributeId: primeSeries },
    ]);
    await db.insert(schema.gameRelated).values([
      {
        gameId: prime.id,
        kind: 'remaster',
        igdbId: 21,
        name: 'Metroid Prime Remastered',
        position: 0,
      },
      {
        gameId: prime.id,
        kind: 'similar',
        igdbId: 22,
        name: 'Metroid Prime 2',
        position: 0,
      },
    ]);
    const both = [
      entry(20, 'Metroid Prime', 2002),
      entry(21, 'Metroid Prime Remastered', 2023),
      entry(22, 'Metroid Prime 2', 2004),
    ];
    await saveSeriesGames([
      {
        igdbId: METROID,
        games: [
          entry(40, 'Senza data'),
          entry(30, 'Metroid Dread', 2021),
          entry(10, 'Metroid', 1986),
          ...both,
        ],
      },
      { igdbId: PRIME, games: both },
    ]);

    const detail = await findGameDetailById(prime.id, userId);
    expect(detail!.seriesGames.map((row) => row.name)).toEqual([
      'Metroid',
      'Metroid Prime 2',
      'Metroid Dread',
      'Senza data',
    ]);
    expect(detail!.seriesGames[2]).toMatchObject({
      gameId: dread.id,
      owned: true,
      status: 'playing',
      releaseYear: 2021,
    });
    expect(detail!.seriesGames[0]).toMatchObject({
      gameId: null,
      owned: false,
    });

    const anonymous = await findGameDetailById(prime.id);
    expect(anonymous!.seriesGames.some((row) => row.owned)).toBe(false);
  });
});
