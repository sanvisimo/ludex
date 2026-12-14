import { db, schema } from '@repo/db';
import { and, eq } from '@repo/db/orm';
import { describe, expect, it } from 'vitest';

import { ago, createGame, setSource } from '../../test/factories';
import {
  findGamesNeedingSource,
  isSourceDue,
  reopenSourcesForNewExternalIds,
} from './enrichment';

describe('findGamesNeedingSource', () => {
  // I casi che decidono cosa la spazzata riaccoda. Il predicato è l'unico punto
  // in cui "il dato è vecchio" e "il tentativo è fallito" si incontrano, e
  // sbagliarlo non rompe niente in modo visibile: la coda resta solo zitta.
  const casi = [
    { nome: 'mai tentato', source: null, atteso: true },
    {
      nome: 'sincronizzato di recente',
      source: {
        status: 'ok' as const,
        syncedAt: ago.days(5),
        attemptedAt: ago.days(5),
      },
      atteso: false,
    },
    {
      nome: 'sincronizzato oltre la soglia di freschezza',
      source: {
        status: 'ok' as const,
        syncedAt: ago.days(40),
        attemptedAt: ago.days(40),
      },
      atteso: true,
    },
    {
      nome: 'fallito poco fa',
      source: { status: 'failed' as const, attemptedAt: ago.hours(1) },
      atteso: false,
    },
    {
      nome: 'fallito da più di un giorno',
      source: { status: 'failed' as const, attemptedAt: ago.hours(30) },
      atteso: true,
    },
    {
      // La riapertura per evento: un `not_found` arrivato dopo un vecchio `ok`
      // si porta dietro la data di quel successo, e se contasse quella la fonte
      // riaperta aspetterebbe la soglia di freschezza invece di ripartire.
      nome: 'riaperto, anche se il vecchio synced_at è fresco',
      source: {
        status: 'pending' as const,
        syncedAt: ago.days(5),
        attemptedAt: null,
      },
      atteso: true,
    },
    {
      nome: 'not_found, anche vecchissimo',
      source: { status: 'not_found' as const, attemptedAt: ago.days(40) },
      atteso: false,
    },
  ];

  for (const caso of casi) {
    it(`${caso.atteso ? 'prende' : 'salta'} un gioco ${caso.nome}`, async () => {
      const game = await createGame();
      if (caso.source) await setSource({ gameId: game.id, ...caso.source });

      const trovati = await findGamesNeedingSource('igdb');

      expect(trovati.map((row) => row.id)).toEqual(
        caso.atteso ? [game.id] : [],
      );
    });
  }

  it('mette davanti i mai sincronizzati, poi dal più vecchio', async () => {
    const recente = await createGame();
    await setSource({
      gameId: recente.id,
      status: 'ok',
      syncedAt: ago.days(31),
    });
    const vecchio = await createGame();
    await setSource({
      gameId: vecchio.id,
      status: 'ok',
      syncedAt: ago.days(90),
    });
    const mai = await createGame();

    const trovati = await findGamesNeedingSource('igdb');

    // Senza ordinamento, con più candidati del limite le stesse righe possono
    // ripresentarsi a ogni giro e lasciarne altre a digiuno per sempre.
    expect(trovati.map((row) => row.id)).toEqual([
      mai.id,
      vecchio.id,
      recente.id,
    ]);
  });

  it('rispetta il limite', async () => {
    await createGame();
    await createGame();
    await expect(findGamesNeedingSource('igdb', 1)).resolves.toHaveLength(1);
  });

  it('salta un gioco non risolto, che non ha nulla da chiedere a IGDB', async () => {
    await createGame({ igdbId: null });
    await expect(findGamesNeedingSource('igdb')).resolves.toEqual([]);
  });

  it('con onlyLinked prende solo chi sulla fonte ha già un id', async () => {
    // Dopo un import OpenCritic parte solo sui giochi agganciati: uno senza id
    // costerebbe una ricerca, e quelle restano della spazzata.
    const agganciato = await createGame();
    const daCercare = await createGame();
    for (const game of [agganciato, daCercare])
      await setSource({ gameId: game.id, status: 'ok', syncedAt: new Date() });
    await setSource({
      gameId: agganciato.id,
      source: 'opencritic',
      status: 'pending',
      externalId: '4002',
    });

    await expect(
      findGamesNeedingSource('opencritic', 100, { onlyLinked: true }),
    ).resolves.toEqual([{ id: agganciato.id }]);
    // Senza, la spazzata li vede tutti e due.
    await expect(findGamesNeedingSource('opencritic')).resolves.toHaveLength(2);
  });
});

