import { db, schema } from '@repo/db';
import { and, eq, notInArray, sql } from '@repo/db/orm';

import type { IgdbSeries } from '../external/igdb';

/**
 * Allinea i giochi di ogni serie a ciò che dice IGDB. La serie deve già stare in
 * `igdb_attributes`: una che non c'è si salta.
 *
 * Due giochi della stessa serie si arricchiscono spesso insieme, e scrivono le
 * stesse righe: per questo è un upsert in ordine di id, e non cancella e
 * riscrivi, che fra due transazioni darebbe un conflitto di chiave.
 */
export async function saveSeriesGames(series: IgdbSeries[]) {
  for (const { igdbId, games } of series) {
    const [attribute] = await db
      .select({ id: schema.igdbAttributes.id })
      .from(schema.igdbAttributes)
      .where(
        and(
          eq(schema.igdbAttributes.kind, 'series'),
          eq(schema.igdbAttributes.igdbId, igdbId),
        ),
      );
    if (!attribute) continue;

    const rows = games
      .map((game) => ({ ...game, attributeId: attribute.id }))
      .sort((a, b) => a.igdbId - b.igdbId);

    await db.transaction(async (tx) => {
      if (rows.length > 0) {
        await tx
          .insert(schema.seriesGames)
          .values(rows)
          .onConflictDoUpdate({
            target: [schema.seriesGames.attributeId, schema.seriesGames.igdbId],
            set: {
              name: sql`excluded.name`,
              coverImageId: sql`excluded.cover_image_id`,
              firstReleaseDate: sql`excluded.first_release_date`,
              updatedAt: new Date(),
            },
          });
      }
      await tx.delete(schema.seriesGames).where(
        and(
          eq(schema.seriesGames.attributeId, attribute.id),
          notInArray(
            schema.seriesGames.igdbId,
            rows.map((row) => row.igdbId),
          ),
        ),
      );
    });
  }
}
