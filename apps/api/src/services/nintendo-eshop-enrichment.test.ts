import { db, schema } from '@repo/db';
import { and, eq } from '@repo/db/orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createGame, setSource } from '../../test/factories';
import {
  findNintendoByTitleIds,
  searchNintendoGames,
  type NintendoHit,
} from '../external/nintendo-eshop';
import { findGamesNeedingSource } from './enrichment';
import { enrichGameFromNintendoEshop } from './nintendo-eshop-enrichment';

vi.mock('../external/nintendo-eshop', () => ({
  findNintendoByTitleIds: vi.fn(),
  searchNintendoGames: vi.fn(),
}));

const mockedTitleIds = vi.mocked(findNintendoByTitleIds);
const mockedSearch = vi.mocked(searchNintendoGames);

beforeEach(() => {
  mockedTitleIds.mockReset().mockResolvedValue([]);
  mockedSearch.mockReset().mockResolvedValue([]);
});

const anno = (year: number) => new Date(Date.UTC(year, 0, 1));

const hit = (values: Partial<NintendoHit> = {}): NintendoHit => ({
  nsuid: '70010000033132',
  title: 'Hades',
  titleId: '0100535012974000',
  systems: ['Nintendo Switch'],
  releaseYear: 2020,
  image: null,
  ...values,
});

async function switchGame(name = 'Hades', year: number | null = 2018) {
  const game = await createGame({
    name,
    firstReleaseDate: year === null ? null : anno(year),
  });
  await db
    .update(schema.games)
    .set({ platformIgdbIds: [6, 130] })
    .where(eq(schema.games.id, game.id));
  return game;
}

function sourceRow(gameId: string) {
  return db.query.gameSources.findFirst({
    where: and(
      eq(schema.gameSources.gameId, gameId),
      eq(schema.gameSources.source, 'nintendo_eshop'),
    ),
  });
}

