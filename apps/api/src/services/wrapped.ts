import { randomBytes } from 'node:crypto';

import type { Wrapped } from '@repo/contracts';
import { db, schema } from '@repo/db';
import { and, eq, sql } from '@repo/db/orm';

/**
 * Lo storico datato delle ore parte l'11/12/2026: per gli anni prima i «giochi
 * giocati» sono quelli la cui ultima partita cade nell'anno, con le ore
 * totali, e la pagina lo dice (`basis: 'touched'`).
 */
const FIRST_HISTORY_YEAR = 2027;
/** Il giorno da cui esiste lo storico degli stati (migration 0074). */
const STATUS_HISTORY_START = '2026-12-11';

/**
 * Il Wrapped di un anno, calcolato adesso. I giochi nascosti non ci sono: sono
 * una preferenza di vista, ed escono anche dalla pagina condivisa.
 *
 * La piattaforma di un gioco è quella della sua copia con più ore: lo storico a
 * mano non dice su quale copia si è giocato, e spartire le ore fra copie
 * inventerebbe un dato.
 */
export async function buildWrapped(
  userId: string,
  year: number,
): Promise<Omit<Wrapped, 'name'>> {
  const from = `${year}-01-01`;
  const to = `${year + 1}-01-01`;
  const basis = year < FIRST_HISTORY_YEAR ? 'touched' : 'history';

  const played =
    basis === 'history'
      ? sql`
        select b.id as backlog_id, b.game_id, sum(pe.minutes)::int as minutes
        from backlog b
        join play_entries pe on pe.backlog_id = b.id
        where b.user_id = ${userId} and b.hidden_at is null
          and pe.day >= ${from} and pe.day < ${to}
        group by b.id
        having sum(pe.minutes) > 0`
      : sql`
        select b.id as backlog_id, b.game_id,
          (select coalesce(sum(pe.minutes), 0)::int from play_entries pe
            where pe.backlog_id = b.id) as minutes
        from backlog b
        where b.user_id = ${userId} and b.hidden_at is null
          and greatest(
            b.last_played_at,
            (select max(o.last_played_at) from ownerships o where o.backlog_id = b.id)
          ) >= ${from}::timestamp
          and greatest(
            b.last_played_at,
            (select max(o.last_played_at) from ownerships o where o.backlog_id = b.id)
          ) < ${to}::timestamp`;

  const [totals, topGames, platforms, genres, covers] = await Promise.all([
    db.execute<{ games: number; minutes: number }>(sql`
      with played as (${played})
      select count(*)::int as games, coalesce(sum(minutes), 0)::int as minutes
      from played`),
    db.execute<{
      id: string;
      slug: string;
      name: string;
      cover_image_id: string | null;
      artwork_image_id: string | null;
      minutes: number;
    }>(sql`
      with played as (${played})
      select g.id, g.slug, g.name, g.cover_image_id,
        coalesce(g.artwork_image_ids[1], g.screenshot_image_ids[1]) as artwork_image_id,
        p.minutes
      from played p join games g on g.id = p.game_id
      where p.minutes > 0
      order by p.minutes desc, g.name
      limit 5`),
    db.execute<{
      slug: string;
      name: string;
      minutes: number;
      covers: string[];
    }>(sql`
      with played as (${played}),
      by_platform as (
        select p.game_id, p.minutes, (
          select o.platform_slug from ownerships o
          where o.backlog_id = p.backlog_id
          order by o.playtime_minutes desc nulls last, o.created_at
          limit 1
        ) as slug
        from played p
        where p.minutes > 0
      )
      select pl.slug, pl.name, sum(bp.minutes)::int as minutes,
        coalesce((array_agg(g.cover_image_id order by bp.minutes desc, g.name)
          filter (where g.cover_image_id is not null))[1:8], '{}') as covers
      from by_platform bp
        join platforms pl on pl.slug = bp.slug
        join games g on g.id = bp.game_id
      group by pl.slug, pl.name
      order by minutes desc, pl.name
      limit 5`),
    db.execute<{
      id: number;
      igdbId: number;
      name: string;
      minutes: number;
    }>(sql`
      with played as (${played})
      select ia.id, ia.igdb_id as "igdbId", ia.name, sum(p.minutes)::int as minutes
      from played p
      join game_attributes ga on ga.game_id = p.game_id
      join igdb_attributes ia on ia.id = ga.attribute_id and ia.kind = 'genre'
      where p.minutes > 0
      group by ia.id, ia.igdb_id, ia.name
      order by minutes desc, ia.name
      limit 5`),
    db.execute<{ cover_image_id: string }>(sql`
      with played as (${played})
      select g.cover_image_id
      from played p join games g on g.id = p.game_id
      where g.cover_image_id is not null
      order by p.minutes desc, g.name
      limit 24`),
  ]);

  // Aggiunti nell'anno, ma solo con una data vera: una copia con la data
  // d'acquisto, un'aggiunta a mano (nessuna copia di un negozio) o una data
  // corretta dall'utente. Il primo import di una libreria senza date
  // metterebbe nell'anno tutti i giochi di sempre.
  const added = await db.execute<{
    id: string;
    slug: string;
    name: string;
    cover_image_id: string | null;
    total: number;
  }>(sql`
    select g.id, g.slug, g.name, g.cover_image_id, count(*) over ()::int as total
    from backlog b join games g on g.id = b.game_id
    where b.user_id = ${userId} and b.hidden_at is null
      and b.added_at >= ${from}::timestamp and b.added_at < ${to}::timestamp
      and (
        exists (select 1 from ownerships o
          where o.backlog_id = b.id and o.acquired_at is not null)
        or not exists (select 1 from ownerships o
          where o.backlog_id = b.id and o.store is not null)
        or b.added_at <> b.created_at
      )
    order by b.added_at desc, g.name
    limit 24`);

  // Le copertine della pila di adesso, per lo sfondo: mescolate, ma sempre
  // allo stesso modo, o il link condiviso cambierebbe a ogni apertura.
  const pileCovers = await db.execute<{ cover_image_id: string }>(sql`
    select g.cover_image_id
    from backlog b join games g on g.id = b.game_id
    where b.user_id = ${userId} and b.hidden_at is null
      and b.status = 'backlog' and g.cover_image_id is not null
    order by md5(b.id::text)
    limit 24`);

  // I passaggi di stato dell'anno, senza le nascite delle righe: un gioco
  // importato già «giocato» non è stato finito quest'anno.
  const [pile] = await db.execute<{ finished: number; dropped: number }>(sql`
    select
      count(distinct c.backlog_id) filter (
        where c.to_status in ('played', 'completed'))::int as finished,
      count(distinct c.backlog_id) filter (where c.to_status = 'dropped')::int
        as dropped
    from backlog_status_changes c join backlog b on b.id = c.backlog_id
    where b.user_id = ${userId} and b.hidden_at is null
      and c.from_status is not null
      and c.changed_at >= ${from}::timestamp and c.changed_at < ${to}::timestamp`);

  const addedCount = added[0]?.total ?? 0;
  return {
    year,
    basis,
    pileSince: STATUS_HISTORY_START.startsWith(`${year}-`)
      ? STATUS_HISTORY_START
      : null,
    playedGames: totals[0]?.games ?? 0,
    minutes: totals[0]?.minutes ?? 0,
    topGames: topGames.map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      coverImageId: row.cover_image_id,
      artworkImageId: row.artwork_image_id,
      minutes: row.minutes,
    })),
    platforms: [...platforms],
    added: {
      count: addedCount,
      games: added.map((row) => ({
        id: row.id,
        slug: row.slug,
        name: row.name,
        coverImageId: row.cover_image_id,
      })),
    },
    pile: {
      added: addedCount,
      finished: pile?.finished ?? 0,
      dropped: pile?.dropped ?? 0,
      covers: pileCovers.map((row) => row.cover_image_id),
    },
    genres: [...genres],
    covers: covers.map((row) => row.cover_image_id),
  };
}

