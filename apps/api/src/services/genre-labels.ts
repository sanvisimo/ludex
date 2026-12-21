import { genreLabelValues, type GenreLabel } from '@repo/contracts/vocabulary';
import { db, schema } from '@repo/db';
import { and, eq, inArray, isNotNull, isNull, sql } from '@repo/db/orm';

import {
  fetchIgdbGenreSources,
  type IgdbGameMetadata,
  type IgdbGenreSources,
} from '../external/igdb';
import { fetchSteamAppTags } from '../external/steam';

type Rule = {
  /** Slug delle keyword IGDB. */
  keywords?: string[];
  /** Id dei generi IGDB. */
  genres?: number[];
  /** Id dei temi IGDB: Open world e Sandbox sono temi, non generi. */
  themes?: number[];
  /** Genere IGDB e prospettiva insieme: Shooter in prima persona è FPS. */
  genreWithPerspective?: { genre: number; perspective: number };
  /** Id delle modalità IGDB. */
  modes?: number[];
  /** Id dei tag di Steam (`IStoreService/GetTagList`). */
  steamTags?: number[];
};

const IGDB_SHOOTER = 5;
const IGDB_FIRST_PERSON = 1;
const IGDB_THIRD_PERSON = 2;

export const GENRE_RULES: Record<GenreLabel, Rule> = {
  metroidvania: { keywords: ['metroidvania'], steamTags: [1628] },
  soulslike: {
    keywords: ['soulslike', 'souls-like', 'soulsborne'],
    steamTags: [29482],
  },
  roguelike: {
    keywords: ['roguelike', 'roguelite', 'rogue-lite', 'rogue-like'],
    steamTags: [1716, 3959, 42804, 454187, 1091588],
  },
  deckbuilder: {
    keywords: ['deck-building', 'deckbuilding', 'deckbuilder'],
    steamTags: [32322, 1091588],
  },
  survival_horror: { keywords: ['survival-horror'], steamTags: [3978] },
  horror: {
    keywords: ['horror', 'psychological-horror'],
    themes: [19],
    steamTags: [1667, 1721],
  },
  sandbox: { keywords: ['sandbox'], themes: [33], steamTags: [3810] },
  life_sim: {
    keywords: ['farming', 'life-simulation'],
    steamTags: [87918, 4520, 10235],
  },
  survival: {
    keywords: ['survival'],
    themes: [21],
    steamTags: [1662, 1100689],
  },
  immersive_sim: { keywords: ['immersive-sim'], steamTags: [9204] },
  stealth: { keywords: ['stealth'], themes: [23], steamTags: [1687] },
  open_world: { keywords: ['open-world'], themes: [38], steamTags: [1695] },
  jrpg: { keywords: ['jrpg'], steamTags: [4434] },
  action_rpg: { keywords: ['action-rpg', 'arpg'], steamTags: [4231] },
  dungeon_crawler: {
    keywords: ['dungeon-crawling', 'dungeon-crawler'],
    steamTags: [1720],
  },
  rpg: { genres: [12], steamTags: [122] },
  fps: {
    genreWithPerspective: {
      genre: IGDB_SHOOTER,
      perspective: IGDB_FIRST_PERSON,
    },
    steamTags: [1663, 1023537, 5547],
  },
  tps: {
    genreWithPerspective: {
      genre: IGDB_SHOOTER,
      perspective: IGDB_THIRD_PERSON,
    },
    steamTags: [3814],
  },
  top_down_shooter: {
    keywords: ['twin-stick-shooter', 'top-down-shooter'],
    steamTags: [4637, 4758],
  },
  // Solo il tag di Steam: la keyword IGDB `action-adventure` sta anche su Mass
  // Effect 2 e Hollow Knight.
  action_adventure: { steamTags: [4106] },
  shmup: {
    keywords: ['shoot-em-up', 'shmup', 'bullet-hell'],
    steamTags: [4255, 4885],
  },
  platformer: { genres: [8], steamTags: [1625, 5379, 5395, 3877, 5537] },
  hack_and_slash: { genres: [25], steamTags: [1646, 4158] },
  fighting: { genres: [4], steamTags: [1743] },
  puzzle: { genres: [9], steamTags: [1664, 5537] },
  narrative_adventure: {
    genres: [2],
    keywords: ['walking-simulator', 'interactive-fiction', 'interactive-movie'],
    steamTags: [1698, 5900, 4486, 11014],
  },
  visual_novel: { genres: [34], steamTags: [3799] },
  turn_based_strategy: {
    genres: [16],
    themes: [41],
    steamTags: [1741, 1670, 4364],
  },
  real_time_strategy: { genres: [11], steamTags: [1676] },
  tactics: { genres: [24], steamTags: [14139, 21725] },
  management: {
    keywords: ['city-builder', 'management', 'tycoon'],
    themes: [28],
    steamTags: [4328, 12472, 220585],
  },
  simulation: { genres: [13], steamTags: [599] },
  racing: { genres: [10], steamTags: [699] },
  sports: { genres: [14], steamTags: [701] },
  rhythm: { genres: [7], steamTags: [1752] },
  card_board: { genres: [35], steamTags: [1666, 1770, 9271, 791774, 17389] },
  party: { keywords: ['party-game'], themes: [40], steamTags: [7178] },
  // Non il tag Massively Multiplayer (128): Steam lo dà anche a Fall Guys.
  mmo: { modes: [5], steamTags: [1754] },
  battle_royale: {
    modes: [6],
    keywords: ['battle-royale'],
    steamTags: [176981],
  },
  moba: { genres: [36], steamTags: [1718] },
};

