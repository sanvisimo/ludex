import { db, schema } from '@repo/db';
import { asc, eq } from '@repo/db/orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createGame, createUser } from '../../test/factories';
import {
  addToBacklog,
  ensureOwnerships,
  findEntryById,
  updateBacklogEntry,
} from './backlog';

async function storico(backlogId: string) {
  return db
    .select({
      day: schema.playEntries.day,
      minutes: schema.playEntries.minutes,
      source: schema.playEntries.source,
    })
    .from(schema.playEntries)
    .where(eq(schema.playEntries.backlogId, backlogId))
    .orderBy(asc(schema.playEntries.createdAt));
}

describe('storico del tempo di gioco dagli import', () => {
  let backlogId: string;

  const importa = (playtimeMinutes: number | null, lastPlayedAt?: Date) =>
    ensureOwnerships([
      {
        backlogId,
        platformSlug: 'pc_windows',
        store: 'steam',
        playtimeMinutes,
        lastPlayedAt: lastPlayedAt ?? null,
      },
    ]);

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-11T10:00:00Z'));
    const userId = await createUser();
    const game = await createGame();
    backlogId = await addToBacklog({
      userId,
      gameId: game.id,
      status: 'backlog',
      // Scritta a mano e senza ore: il primo import la adotta, e le sue ore
      // entrano come un totale nuovo.
      ownerships: [{ platformSlug: 'pc_windows' }],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('il primo totale entra senza giorno', async () => {
    await importa(600);
    expect(await storico(backlogId)).toEqual([
      { day: null, minutes: 600, source: 'store' },
    ]);
  });

  it('un import ripetuto senza partite non scrive niente', async () => {
    await importa(600);
    await importa(600);
    await importa(null);
    expect(await storico(backlogId)).toHaveLength(1);
  });

  it("le ore nuove vanno nel giorno dell'ultima partita, se si è spostata", async () => {
    await importa(600, new Date('2026-11-01T20:00:00Z'));
    await importa(690, new Date('2026-12-09T21:30:00Z'));
    expect(await storico(backlogId)).toEqual([
      { day: null, minutes: 600, source: 'store' },
      { day: '2026-12-09', minutes: 90, source: 'store' },
    ]);
  });

  it("senza un'ultima partita nuova le ore nuove vanno a oggi", async () => {
    const ferma = new Date('2026-11-01T20:00:00Z');
    await importa(600, ferma);
    await importa(630, ferma);
    expect((await storico(backlogId))[1]).toEqual({
      day: '2026-12-11',
      minutes: 30,
      source: 'store',
    });
  });

  it('un totale sceso non toglie ore', async () => {
    await importa(600);
    await importa(500);
    expect(await storico(backlogId)).toHaveLength(1);
  });

  it("una correzione a mano dello storico resta dopo l'import", async () => {
    await importa(600);
    await db
      .update(schema.playEntries)
      .set({ minutes: 120 })
      .where(eq(schema.playEntries.backlogId, backlogId));
    await importa(660);

    const righe = await storico(backlogId);
    expect(righe.map((riga) => riga.minutes)).toEqual([120, 60]);
  });

  it('una copia senza ore non scrive niente', async () => {
    await importa(null);
    await importa(0);
    expect(await storico(backlogId)).toEqual([]);
  });
});

describe('i totali corretti dal dialogo «Modifica»', () => {
  let userId: string;
  let backlogId: string;

  const righeAMano = () =>
    db
      .select({
        day: schema.playEntries.day,
        minutes: schema.playEntries.minutes,
        sessions: schema.playEntries.sessions,
      })
      .from(schema.playEntries)
      .where(eq(schema.playEntries.source, 'manual'))
      .orderBy(asc(schema.playEntries.createdAt));

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-11T10:00:00Z'));
    userId = await createUser();
    const game = await createGame();
    backlogId = await addToBacklog({
      userId,
      gameId: game.id,
      status: 'playing',
      ownerships: [{ platformSlug: 'pc_windows' }],
    });
    await ensureOwnerships([
      {
        backlogId,
        platformSlug: 'pc_windows',
        store: 'steam',
        playtimeMinutes: 600,
      },
    ]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("la differenza entra nel giorno di «Giocato l'ultima volta»", async () => {
    const ultima = new Date('2026-12-05T00:00:00Z');
    await updateBacklogEntry(userId, {
      id: backlogId,
      playedMinutes: 660,
      playSessions: 3,
      lastPlayedAt: ultima,
    });

    expect(await righeAMano()).toEqual([
      { day: '2026-12-05', minutes: 60, sessions: 3 },
    ]);
    expect(await findEntryById(userId, backlogId)).toMatchObject({
      playedMinutes: 660,
      playSessions: 3,
      lastPlayedAt: ultima,
    });
  });

  it('abbassare il tempo scrive una riga negativa, oggi se manca la data', async () => {
    await updateBacklogEntry(userId, { id: backlogId, playedMinutes: 500 });

    expect(await righeAMano()).toEqual([
      { day: '2026-12-11', minutes: -100, sessions: 0 },
    ]);
    expect((await findEntryById(userId, backlogId))!.playedMinutes).toBe(500);
  });

  it('totali uguali, o non mandati, non scrivono niente', async () => {
    await updateBacklogEntry(userId, {
      id: backlogId,
      playedMinutes: 600,
      playSessions: 0,
    });
    await updateBacklogEntry(userId, { id: backlogId, notes: 'bello' });

    expect(await righeAMano()).toEqual([]);
  });
});
