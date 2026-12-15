import { db, schema } from '@repo/db';
import { and, eq, inArray, sql } from '@repo/db/orm';

import {
  findNintendoByTitleIds,
  searchNintendoGames,
  type NintendoHit,
} from '../external/nintendo-eshop';
import { isUniqueViolation } from '../lib/pg-error';
import {
  findSourceExternalId,
  markSource,
  SWITCH_PLATFORM_IGDB_IDS,
} from './enrichment';
import { normalizeTitle } from './title-match';

// L'aggancio dell'nsuid di un gioco Switch, per il prezzo Nintendo
// (`plans/prezzi-console.md`). Non porta dati su `games`: l'nsuid sta in
// `game_sources.external_id`, e `games` è di tutti, quindi nel dubbio non si
// scrive.

// Switch `0100…`, Switch 2 `0400…`.
const TITLE_ID = /^0[14]00[0-9a-f]{12}$/i;
const SWITCH_SYSTEM = /^nintendo switch( 2)?$/i;

export type NintendoEshopOutcome =
  | { status: 'ok'; nsuid: string; via: 'id' | 'titleId' | 'nome' }
  | { status: 'skipped'; reason: string }
  | { status: 'not_found'; reason: string };

async function titleIds(gameId: string) {
  const rows = await db
    .select({ externalId: schema.externalIds.externalId })
    .from(schema.externalIds)
    .where(
      and(
        eq(schema.externalIds.gameId, gameId),
        eq(schema.externalIds.source, 'nintendo'),
      ),
    );
  return rows
    .map((row) => row.externalId.toLowerCase())
    .filter((id) => TITLE_ID.test(id));
}

/** La console che dicono i `titleId` delle copie, se è una sola. */
function consoleOf(ids: string[]) {
  if (ids.length && ids.every((id) => id.startsWith('0100')))
    return 'Nintendo Switch';
  if (ids.length && ids.every((id) => id.startsWith('0400')))
    return 'Nintendo Switch 2';
  return null;
}

/**
 * Il candidato per nome, se ce n'è uno solo: titolo normalizzato uguale, su
 * Switch o Switch 2, e uscito non prima dell'anno IGDB. L'anno IGDB è la prima
 * uscita su qualunque piattaforma e il porting su Switch arriva dopo, anche di
 * anni: per questo «non prima» e non «lo stesso». Un anno che manca da una
 * delle due parti non esclude.
 *
 * Fra più candidati decide la console delle copie, se il `titleId` la dice
 * (`copyConsole`): lo stesso gioco è spesso due prodotti, Switch e Switch 2, e nel
 * catalogo il prodotto Switch può non avere il `titleId` che lo aggancerebbe.
 */
export function pickByName(
  name: string,
  releaseYear: number | null,
  hits: NintendoHit[],
  copyConsole: 'Nintendo Switch' | 'Nintendo Switch 2' | null = null,
) {
  const wanted = normalizeTitle(name);
  const same = hits.filter(
    (hit) =>
      normalizeTitle(hit.title) === wanted &&
      hit.systems.some((system) => SWITCH_SYSTEM.test(system)),
  );
  const inTime = same.filter(
    (hit) =>
      releaseYear === null ||
      hit.releaseYear === null ||
      hit.releaseYear >= releaseYear,
  );
  const nsuids = [...new Set(inTime.map((hit) => hit.nsuid))];
  if (nsuids.length === 1) return { status: 'ok' as const, nsuid: nsuids[0]! };
  const onConsole = [
    ...new Set(
      inTime
        .filter((hit) =>
          hit.systems.some(
            (system) => system.toLowerCase() === copyConsole?.toLowerCase(),
          ),
        )
        .map((hit) => hit.nsuid),
    ),
  ];
  if (onConsole.length === 1)
    return { status: 'ok' as const, nsuid: onConsole[0]! };
  if (nsuids.length > 1)
    return {
      status: 'ambiguous' as const,
      error: `più giochi Switch "${name}": ${inTime.map((hit) => `${hit.nsuid} (${hit.releaseYear ?? '?'})`).join('; ')}`,
    };
  if (same.length > 0)
    return {
      status: 'year_mismatch' as const,
      error: `"${name}" su Switch esce prima del ${releaseYear}: ${same.map((hit) => `${hit.nsuid} (${hit.releaseYear})`).join('; ')}`,
    };
  return {
    status: 'no_results' as const,
    error:
      `nessun gioco Switch "${name}" su Nintendo` +
      (hits.length
        ? `: ${hits
            .slice(0, 3)
            .map((hit) => hit.title)
            .join('; ')}`
        : ''),
  };
}

