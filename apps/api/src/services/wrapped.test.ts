import { db, schema } from '@repo/db';
import { eq } from '@repo/db/orm';
import { beforeEach, describe, expect, it } from 'vitest';

import { createGame, createUser } from '../../test/factories';
import { addToBacklog, ensureOwnerships } from './backlog';
import {
  buildWrapped,
  openSharedWrapped,
  shareWrapped,
  unshareWrapped,
} from './wrapped';

async function gioco(
  userId: string,
  name: string,
  platformSlug = 'pc_windows',
) {
  const game = await createGame({ name });
  const backlogId = await addToBacklog({
    userId,
    gameId: game.id,
    status: 'playing',
    ownerships: [{ platformSlug }],
  });
  return { gameId: game.id, backlogId };
}

function ore(backlogId: string, day: string | null, minutes: number) {
  return db
    .insert(schema.playEntries)
    .values({ backlogId, day, minutes, source: 'manual' });
}

describe('il Wrapped di un anno con lo storico', () => {
  let userId: string;

  beforeEach(async () => {
    userId = await createUser();
  });

  it("conta solo le ore datate nell'anno, e il più giocato viene primo", async () => {
    const a = await gioco(userId, 'Alfa');
    const b = await gioco(userId, 'Beta', 'nintendo_switch');
    await ore(a.backlogId, null, 6000);
    await ore(a.backlogId, '2027-03-01', 120);
    await ore(b.backlogId, '2027-05-01', 300);
    await ore(b.backlogId, '2028-01-01', 999);

    const w = await buildWrapped(userId, 2027);

    expect(w.basis).toBe('history');
    expect(w.pileSince).toBeNull();
    expect(w.playedGames).toBe(2);
    expect(w.minutes).toBe(420);
    expect(w.topGames.map((g) => [g.name, g.minutes])).toEqual([
      ['Beta', 300],
      ['Alfa', 120],
    ]);
    expect(w.platforms.map((p) => [p.slug, p.minutes])).toEqual([
      ['nintendo_switch', 300],
      ['pc_windows', 120],
    ]);
  });

  it('i giochi nascosti non ci sono', async () => {
    const a = await gioco(userId, 'Alfa');
    await ore(a.backlogId, '2027-03-01', 120);
    await db
      .update(schema.backlog)
      .set({ hiddenAt: new Date() })
      .where(eq(schema.backlog.id, a.backlogId));

    expect((await buildWrapped(userId, 2027)).playedGames).toBe(0);
  });
});

describe('il 2026, senza storico datato', () => {
  it("prende i giochi con l'ultima partita nell'anno, con le ore totali", async () => {
    const userId = await createUser();
    const a = await gioco(userId, 'Alfa');
    const b = await gioco(userId, 'Beta');
    await ensureOwnerships([
      {
        backlogId: a.backlogId,
        platformSlug: 'pc_windows',
        store: 'steam',
        playtimeMinutes: 600,
        lastPlayedAt: new Date('2026-06-01T10:00:00Z'),
      },
      {
        backlogId: b.backlogId,
        platformSlug: 'pc_windows',
        store: 'steam',
        playtimeMinutes: 900,
        lastPlayedAt: new Date('2025-06-01T10:00:00Z'),
      },
    ]);

    const w = await buildWrapped(userId, 2026);

    expect(w.basis).toBe('touched');
    expect(w.pileSince).toBe('2026-12-11');
    expect(w.topGames.map((g) => [g.name, g.minutes])).toEqual([['Alfa', 600]]);
  });
});

describe('aggiunti e pila', () => {
  it("un import senza data d'acquisto non conta fra gli aggiunti", async () => {
    const userId = await createUser();
    const year = new Date().getFullYear();
    await gioco(userId, 'A mano');
    const importato = await gioco(userId, 'Importato');
    await ensureOwnerships([
      {
        backlogId: importato.backlogId,
        platformSlug: 'pc_windows',
        store: 'steam',
      },
    ]);
    const w = await buildWrapped(userId, year);

    expect(w.added.games.map((g) => g.name)).toEqual(['A mano']);
    expect(w.pile.added).toBe(1);
  });

  it('conta i finiti e gli abbandonati, non le nascite', async () => {
    const userId = await createUser();
    const year = new Date().getFullYear();
    const a = await gioco(userId, 'Alfa');
    const b = await gioco(userId, 'Beta');
    await db
      .update(schema.backlog)
      .set({ status: 'completed' })
      .where(eq(schema.backlog.id, a.backlogId));
    await db
      .update(schema.backlog)
      .set({ status: 'dropped' })
      .where(eq(schema.backlog.id, b.backlogId));

    const { pile } = await buildWrapped(userId, year);
    expect(pile.finished).toBe(1);
    expect(pile.dropped).toBe(1);
  });

  it('le copertine della pila sono i giochi da giocare, non nascosti', async () => {
    const userId = await createUser();
    const year = new Date().getFullYear();
    const giochi = {
      daGiocare: await gioco(userId, 'Da giocare'),
      inCorso: await gioco(userId, 'In corso'),
      nascosto: await gioco(userId, 'Nascosto'),
    };
    for (const [name, { gameId }] of Object.entries(giochi)) {
      await db
        .update(schema.games)
        .set({ coverImageId: `cover-${name}` })
        .where(eq(schema.games.id, gameId));
    }
    await db
      .update(schema.backlog)
      .set({ status: 'backlog' })
      .where(eq(schema.backlog.id, giochi.daGiocare.backlogId));
    await db
      .update(schema.backlog)
      .set({ status: 'backlog', hiddenAt: new Date() })
      .where(eq(schema.backlog.id, giochi.nascosto.backlogId));

    const { pile } = await buildWrapped(userId, year);
    expect(pile.covers).toEqual(['cover-daGiocare']);
  });
});

describe('la condivisione', () => {
  it('un link per anno, col nome, e revocato non si apre più', async () => {
    const userId = await createUser();
    const token = await shareWrapped(userId, 2026);

    expect(await shareWrapped(userId, 2026)).toBe(token);
    const shared = await openSharedWrapped(token);
    expect(shared?.year).toBe(2026);
    expect(shared?.name).toMatch(/^Utente /);

    await unshareWrapped(userId, 2026);
    expect(await openSharedWrapped(token)).toBeUndefined();
  });
});