describe('enrichGameFromNintendoEshop', () => {
  it('aggancia per titleId, senza cercare il nome', async () => {
    const game = await switchGame();
    await db.insert(schema.externalIds).values({
      gameId: game.id,
      source: 'nintendo',
      externalId: '0100535012974000'.toUpperCase(),
    });
    mockedTitleIds.mockResolvedValue([hit()]);

    const esito = await enrichGameFromNintendoEshop(game.id);

    expect(esito).toEqual({
      status: 'ok',
      nsuid: '70010000033132',
      via: 'titleId',
    });
    expect(mockedTitleIds).toHaveBeenCalledWith(['0100535012974000']);
    expect(mockedSearch).not.toHaveBeenCalled();
    expect(await sourceRow(game.id)).toMatchObject({
      status: 'ok',
      externalId: '70010000033132',
    });
  });

  it('aggancia per titleId anche Switch 2, che comincia con 0400', async () => {
    const game = await switchGame("Hyrule Warriors: L'era dell'esilio", 2025);
    await db.insert(schema.externalIds).values({
      gameId: game.id,
      source: 'nintendo',
      externalId: '04003f40232de000',
    });
    mockedTitleIds.mockResolvedValue([
      hit({ nsuid: '70010000103947', titleId: '04003f40232de000' }),
    ]);

    expect(await enrichGameFromNintendoEshop(game.id)).toEqual({
      status: 'ok',
      nsuid: '70010000103947',
      via: 'titleId',
    });
    expect(mockedTitleIds).toHaveBeenCalledWith(['04003f40232de000']);
  });

  it('per nome tiene il solo titolo uguale su Switch, uscito non prima di IGDB', async () => {
    const game = await switchGame('Darksiders Warmastered Edition', 2016);
    mockedSearch.mockResolvedValue([
      hit({
        nsuid: '70010000000001',
        title: 'Darksiders Warmastered Edition',
        systems: ['Wii U'],
        releaseYear: 2016,
      }),
      hit({
        nsuid: '70010000000002',
        title: 'Darksiders: Warmastered Edition',
        releaseYear: 2019,
      }),
      hit({ nsuid: '70010000000003', title: 'Darksiders II' }),
    ]);

    const esito = await enrichGameFromNintendoEshop(game.id);

    expect(esito).toMatchObject({ status: 'ok', nsuid: '70010000000002' });
  });

  it("un titolo uguale uscito prima dell'anno IGDB non vale", async () => {
    const game = await switchGame('Outlast', 2013);
    mockedSearch.mockResolvedValue([
      hit({ title: 'Outlast', releaseYear: 2010 }),
    ]);

    const esito = await enrichGameFromNintendoEshop(game.id);

    expect(esito).toEqual({ status: 'not_found', reason: 'year_mismatch' });
    expect(await sourceRow(game.id)).toMatchObject({
      status: 'not_found',
      reason: 'year_mismatch',
      externalId: null,
    });
  });

  it('due giochi Switch con lo stesso titolo: non sceglie', async () => {
    const game = await switchGame('Doom', 1993);
    mockedSearch.mockResolvedValue([
      hit({ nsuid: '70010000000011', title: 'DOOM', releaseYear: 2017 }),
      hit({ nsuid: '70010000000012', title: 'DOOM', releaseYear: 2019 }),
    ]);

    expect(await enrichGameFromNintendoEshop(game.id)).toEqual({
      status: 'not_found',
      reason: 'ambiguous',
    });
  });

  it('Switch e Switch 2 con lo stesso titolo: sceglie la console del titleId della copia', async () => {
    const game = await switchGame('It Takes Two', 2021);
    await db.insert(schema.externalIds).values({
      gameId: game.id,
      source: 'nintendo',
      externalId: '010092a0172e4000',
    });
    mockedTitleIds.mockResolvedValue([]);
    mockedSearch.mockResolvedValue([
      hit({
        nsuid: '70070000015106',
        title: 'It Takes Two',
        titleId: null,
        releaseYear: 2022,
      }),
      hit({
        nsuid: '70010000121107',
        title: 'It Takes Two',
        titleId: '0400d5302788c000',
        systems: ['Nintendo Switch 2'],
        releaseYear: 2026,
      }),
    ]);

    expect(await enrichGameFromNintendoEshop(game.id)).toEqual({
      status: 'ok',
      nsuid: '70070000015106',
      via: 'nome',
    });
  });

  it('nessun titolo uguale: not_found, e niente scritto', async () => {
    const game = await switchGame('Monster Train', 2020);
    mockedSearch.mockResolvedValue([hit({ title: 'Monster Train 2' })]);

    expect(await enrichGameFromNintendoEshop(game.id)).toEqual({
      status: 'not_found',
      reason: 'no_results',
    });
    expect((await sourceRow(game.id))?.externalId).toBeNull();
  });

  it('è idempotente: il ripasso non cerca e lascia la riga com’è', async () => {
    const game = await switchGame();
    mockedSearch.mockResolvedValue([hit()]);
    await enrichGameFromNintendoEshop(game.id);
    mockedSearch.mockClear();

    const esito = await enrichGameFromNintendoEshop(game.id);

    expect(esito).toMatchObject({ status: 'ok', via: 'id' });
    expect(mockedSearch).not.toHaveBeenCalled();
    const rows = await db
      .select()
      .from(schema.gameSources)
      .where(eq(schema.gameSources.gameId, game.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      status: 'ok',
      externalId: '70010000033132',
    });
  });

  it('un nsuid già di un altro gioco non si scrive due volte', async () => {
    const primo = await switchGame();
    const secondo = await switchGame();
    mockedSearch.mockResolvedValue([hit()]);
    await enrichGameFromNintendoEshop(primo.id);

    const esito = await enrichGameFromNintendoEshop(secondo.id);

    expect(esito).toEqual({ status: 'not_found', reason: 'taken' });
    expect(await sourceRow(secondo.id)).toMatchObject({
      status: 'not_found',
      reason: 'taken',
      externalId: null,
    });
    expect((await sourceRow(primo.id))?.externalId).toBe('70010000033132');
  });

  it("l'id scritto da un admin si tiene senza cercare", async () => {
    const game = await switchGame();
    await setSource({
      gameId: game.id,
      source: 'nintendo_eshop',
      status: 'pending',
      externalId: '70010000099999',
      manual: true,
    });

    expect(await enrichGameFromNintendoEshop(game.id)).toMatchObject({
      status: 'ok',
      nsuid: '70010000099999',
    });
    expect(mockedSearch).not.toHaveBeenCalled();
  });

  it('un gioco non Switch non si tocca', async () => {
    const game = await createGame({ name: 'Hades' });

    expect(await enrichGameFromNintendoEshop(game.id)).toMatchObject({
      status: 'skipped',
    });
    expect(await sourceRow(game.id)).toBeUndefined();
  });
});

describe('la spazzata di nintendo_eshop', () => {
  it('prende solo i giochi Switch', async () => {
    const sw = await switchGame();
    await createGame({ name: 'Solo PC' });

    const dovuti = await findGamesNeedingSource('nintendo_eshop');

    expect(dovuti.map((row) => row.id)).toEqual([sw.id]);
  });
});