function saveNsuid(gameId: string, nsuid: string) {
  return markSource({
    gameId,
    source: 'nintendo_eshop',
    status: 'ok',
    error: null,
    externalId: nsuid,
  });
}

/**
 * L'nsuid che porta la wishlist del negozio è l'aggancio, senza ricerca: vale
 * anche per i giochi che per nome non si trovano. Non tocca un aggancio già
 * riuscito né uno scritto da un admin, e salta un nsuid che ha già un altro
 * gioco.
 */
export async function saveWishlistNsuids(
  pairs: { gameId: string; nsuid: string }[],
) {
  const byGame = new Map<string, string>();
  for (const { gameId, nsuid } of pairs)
    if (!byGame.has(gameId)) byGame.set(gameId, nsuid);
  if (!byGame.size) return;

  const settled = await db
    .select({ gameId: schema.gameSources.gameId })
    .from(schema.gameSources)
    .where(
      and(
        inArray(schema.gameSources.gameId, [...byGame.keys()]),
        eq(schema.gameSources.source, 'nintendo_eshop'),
        sql`(${schema.gameSources.status} = 'ok' or ${schema.gameSources.manual})`,
      ),
    );
  for (const { gameId } of settled) byGame.delete(gameId);

  for (const [gameId, nsuid] of byGame) {
    try {
      await saveNsuid(gameId, nsuid);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }
}

async function resolve(game: {
  id: string;
  name: string;
  firstReleaseDate: Date | null;
}): Promise<NintendoEshopOutcome> {
  // Un nsuid non cambia: trovato una volta, il ripasso non chiede niente.
  const known = await findSourceExternalId(game.id, 'nintendo_eshop');
  if (known) {
    await saveNsuid(game.id, known);
    return { status: 'ok', nsuid: known, via: 'id' };
  }

  const ids = await titleIds(game.id);
  if (ids.length) {
    const nsuids = [
      ...new Set((await findNintendoByTitleIds(ids)).map((hit) => hit.nsuid)),
    ];
    if (nsuids.length === 1) {
      await saveNsuid(game.id, nsuids[0]!);
      return { status: 'ok', nsuid: nsuids[0]!, via: 'titleId' };
    }
  }

  const picked = pickByName(
    game.name,
    game.firstReleaseDate?.getUTCFullYear() ?? null,
    await searchNintendoGames(game.name),
    consoleOf(ids),
  );
  if (picked.status === 'ok') {
    await saveNsuid(game.id, picked.nsuid);
    return { status: 'ok', nsuid: picked.nsuid, via: 'nome' };
  }

  await markSource({
    gameId: game.id,
    source: 'nintendo_eshop',
    status: 'not_found',
    reason: picked.status,
    error: picked.error.slice(0, 500),
    externalId: null,
  });
  return { status: 'not_found', reason: picked.status };
}

export async function enrichGameFromNintendoEshop(
  gameId: string,
): Promise<NintendoEshopOutcome> {
  const game = await db.query.games.findFirst({
    columns: {
      id: true,
      name: true,
      firstReleaseDate: true,
      platformIgdbIds: true,
    },
    where: eq(schema.games.id, gameId),
  });
  if (!game) return { status: 'skipped', reason: 'gioco inesistente' };
  if (
    !game.platformIgdbIds?.some((id) => SWITCH_PLATFORM_IGDB_IDS.includes(id))
  )
    return { status: 'skipped', reason: 'non è su Switch' };

  try {
    return await resolve(game);
  } catch (error) {
    if (isUniqueViolation(error)) {
      // Due nostri giochi non possono avere lo stesso nsuid: il match è
      // sbagliato, e la spazzata non deve tornarci ogni giorno.
      await markSource({
        gameId,
        source: 'nintendo_eshop',
        status: 'not_found',
        reason: 'taken',
        error: "l'nsuid trovato è già agganciato a un altro gioco",
        externalId: null,
      });
      return { status: 'not_found', reason: 'taken' };
    }
    const message = error instanceof Error ? error.message : String(error);
    await markSource({
      gameId,
      source: 'nintendo_eshop',
      status: 'failed',
      error: message.slice(0, 500),
    });
    throw error;
  }
}
