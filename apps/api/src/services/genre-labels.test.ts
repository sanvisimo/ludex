import { db, schema } from '@repo/db';
import { eq } from '@repo/db/orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createGame, igdbMetadata, linkSteamAppId } from '../../test/factories';
import { fetchIgdbGameMetadata, fetchIgdbGenreSources } from '../external/igdb';
import { fetchSteamAppTags } from '../external/steam';
import { backfillGenreLabels } from './genre-labels';
import { enrichGameFromIgdb } from './igdb-enrichment';

vi.mock('../external/igdb', () => ({
  fetchIgdbGameMetadata: vi.fn(),
  fetchIgdbGenreSources: vi.fn(),
}));
vi.mock('../external/steam', () => ({ fetchSteamAppTags: vi.fn() }));
vi.mock('../queue/enrichment', () => ({ enqueueEnrichment: vi.fn() }));

const mockedMetadata = vi.mocked(fetchIgdbGameMetadata);
const mockedSources = vi.mocked(fetchIgdbGenreSources);
const mockedSteam = vi.mocked(fetchSteamAppTags);

// Id veri: Metroidvania, Souls-like e Indie fra i tag Steam; Platform fra i
// generi IGDB, Open world fra i temi.
const METROIDVANIA = 1628;
const SOULS_LIKE = 29482;
const INDIE = 492;
const PLATFORM = 8;
const OPEN_WORLD = 38;

const platform = { kind: 'genre' as const, igdbId: PLATFORM, name: 'Platform' };

async function labelsOf(gameId: string) {
  const game = await db.query.games.findFirst({
    columns: { genreLabels: true },
    where: eq(schema.games.id, gameId),
  });
  return game?.genreLabels;
}

beforeEach(() => {
  mockedSteam.mockResolvedValue(new Map());
});

describe('etichette di genere nell’enrichment IGDB', () => {
  it('con i tag Steam valgono solo quelli', async () => {
    const game = await createGame();
    mockedMetadata.mockResolvedValue(
      igdbMetadata({
        attributes: [platform],
        keywords: ['metroidvania'],
        storeIds: [{ store: 'steam', externalId: '774361' }],
      }),
    );
    mockedSteam.mockResolvedValue(
      new Map([['774361', [METROIDVANIA, SOULS_LIKE, INDIE]]]),
    );

    await enrichGameFromIgdb(game.id);

    // L'appid arriva con questo stesso enrichment, e conta già.
    expect(mockedSteam).toHaveBeenCalledWith(['774361']);
    expect(await labelsOf(game.id)).toEqual(['metroidvania', 'soulslike']);
  });

  it('senza Steam valgono keyword, generi e temi IGDB', async () => {
    const game = await createGame();
    mockedMetadata.mockResolvedValue(
      igdbMetadata({
        attributes: [
          platform,
          { kind: 'theme', igdbId: OPEN_WORLD, name: 'Open world' },
        ],
        keywords: ['metroidvania', 'steam-cloud'],
      }),
    );

    await enrichGameFromIgdb(game.id);

    expect(mockedSteam).not.toHaveBeenCalled();
    expect(await labelsOf(game.id)).toEqual([
      'metroidvania',
      'open_world',
      'platformer',
    ]);
  });

  it('se i tag Steam non accendono niente si torna a IGDB', async () => {
    const game = await createGame();
    await linkSteamAppId(game.id, '1');
    mockedMetadata.mockResolvedValue(igdbMetadata({ attributes: [platform] }));
    mockedSteam.mockResolvedValue(new Map([['1', [INDIE]]]));

    await enrichGameFromIgdb(game.id);

    expect(await labelsOf(game.id)).toEqual(['platformer']);
  });

  it('di due appid conta quello con più tag', async () => {
    const game = await createGame();
    await linkSteamAppId(game.id, '1');
    await linkSteamAppId(game.id, '2');
    mockedMetadata.mockResolvedValue(igdbMetadata());
    mockedSteam.mockResolvedValue(
      new Map([
        ['1', [INDIE]],
        ['2', [METROIDVANIA, INDIE]],
      ]),
    );

    await enrichGameFromIgdb(game.id);

    expect(await labelsOf(game.id)).toEqual(['metroidvania']);
  });

  it('rieseguito con fonti diverse le sostituisce, non le somma', async () => {
    const game = await createGame();
    mockedMetadata.mockResolvedValue(
      igdbMetadata({ keywords: ['metroidvania'] }),
    );
    await enrichGameFromIgdb(game.id);

    mockedMetadata.mockResolvedValue(igdbMetadata({ attributes: [platform] }));
    await enrichGameFromIgdb(game.id);

    expect(await labelsOf(game.id)).toEqual(['platformer']);
  });

  it('Steam giù: restano le etichette che c’erano, e l’enrichment riesce', async () => {
    const game = await createGame();
    await linkSteamAppId(game.id, '1');
    mockedMetadata.mockResolvedValue(igdbMetadata({ attributes: [platform] }));
    mockedSteam.mockResolvedValue(new Map([['1', [METROIDVANIA]]]));
    await enrichGameFromIgdb(game.id);

    mockedSteam.mockRejectedValue(new Error('Steam GetItems: 503'));
    const outcome = await enrichGameFromIgdb(game.id);

    expect(outcome.status).toBe('ok');
    expect(await labelsOf(game.id)).toEqual(['metroidvania']);
  });

  it('Steam giù su un gioco senza etichette: prende quelle di IGDB', async () => {
    const game = await createGame();
    await linkSteamAppId(game.id, '1');
    mockedMetadata.mockResolvedValue(igdbMetadata({ attributes: [platform] }));
    mockedSteam.mockRejectedValue(new Error('Steam GetItems: 503'));

    await enrichGameFromIgdb(game.id);

    expect(await labelsOf(game.id)).toEqual(['platformer']);
  });
});