/**
 * Quanti dei tag di Steam più votati contano. Più in basso stanno quelli che
 * pochi hanno messo: Hollow Knight ha Open World al diciassettesimo posto.
 */
export const STEAM_TOP_TAGS = 10;

/** Da dove viene un'etichetta: `keyword`, `igdb` o la posizione del tag Steam. */
export type GenreLabelSource = 'keyword' | 'igdb' | `steam#${number}`;

/**
 * Le etichette di un gioco, con la fonte che le ha accese.
 *
 * Se i tag di Steam ne accendono almeno una, contano solo quelli: misurati su
 * 2586 giochi (plans/generi-di-riferimento.md), generi e keyword IGDB accanto a
 * Steam aggiungono soprattutto rumore — Prey «puzzle», Mafia III «guida»,
 * Dark Souls II «metroidvania». Keyword e generi IGDB valgono per i giochi che
 * Steam non ha, cioè le console.
 */
export function genreLabelSources(
  igdb: IgdbGenreSources | undefined,
  steamTags: number[] | undefined,
  steamTop = STEAM_TOP_TAGS,
): Map<GenreLabel, GenreLabelSource[]> {
  const fromSteam = new Map<GenreLabel, GenreLabelSource[]>();
  const topSteam = (steamTags ?? []).slice(0, steamTop);
  for (const label of genreLabelValues) {
    const tags = GENRE_RULES[label].steamTags ?? [];
    const position = topSteam.findIndex((tag) => tags.includes(tag));
    if (position >= 0) fromSteam.set(label, [`steam#${position + 1}`]);
  }
  if (fromSteam.size > 0 || !igdb) return fromSteam;

  const fromIgdb = new Map<GenreLabel, GenreLabelSource[]>();
  for (const label of genreLabelValues) {
    const rule = GENRE_RULES[label];
    const sources: GenreLabelSource[] = [];
    if (rule.keywords?.some((k) => igdb.keywords.includes(k)))
      sources.push('keyword');
    const pair = rule.genreWithPerspective;
    if (
      rule.genres?.some((g) => igdb.genres.includes(g)) ||
      rule.themes?.some((t) => igdb.themes.includes(t)) ||
      rule.modes?.some((m) => igdb.modes.includes(m)) ||
      (pair &&
        igdb.genres.includes(pair.genre) &&
        igdb.perspectives.includes(pair.perspective))
    )
      sources.push('igdb');
    if (sources.length > 0) fromIgdb.set(label, sources);
  }
  return fromIgdb;
}

/** Le etichette di un gioco, nell'ordine dell'elenco. */
export function genreLabelsFor(
  igdb: IgdbGenreSources | undefined,
  steamTags: number[] | undefined,
): GenreLabel[] {
  return [...genreLabelSources(igdb, steamTags).keys()];
}

/** Le fonti IGDB delle etichette, dai metadati che l'enrichment ha già. */
export function genreSourcesFromMetadata(
  metadata: IgdbGameMetadata,
): IgdbGenreSources {
  const ids = (kind: string) =>
    metadata.attributes.filter((a) => a.kind === kind).map((a) => a.igdbId);
  return {
    keywords: metadata.keywords,
    genres: ids('genre'),
    themes: ids('theme'),
    perspectives: ids('player_perspective'),
    modes: ids('game_mode'),
  };
}

