import '../env';

import { db, schema } from '@repo/db';
import { and, eq, inArray, isNotNull } from '@repo/db/orm';

import { fetchIgdbGenreSources } from '../external/igdb';
import { fetchSteamAppTags, fetchSteamTagNames } from '../external/steam';
import {
  GENRE_RULES,
  STEAM_TOP_TAGS,
  genreLabelSources,
} from '../services/genre-labels';

// Giro a vuoto delle etichette di genere (plans/generi-di-riferimento.md):
// keyword IGDB e tag Steam dei giochi del DB, la mappa applicata, e cosa resta
// fuori. Solo letture: IGDB con la nostra chiave, Steam anonimo. Non scrive.
//
//   pnpm --filter api genres:probe [quanti] [--all] [--titolo=hollow,doom]

const args = process.argv.slice(2);
const limit = Number(args.find((a) => /^\d+$/.test(a)) ?? 5000);
const all = args.includes('--all');
const titoli = (args.find((a) => a.startsWith('--titolo='))?.slice(9) ?? '')
  .split(',')
  .map((t) => t.trim().toLowerCase())
  .filter(Boolean);

const giochi = await db
  .select({
    id: schema.games.id,
    name: schema.games.name,
    igdbId: schema.games.igdbId,
    parentIgdbId: schema.games.parentIgdbId,
  })
  .from(schema.games)
  .where(isNotNull(schema.games.igdbId))
  .limit(limit);

const steamRows = await db
  .select({
    gameId: schema.externalIds.gameId,
    appId: schema.externalIds.externalId,
  })
  .from(schema.externalIds)
  .where(
    and(
      eq(schema.externalIds.source, 'steam'),
      inArray(
        schema.externalIds.gameId,
        giochi.map((g) => g.id),
      ),
    ),
  );
// Più appid sullo stesso gioco: conta quello con più tag. Doom (2016) ne ha
// due, e il primo ha il solo «Action».
const appIdsByGame = new Map<string, string[]>();
for (const row of steamRows)
  appIdsByGame.set(row.gameId, [
    ...(appIdsByGame.get(row.gameId) ?? []),
    row.appId,
  ]);

const [igdb, steam, tagNames] = await Promise.all([
  fetchIgdbGenreSources(giochi.map((g) => g.igdbId!)),
  fetchSteamAppTags(steamRows.map((r) => r.appId)),
  fetchSteamTagNames(),
]);

// Un'edizione senza keyword né generi (Dishonored: Definitive Edition) prende
// quelli del gioco da cui discende.
const parentIds = giochi
  .filter((g) => g.parentIgdbId && !igdb.get(g.igdbId!)?.genres.length)
  .map((g) => g.parentIgdbId!);
const parents = await fetchIgdbGenreSources([...new Set(parentIds)]);
let daPadre = 0;

const mappedKeywords = new Set(
  Object.values(GENRE_RULES).flatMap((r) => r.keywords ?? []),
);
const mappedTags = new Set(
  Object.values(GENRE_RULES).flatMap((r) => r.steamTags ?? []),
);
const unmappedKeywords = new Map<string, number>();
const unmappedTags = new Map<number, number>();
const perLabel = new Map<string, number>();
const soloDa = { keyword: 0, igdb: 0, steam: 0 };
let conSteam = 0;
let conKeyword = 0;
const vuoti: string[] = [];

for (const gioco of giochi) {
  let fonti = igdb.get(gioco.igdbId!);
  if (
    !fonti?.genres.length &&
    gioco.parentIgdbId &&
    parents.has(gioco.parentIgdbId)
  ) {
    fonti = parents.get(gioco.parentIgdbId);
    daPadre++;
  }
  const tags = (appIdsByGame.get(gioco.id) ?? [])
    .map((appId) => steam.get(appId) ?? [])
    .sort((a, b) => b.length - a.length)[0];
  if (tags?.length) conSteam++;
  if (fonti && fonti.keywords.length > 0) conKeyword++;

  for (const k of fonti?.keywords ?? [])
    if (!mappedKeywords.has(k))
      unmappedKeywords.set(k, (unmappedKeywords.get(k) ?? 0) + 1);
  for (const t of (tags ?? []).slice(0, STEAM_TOP_TAGS))
    if (!mappedTags.has(t)) unmappedTags.set(t, (unmappedTags.get(t) ?? 0) + 1);

  const labels = genreLabelSources(fonti, tags);
  for (const [label, sources] of labels) {
    perLabel.set(label, (perLabel.get(label) ?? 0) + 1);
    const kinds = new Set(
      sources.map((s) => (s.startsWith('steam') ? 'steam' : s)),
    );
    if (kinds.size === 1) soloDa[[...kinds][0] as keyof typeof soloDa]++;
  }
  if (labels.size === 0) vuoti.push(gioco.name);

  const nome = gioco.name.toLowerCase();
  if (all || titoli.some((t) => nome.includes(t))) {
    const descr = [...labels]
      .map(([label, sources]) => `${label}(${sources.join(',')})`)
      .join(' ');
    const top = (tags ?? [])
      .slice(0, STEAM_TOP_TAGS)
      .map((t) => tagNames.get(t) ?? t)
      .join(', ');
    console.log(`${gioco.name}: ${descr || '—'}`);
    if (titoli.length > 0) {
      console.log(`  keyword: ${(fonti?.keywords ?? []).join(', ') || '—'}`);
      console.log(`  steam: ${top || '—'}`);
    }
  }
}

const top = <K>(m: Map<K, number>, n: number) =>
  [...m].sort((a, b) => b[1] - a[1]).slice(0, n);

console.log(
  `\n${giochi.length} giochi, ${conKeyword} con keyword IGDB, ${conSteam} con tag Steam`,
);
console.log(
  `senza nessuna etichetta: ${vuoti.length}; dal gioco padre: ${daPadre}`,
);
console.log(
  `etichette accese da una fonte sola: keyword ${soloDa.keyword}, generi IGDB ${soloDa.igdb}, Steam ${soloDa.steam}`,
);
console.log('\nper etichetta:');
for (const [label, n] of top(perLabel, 100)) console.log(`  ${label} ${n}`);
console.log('\nkeyword IGDB più frequenti fuori dalla mappa:');
console.log(
  '  ' +
    top(unmappedKeywords, 60)
      .map(([k, n]) => `${k} ${n}`)
      .join(', '),
);
console.log(
  `\ntag Steam più frequenti fuori dalla mappa (primi ${STEAM_TOP_TAGS}):`,
);
console.log(
  '  ' +
    top(unmappedTags, 60)
      .map(([t, n]) => `${tagNames.get(t) ?? t} [${t}] ${n}`)
      .join(', '),
);
console.log('\nsenza etichette (i primi 40):');
console.log('  ' + vuoti.slice(0, 40).join(' · '));

process.exit(0);