describe('backfillGenreLabels', () => {
  const sources = (
    over: Partial<{ keywords: string[]; genres: number[] }>,
  ) => ({
    keywords: [],
    genres: [],
    themes: [],
    perspectives: [],
    modes: [],
    ...over,
  });

  it('riempie solo i giochi senza etichette, con IGDB e Steam in blocco', async () => {
    const steamGame = await createGame({ igdbId: 1 });
    await linkSteamAppId(steamGame.id, '10');
    const consoleGame = await createGame({ igdbId: 2 });
    const done = await createGame({ igdbId: 3 });
    await db
      .update(schema.games)
      .set({ genreLabels: ['rpg'] })
      .where(eq(schema.games.id, done.id));

    mockedSources.mockResolvedValue(
      new Map([
        [1, sources({ genres: [PLATFORM] })],
        [2, sources({ keywords: ['soulslike'] })],
      ]),
    );
    mockedSteam.mockResolvedValue(new Map([['10', [METROIDVANIA]]]));

    const report = await backfillGenreLabels();

    expect(mockedSources).toHaveBeenCalledWith(expect.not.arrayContaining([3]));
    expect(report.scritti).toBe(2);
    expect(await labelsOf(steamGame.id)).toEqual(['metroidvania']);
    expect(await labelsOf(consoleGame.id)).toEqual(['soulslike']);
    expect(await labelsOf(done.id)).toEqual(['rpg']);
  });

  it('un gioco che nessuna fonte conosce resta da calcolare', async () => {
    const game = await createGame({ igdbId: 4 });
    mockedSources.mockResolvedValue(new Map());

    await backfillGenreLabels();

    expect(await labelsOf(game.id)).toBeNull();
  });

  it('uno che le fonti conoscono ma non accendono niente ha la lista vuota', async () => {
    const game = await createGame({ igdbId: 5 });
    mockedSources.mockResolvedValue(new Map([[5, sources({})]]));

    await backfillGenreLabels();

    expect(await labelsOf(game.id)).toEqual([]);
  });
});