describe('findGamesNeedingSource, dipendenze fra fonti', () => {
  // HLTB si aggancia per nome e anno, e li ha solo dopo IGDB. Se il predicato
  // lasciasse passare un gioco non ancora arricchito, il match partirebbe dal
  // titolo digitato dall'utente e senza anno: esattamente le condizioni in cui
  // sbaglia.
  it('non prende per HLTB un gioco che IGDB non ha ancora arricchito', async () => {
    const game = await createGame();
    await expect(findGamesNeedingSource('hltb')).resolves.toEqual([]);

    await setSource({ gameId: game.id, status: 'ok', syncedAt: new Date() });

    await expect(findGamesNeedingSource('hltb')).resolves.toEqual([
      { id: game.id },
    ]);
  });

  it('non prende per HLTB un gioco su cui IGDB è fallito', async () => {
    const game = await createGame();
    await setSource({
      gameId: game.id,
      status: 'failed',
      attemptedAt: new Date(),
    });

    await expect(findGamesNeedingSource('hltb')).resolves.toEqual([]);
  });

  it('rispetta la soglia di freschezza di HLTB, che non è quella di IGDB', async () => {
    const game = await createGame();
    await setSource({ gameId: game.id, status: 'ok', syncedAt: new Date() });
    // Oltre i trenta giorni di IGDB, ben dentro i centottanta di HLTB.
    await setSource({
      gameId: game.id,
      source: 'hltb',
      status: 'ok',
      syncedAt: ago.days(60),
      attemptedAt: ago.days(60),
    });

    await expect(findGamesNeedingSource('hltb')).resolves.toEqual([]);

    await setSource({
      gameId: game.id,
      source: 'hltb',
      status: 'ok',
      syncedAt: ago.days(200),
      attemptedAt: ago.days(200),
    });

    await expect(findGamesNeedingSource('hltb')).resolves.toEqual([
      { id: game.id },
    ]);
  });
});

describe('findGamesNeedingSource, giochi appena usciti', () => {
  // Il caso vero: un gioco letto nei giorni dell'uscita, quando le fonti non
  // avevano ancora voto né durata. Con le soglie normali restava vuoto per mesi.
  async function giocoConFonte(values: {
    firstReleaseDate: Date | null;
    status: 'ok' | 'not_found';
    attemptedAt: Date;
  }) {
    const game = await createGame({
      firstReleaseDate: values.firstReleaseDate,
    });
    // IGDB fresco: HLTB parte solo su un gioco che IGDB ha già arricchito.
    await setSource({ gameId: game.id, status: 'ok', syncedAt: new Date() });
    await setSource({
      gameId: game.id,
      source: 'hltb',
      status: values.status,
      syncedAt: values.status === 'ok' ? values.attemptedAt : null,
      attemptedAt: values.attemptedAt,
      reason: values.status === 'not_found' ? 'no_results' : null,
    });
    return game;
  }

  const casi = [
    {
      nome: 'uscito da 20 giorni, letto 8 giorni fa',
      firstReleaseDate: ago.days(20),
      status: 'ok' as const,
      attemptedAt: ago.days(8),
      atteso: true,
    },
    {
      nome: 'uscito da 20 giorni, not_found 8 giorni fa',
      firstReleaseDate: ago.days(20),
      status: 'not_found' as const,
      attemptedAt: ago.days(8),
      atteso: true,
    },
    {
      nome: 'non ancora uscito, letto 8 giorni fa',
      firstReleaseDate: ago.days(-30),
      status: 'ok' as const,
      attemptedAt: ago.days(8),
      atteso: true,
    },
    {
      nome: 'uscito da 20 giorni, letto 3 giorni fa',
      firstReleaseDate: ago.days(20),
      status: 'ok' as const,
      attemptedAt: ago.days(3),
      atteso: false,
    },
    {
      nome: 'uscito da 2 anni, letto 8 giorni fa',
      firstReleaseDate: ago.days(730),
      status: 'ok' as const,
      attemptedAt: ago.days(8),
      atteso: false,
    },
    {
      nome: 'uscito da 2 anni, not_found 8 giorni fa',
      firstReleaseDate: ago.days(730),
      status: 'not_found' as const,
      attemptedAt: ago.days(8),
      atteso: false,
    },
    {
      nome: 'senza data di uscita, letto 8 giorni fa',
      firstReleaseDate: null,
      status: 'ok' as const,
      attemptedAt: ago.days(8),
      atteso: false,
    },
  ];

  for (const caso of casi) {
    it(`${caso.atteso ? 'prende' : 'salta'} un gioco ${caso.nome}`, async () => {
      const game = await giocoConFonte(caso);

      await expect(findGamesNeedingSource('hltb')).resolves.toEqual(
        caso.atteso ? [{ id: game.id }] : [],
      );
    });
  }
});

