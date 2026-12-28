import { db, schema } from '@repo/db';
import { and, eq, isNotNull, notExists, sql } from '@repo/db/orm';

import { fetchIgdbGameSeries, fetchIgdbSeries } from '../external/igdb';
import { upsertAttributes } from './igdb-enrichment';
import { saveSeriesGames } from './series-games';

/**
 * Aggiunge le serie ai giochi arricchiti prima che si chiedessero a IGDB.
 *
 * I candidati sono tutti i giochi senza una serie, e metà del catalogo su IGDB
 * non ne ha: a ogni lancio si richiedono anche quelli. Non c'è un segno di «già
 * chiesto» perché l'arnese serve una volta sola, e 500 giochi sono una
 * richiesta. Da lì in poi le serie le scrive l'enrichment.
 *
 * Poi riempie i giochi delle serie che non ne hanno ancora.
 */
export async function backfillGameSeries() {
  const candidates = await db
    .select({ id: schema.games.id, igdbId: schema.games.igdbId })
    .from(schema.games)
    .where(
      and(
        isNotNull(schema.games.igdbId),
        notExists(
          db
            .select({ one: sql`1` })
            .from(schema.gameAttributes)
            .innerJoin(
              schema.igdbAttributes,
              eq(schema.igdbAttributes.id, schema.gameAttributes.attributeId),
            )
            .where(
              and(
                eq(schema.gameAttributes.gameId, schema.games.id),
                eq(schema.igdbAttributes.kind, 'series'),
              ),
            ),
        ),
      ),
    );

  const series = await fetchIgdbGameSeries(
    candidates.map((row) => row.igdbId!),
  );

  let written = 0;
  for (const game of candidates) {
    const attributeIds = await upsertAttributes(series.get(game.igdbId!) ?? []);
    if (attributeIds.length === 0) continue;
    await db
      .insert(schema.gameAttributes)
      .values(
        attributeIds.map((attributeId) => ({ gameId: game.id, attributeId })),
      )
      .onConflictDoNothing();
    written++;
  }

  const empty = await db
    .select({ igdbId: schema.igdbAttributes.igdbId })
    .from(schema.igdbAttributes)
    .where(
      and(
        eq(schema.igdbAttributes.kind, 'series'),
        notExists(
          db
            .select({ one: sql`1` })
            .from(schema.seriesGames)
            .where(
              eq(schema.seriesGames.attributeId, schema.igdbAttributes.id),
            ),
        ),
      ),
    );
  const filled = await fetchIgdbSeries(empty.map((row) => row.igdbId));
  await saveSeriesGames(filled);

  return {
    candidates: candidates.length,
    found: series.size,
    written,
    seriesFilled: filled.filter((row) => row.games.length > 0).length,
  };
}