/**
 * I tag Steam di ogni gioco, dagli appid in `external_ids`. Un gioco con più
 * appid prende quello con più tag: Doom (2016) ne ha due, e il primo ha il solo
 * «Action». Nella mappa solo i giochi che hanno un appid.
 */
async function steamTagsByGame(
  gameIds: string[],
): Promise<Map<string, number[]>> {
  const out = new Map<string, number[]>();
  if (gameIds.length === 0) return out;

  const rows = await db
    .select({
      gameId: schema.externalIds.gameId,
      appId: schema.externalIds.externalId,
    })
    .from(schema.externalIds)
    .where(
      and(
        eq(schema.externalIds.source, 'steam'),
        inArray(schema.externalIds.gameId, gameIds),
      ),
    );
  if (rows.length === 0) return out;

  const tags = await fetchSteamAppTags(rows.map((row) => row.appId));
  for (const row of rows) {
    const these = tags.get(row.appId) ?? [];
    if (these.length > (out.get(row.gameId)?.length ?? -1))
      out.set(row.gameId, these);
  }
  return out;
}

/**
 * Calcola e scrive le etichette di un gioco. La chiama l'enrichment IGDB dopo
 * aver scritto gli id dei negozi, così un appid appena arrivato conta già.
 *
 * Se Steam non risponde l'enrichment non fallisce per questo: le etichette che
 * il gioco ha restano, e uno che non ne ha prende quelle di IGDB. Al prossimo
 * rinfresco si riprova.
 */
export async function saveGenreLabels(
  gameId: string,
  igdb: IgdbGenreSources,
): Promise<GenreLabel[] | null> {
  let steamTags: number[] | undefined;
  try {
    steamTags = (await steamTagsByGame([gameId])).get(gameId);
  } catch (error) {
    const game = await db.query.games.findFirst({
      columns: { genreLabels: true },
      where: eq(schema.games.id, gameId),
    });
    console.warn(`Tag Steam non letti per ${gameId}:`, error);
    if (game?.genreLabels) return null;
  }

  const labels = genreLabelsFor(igdb, steamTags);
  await db
    .update(schema.games)
    .set({ genreLabels: labels })
    .where(eq(schema.games.id, gameId));
  return labels;
}

const candidatesWithoutLabels = and(
  isNotNull(schema.games.igdbId),
  isNull(schema.games.genreLabels),
);

/**
 * Riempie le etichette dei giochi arricchiti prima della colonna: keyword,
 * generi, temi, prospettive e modalità da IGDB, 500 per richiesta, e i tag di
 * Steam, 100 appid per richiesta. Si ferma ai giochi **senza etichette**
 * calcolate: da lì in avanti le scrive l'enrichment.
 */
export async function backfillGenreLabels(limit = 1000) {
  const candidati = await db
    .select({ id: schema.games.id, igdbId: schema.games.igdbId })
    .from(schema.games)
    .where(candidatesWithoutLabels)
    .limit(limit);
  if (candidati.length === 0) return { candidati: 0, trovati: 0, scritti: 0 };

  const [igdb, steam] = await Promise.all([
    fetchIgdbGenreSources(candidati.map((row) => row.igdbId!)),
    steamTagsByGame(candidati.map((row) => row.id)),
  ]);

  let scritti = 0;
  for (const gioco of candidati) {
    const fonti = igdb.get(gioco.igdbId!);
    const tags = steam.get(gioco.id);
    // Un gioco che IGDB non conosce più e che Steam non ha resta null: è vero,
    // non lo sappiamo, e al giro dopo torna candidato.
    if (!fonti && !tags) continue;
    await db
      .update(schema.games)
      .set({ genreLabels: genreLabelsFor(fonti, tags) })
      .where(eq(schema.games.id, gioco.id));
    scritti++;
  }

  return { candidati: candidati.length, trovati: igdb.size, scritti };
}

/** Quanti giochi aspettano ancora le etichette: serve solo a dirlo. */
export async function countGamesWithoutLabels() {
  const [row] = await db
    .select({ quanti: sql<number>`count(*)::int` })
    .from(schema.games)
    .where(candidatesWithoutLabels);
  return row?.quanti ?? 0;
}