export async function wrappedShareToken(userId: string, year: number) {
  const [row] = await db
    .select({ token: schema.wrappedShares.token })
    .from(schema.wrappedShares)
    .where(
      and(
        eq(schema.wrappedShares.userId, userId),
        eq(schema.wrappedShares.year, year),
      ),
    );
  return row?.token ?? null;
}

/**
 * Il link dell'anno: quello che c'è, o uno nuovo. Due richieste insieme non se
 * lo sovrascrivono: la seconda trova il vincolo unique e rilegge.
 */
export async function shareWrapped(userId: string, year: number) {
  // 128 bit: non si indovina, ed è l'unica cosa che protegge la pagina.
  const token = randomBytes(16).toString('base64url');
  await db
    .insert(schema.wrappedShares)
    .values({ userId, year, token })
    .onConflictDoNothing({
      target: [schema.wrappedShares.userId, schema.wrappedShares.year],
    });
  return (await wrappedShareToken(userId, year))!;
}

export async function unshareWrapped(userId: string, year: number) {
  await db
    .delete(schema.wrappedShares)
    .where(
      and(
        eq(schema.wrappedShares.userId, userId),
        eq(schema.wrappedShares.year, year),
      ),
    );
}

/** Il Wrapped di un link, col nome di chi l'ha condiviso. */
export async function openSharedWrapped(
  token: string,
): Promise<Wrapped | undefined> {
  const [row] = await db
    .select({
      userId: schema.wrappedShares.userId,
      year: schema.wrappedShares.year,
      name: schema.user.name,
    })
    .from(schema.wrappedShares)
    .innerJoin(schema.user, eq(schema.user.id, schema.wrappedShares.userId))
    .where(eq(schema.wrappedShares.token, token));
  if (!row) return undefined;
  return { ...(await buildWrapped(row.userId, row.year)), name: row.name };
}