describe('isSourceDue', () => {
  it('risponde con lo stesso predicato della spazzata', async () => {
    const igdbOk = await createGame();
    await setSource({ gameId: igdbOk.id, status: 'ok', syncedAt: ago.days(1) });
    const fresco = await createGame();
    await setSource({ gameId: fresco.id, status: 'ok', syncedAt: ago.days(1) });
    await setSource({
      gameId: fresco.id,
      source: 'hltb',
      status: 'ok',
      syncedAt: ago.days(1),
      attemptedAt: ago.days(1),
    });

    expect(await isSourceDue('hltb', igdbOk.id)).toBe(true);
    expect(await isSourceDue('hltb', fresco.id)).toBe(false);
  });
});

describe('reopenSourcesForNewExternalIds', () => {
  const rowOf = (
    gameId: string,
    source: 'hltb' | 'metacritic' | 'opencritic',
  ) =>
    db.query.gameSources.findFirst({
      where: and(
        eq(schema.gameSources.gameId, gameId),
        eq(schema.gameSources.source, source),
      ),
    });

  it('un appid Steam riapre solo i not_found di HLTB e Metacritic', async () => {
    const game = await createGame();
    await setSource({
      gameId: game.id,
      source: 'hltb',
      status: 'not_found',
      attemptedAt: ago.days(2),
    });
    await setSource({
      gameId: game.id,
      source: 'metacritic',
      status: 'ok',
      syncedAt: ago.days(2),
      attemptedAt: ago.days(2),
    });
    await setSource({
      gameId: game.id,
      source: 'opencritic',
      status: 'not_found',
      attemptedAt: ago.days(2),
    });

    const riaperte = await reopenSourcesForNewExternalIds([
      { gameId: game.id, source: 'steam' },
    ]);

    expect(riaperte).toEqual([{ gameId: game.id, source: 'hltb' }]);
    expect(await rowOf(game.id, 'hltb')).toMatchObject({
      status: 'pending',
      attemptedAt: null,
      error: null,
    });
    // Un `ok` non è un conto aperto: resta com'è fino alla sua soglia.
    expect(await rowOf(game.id, 'metacritic')).toMatchObject({ status: 'ok' });
    expect(await rowOf(game.id, 'opencritic')).toMatchObject({
      status: 'not_found',
    });
  });

  it('un id di un negozio su cui nessuna fonte verifica non riapre niente', async () => {
    const game = await createGame();
    await setSource({
      gameId: game.id,
      source: 'hltb',
      status: 'not_found',
      attemptedAt: ago.days(2),
    });

    const riaperte = await reopenSourcesForNewExternalIds([
      { gameId: game.id, source: 'gog' },
    ]);

    expect(riaperte).toEqual([]);
    expect(await rowOf(game.id, 'hltb')).toMatchObject({ status: 'not_found' });
  });

  it('un titleId Nintendo riapre il not_found di nintendo_eshop', async () => {
    const game = await createGame();
    await setSource({
      gameId: game.id,
      source: 'nintendo_eshop',
      status: 'not_found',
      reason: 'no_results',
      attemptedAt: ago.days(2),
    });

    const riaperte = await reopenSourcesForNewExternalIds([
      { gameId: game.id, source: 'nintendo' },
    ]);

    expect(riaperte).toEqual([{ gameId: game.id, source: 'nintendo_eshop' }]);
  });
});
