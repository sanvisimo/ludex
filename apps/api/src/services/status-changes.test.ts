import { db, schema } from '@repo/db';
import { asc, eq } from '@repo/db/orm';
import { beforeEach, describe, expect, it } from 'vitest';

import { createGame, createUser } from '../../test/factories';
import {
  addToBacklog,
  ensureBacklogEntries,
  setBacklogStatus,
  updateBacklogEntry,
} from './backlog';

async function cambi(backlogId: string) {
  return db
    .select({
      from: schema.backlogStatusChanges.fromStatus,
      to: schema.backlogStatusChanges.toStatus,
    })
    .from(schema.backlogStatusChanges)
    .where(eq(schema.backlogStatusChanges.backlogId, backlogId))
    .orderBy(asc(schema.backlogStatusChanges.changedAt));
}

describe('storico degli stati, scritto dal trigger', () => {
  let userId: string;
  let backlogId: string;

  beforeEach(async () => {
    userId = await createUser();
    const game = await createGame();
    backlogId = await addToBacklog({
      userId,
      gameId: game.id,
      status: 'backlog',
      ownerships: [{ platformSlug: 'pc_windows' }],
    });
  });

  it('la nascita della riga entra senza stato di prima', async () => {
    expect(await cambi(backlogId)).toEqual([{ from: null, to: 'backlog' }]);
  });

  it('un cambio vero entra, uno stato riscritto uguale no', async () => {
    await setBacklogStatus(userId, backlogId, 'playing');
    await setBacklogStatus(userId, backlogId, 'playing');
    await updateBacklogEntry(userId, { id: backlogId, status: 'completed' });
    await updateBacklogEntry(userId, { id: backlogId, notes: 'finito' });

    expect(await cambi(backlogId)).toEqual([
      { from: null, to: 'backlog' },
      { from: 'backlog', to: 'playing' },
      { from: 'playing', to: 'completed' },
    ]);
  });

  it("lo stato alla nascita dell'import da CSV", async () => {
    const game = await createGame();
    const { byGameId } = await ensureBacklogEntries(
      userId,
      [game.id],
      new Map([[game.id, 'played' as const]]),
    );

    expect(await cambi(byGameId.get(game.id)!)).toEqual([
      { from: null, to: 'played' },
    ]);
  });
});
