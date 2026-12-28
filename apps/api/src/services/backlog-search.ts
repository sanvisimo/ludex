import type { BacklogFilter, BacklogQuery } from '@repo/contracts';
import type {
  DurationBasis,
  GameType,
  GenreLabel,
  Medium,
  Store,
  Subscription,
} from '@repo/contracts/vocabulary';
import { db, schema } from '@repo/db';
import {
  and,
  eq,
  exists,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  notExists,
  notInArray,
  or,
  sql,
} from '@repo/db/orm';
import type { SQL } from '@repo/db/orm';

import { openCriticVisible } from '../external/opencritic';
import { entryQuery, toEntry } from './backlog';

/**
 * Ricerca e filtraggio del backlog (step 7).
 *
 * Sta in un file suo e non in `backlog.ts` perché è l'unica lettura composta del
 * progetto: tutto il resto legge una riga o le legge tutte.
 *
 * La regola dell'architettura vale qui alla lettera: **i filtri hard li fa SQL**.
 * Niente si carica in memoria per poi scartarlo, e il conteggio totale arriva
 * dal database e non da un `.length` su una lista già tagliata.
 */

// I caratteri jolly di LIKE. Chi cerca "50%" cerca quella stringa, non "50" più
// qualunque cosa, e senza questo un `_` in un titolo diventerebbe "un carattere
// qualsiasi". La backslash va per prima o raddoppierebbe le proprie fughe.
export function escapeLike(term: string) {
  return term.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * Il gioco ha una fine, o quel numero non è una durata.
 *
 * `IS NOT FALSE` e non `IS TRUE`: `hltbHasSolo` è nullo su tutto ciò che HLTB
 * non ha ancora visto, e "non lo so" non è "non ha una campagna". Escludere i
 * NULL qui vorrebbe dire che il filtro durata non trova nulla finché
 * l'enrichment non è passato su tutta la libreria.
 *
 * Un gioco solo co-op (Blanc) non ha la campagna ma ha una fine: HLTB gli dà
 * dei tempi veri. Senza fine è solo ciò che non ha né l'una né l'altra. È la
 * stessa regola di `GameDuration` sul web, e devono restare uguali: la card che
 * mostra un numero che il filtro non trova è peggio di una che tace.
 */
export const haUnaFine = sql`(${schema.games.hltbHasSolo} is not false or ${schema.games.hltbHasCoop} is true)`;

const durationColumns = {
  main: schema.games.hltbMainMinutes,
  plus: schema.games.hltbPlusMinutes,
  completionist: schema.games.hltbCompletionistMinutes,
  allStyles: schema.games.hltbAllStylesMinutes,
} satisfies Record<DurationBasis, unknown>;

/**
 * Nessuna durata da mostrare per quel tempo: HLTB non l'ha ancora (o non la
 * conosce), oppure il gioco non ha una fine. Sulla storia principale sono
 * esattamente i giochi che sulla card hanno la riga vuota.
 */
const senzaDurata = (column: (typeof durationColumns)[DurationBasis]) =>
  sql`(${column} is null or not ${haUnaFine})`;

/**
 * Un `EXISTS` correlato per ogni valore selezionato, tutti in AND.
 *
 * È la forma dell'AND sui multi-valore, e la ragione per cui non si usano JOIN:
 * un gioco con tre tag uscirebbe tre volte dalla stessa query, e il `LIMIT`
 * conterebbe righe di join invece che giochi.
 */
function tuttiPresenti<T>(valori: T[], predicato: (valore: T) => SQL): SQL[] {
  return valori.map(predicato);
}

/**
 * Il voto della critica fra `criticMin` e `criticMax`.
 *
 * Senza fonte è `games.criticScore`, denormalizzato apposta: un confronto su
 * una colonna, lo stesso numero che mostrano le card. Con una fonte è il suo
 * voto complessivo in `game_scores` (`platform_slug` nullo), con un `EXISTS`
 * su quella riga sola: il vincolo unique la rende una lettura d'indice.
 */
function criticConditions(input: BacklogFilter): SQL | undefined {
  const { criticMin: min, criticMax: max } = input;
  if (min === undefined && max === undefined) return undefined;

  const source =
    input.criticSource === 'opencritic' && !openCriticVisible()
      ? undefined
      : input.criticSource;

  if (!source) {
    return and(
      min !== undefined ? gte(schema.games.criticScore, min) : undefined,
      max !== undefined ? lte(schema.games.criticScore, max) : undefined,
    );
  }

  return exists(
    db
      .select({ uno: sql`1` })
      .from(schema.gameScores)
      .where(
        and(
          eq(schema.gameScores.gameId, schema.games.id),
          eq(schema.gameScores.source, source),
          isNull(schema.gameScores.platformSlug),
          min !== undefined ? gte(schema.gameScores.score, min) : undefined,
          max !== undefined ? lte(schema.gameScores.score, max) : undefined,
        ),
      ),
  );
}

/**
 * I filtri di `/backlog` in SQL, sulle righe di `backlog` unite a `games`. Solo
 * i criteri: ordine e pagina sono di chi chiama. La usa anche il dado (15c),
 * che pesca dentro lo stesso filtro.
 */
export function buildConditions(userId: string, input: BacklogFilter): SQL[] {
  const conditions: SQL[] = [
    eq(schema.backlog.userId, userId),
    // I nascosti sono una vista a sé, non un di più: o solo loro, o senza.
    // Mescolarli alla lista di sempre vorrebbe dire che nasconderli non serve.
    input.hidden
      ? isNotNull(schema.backlog.hiddenAt)
      : isNull(schema.backlog.hiddenAt),
  ];

  if (input.q) {
    conditions.push(ilike(schema.games.name, `%${escapeLike(input.q)}%`));
  }

  // In OR, al contrario di tutto il resto: una riga ha esattamente uno stato,
  // quindi l'AND darebbe zero risultati sempre.
  if (input.status?.length) {
    conditions.push(inArray(schema.backlog.status, input.status));
  }

  // Piattaforma, negozio, abbonamento e supporto sono dati della copia, quindi si
  // chiedono **alla stessa copia**: «PS5» + «Fisico» è un disco per PS5, non un
  // digitale PS5 e, da qualche altra parte, una cartuccia Switch. Dentro un
  // criterio i valori sono in OR: «PS5 o Xbox» è la domanda di «cosa gioco
  // adesso», «su tutte e due» non lo è.
  const copia: SQL[] = [];
  if (input.platforms?.length) {
    copia.push(
      inArray(schema.ownerships.platformSlug, input.platforms),
      // Una copia «non più tua» (step 14) stasera non la avvii: la
      // piattaforma è il filtro hard di «cosa gioco adesso».
      isNull(schema.ownerships.subscriptionEndedAt),
    );
  }
  if (input.stores?.length) {
    copia.push(inArray(schema.ownerships.store, input.stores));
  }
  // Una copia comprata ha `subscription` nullo e non corrisponde a nessuna spunta.
  if (input.subscriptions?.length) {
    copia.push(inArray(schema.ownerships.subscription, input.subscriptions));
  }
  // Una copia senza supporto non è né digitale né fisica.
  if (input.media?.length) {
    copia.push(inArray(schema.ownerships.medium, input.media));
  }
  // Tieni i giochi con una copia che non è fra quelle escluse: `subscription`
  // nullo (tua) o un altro valore. Non è il contrario di `subscriptions`: quello
  // chiede «ha una copia da famiglia», questo «ha una copia che non lo è», e un
  // gioco può avere tutte e due.
  if (input.excludeSubscriptions?.length) {
    copia.push(
      or(
        isNull(schema.ownerships.subscription),
        notInArray(schema.ownerships.subscription, input.excludeSubscriptions),
      )!,
    );
  }
  if (copia.length) {
    conditions.push(
      exists(
        db
          .select({ uno: sql`1` })
          .from(schema.ownerships)
          .where(
            and(eq(schema.ownerships.backlogId, schema.backlog.id), ...copia),
          ),
      ),
    );
  }

  // In OR come lo stato, e per la stessa ragione: un gioco ha esattamente un
  // tipo. Sta su `games`, che la ricerca unisce comunque, quindi è un confronto
  // sulla riga e non una sottoquery.
  if (input.gameTypes?.length) {
    conditions.push(inArray(schema.games.gameType, input.gameTypes));
  }

  // Parte da `games` e non da `backlog`: generi e temi sono attributi del gioco,
  // condivisi fra tutti gli utenti. Sono l'altra tassonomia, non i tag.
  if (input.attributes?.length) {
    conditions.push(
      ...tuttiPresenti(input.attributes, (attributeId) =>
        exists(
          db
            .select({ uno: sql`1` })
            .from(schema.gameAttributes)
            .where(
              and(
                eq(schema.gameAttributes.gameId, schema.backlog.gameId),
                eq(schema.gameAttributes.attributeId, attributeId),
              ),
            ),
        ),
      ),
    );
  }

  if (input.genres?.length) {
    conditions.push(
      sql`${schema.games.genreLabels} @> array[${sql.join(
        input.genres.map((label) => sql`${label}`),
        sql`, `,
      )}]::genre_label[]`,
    );
  }

  // Un id di un altro utente non ha bisogno di essere respinto: `backlog_tags`
  // lega solo righe di backlog di chi possiede il tag, e la query è già scoped
  // sullo userId. Un id altrui semplicemente non trova nulla.
  if (input.tags?.length) {
    conditions.push(
      ...tuttiPresenti(input.tags, (tagId) =>
        exists(
          db
            .select({ uno: sql`1` })
            .from(schema.backlogTags)
            .where(
              and(
                eq(schema.backlogTags.backlogId, schema.backlog.id),
                eq(schema.backlogTags.tagId, tagId),
              ),
            ),
        ),
      ),
    );
  }

  // I confronti escludono i NULL da soli — in SQL `null <= 120` non è vero — e
  // va bene così: un gioco senza durata non è un gioco corto. Il guard sulla
  // fine invece va aggiunto, o le 143 ore di Counter-Strike 2 entrerebbero fra
  // i giochi lunghi.
  const durata = durationColumns[input.durationBasis ?? 'main'];
  if (input.noDuration) {
    // Esclusivo, non in AND con l'intervallo: un gioco senza durata non può
    // stare in nessun intervallo, e l'AND darebbe sempre zero risultati. Con la
    // spunta accesa l'intervallo si ignora (la UI lo disattiva).
    conditions.push(senzaDurata(durata));
  } else {
    if (input.durationMin !== undefined) {
      conditions.push(gte(durata, input.durationMin), haUnaFine);
    }
    if (input.durationMax !== undefined) {
      conditions.push(lte(durata, input.durationMax), haUnaFine);
    }
  }

  if (input.ratingMin !== undefined) {
    conditions.push(gte(schema.backlog.rating, input.ratingMin));
  }
  if (input.ratingMax !== undefined) {
    conditions.push(lte(schema.backlog.rating, input.ratingMax));
  }

  const critica = criticConditions(input);
  if (critica) conditions.push(critica);

  // L'anno arriva come numero e la colonna è un timestamp: il confronto si fa
  // sugli estremi dell'anno, non estraendo l'anno da ogni riga — così l'indice
  // sulla colonna resta utilizzabile il giorno che servirà.
  if (input.releasedFrom !== undefined) {
    conditions.push(
      gte(
        schema.games.firstReleaseDate,
        new Date(Date.UTC(input.releasedFrom, 0, 1)),
      ),
    );
  }
  if (input.releasedTo !== undefined) {
    conditions.push(
      lt(
        schema.games.firstReleaseDate,
        new Date(Date.UTC(input.releasedTo + 1, 0, 1)),
      ),
    );
  }

  // "Mai lanciato" e "non lo so" sono la stessa cosa qui, ed è voluto: sugli
  // inserimenti manuali le ore sono NULL perché nessuno le ha mai scritte, e
  // quei giochi devono comparire fra quelli che non hai ancora cominciato.
  if (input.neverPlayed) {
    conditions.push(
      notExists(
        db
          .select({ uno: sql`1` })
          .from(schema.ownerships)
          .where(
            and(
              eq(schema.ownerships.backlogId, schema.backlog.id),
              sql`coalesce(${schema.ownerships.playtimeMinutes}, 0) > 0`,
            ),
          ),
      ),
    );
  }

  return conditions;
}

/**
 * La chiave di ordinamento, come espressione SQL.
 *
 * `lastPlayed` è una sottoquery e non una colonna perché le ore stanno sui
 * possessi: lo stesso gioco su Steam e su GOG ha due "ultima partita", e quella
 * che conta è la più recente.
 */
function sortExpression(sort: BacklogQuery['sort']): SQL {
  switch (sort) {
    case 'name':
      // `lower()` o "Zelda" verrebbe prima di "abzu": in Postgres le maiuscole
      // ordinano per prime.
      return sql`lower(${schema.games.name})`;
    case 'released':
      return sql`${schema.games.firstReleaseDate}`;
    case 'duration':
      return sql`${schema.games.hltbMainMinutes}`;
    case 'rating':
      return sql`${schema.backlog.rating}`;
    case 'criticRating':
      return sql`${schema.games.criticScore}`;
    case 'lastPlayed':
      return sql`(select max(${schema.ownerships.lastPlayedAt}) from ${schema.ownerships} where ${schema.ownerships.backlogId} = ${schema.backlog.id})`;
    case 'playtime':
      // Stessa copia di latestPlaytime sul web: la più recente con ore,
      // poi quella con più ore a parità di data. Zero equivale a dato assente.
      return sql`(select ${schema.ownerships.playtimeMinutes} from ${schema.ownerships}
        where ${schema.ownerships.backlogId} = ${schema.backlog.id}
          and ${schema.ownerships.playtimeMinutes} > 0
        order by ${schema.ownerships.lastPlayedAt} desc nulls last,
          ${schema.ownerships.playtimeMinutes} desc limit 1)`;
    case 'status':
      return sql`${schema.backlog.status}`;
    case 'addedAt':
      return sql`${schema.backlog.addedAt}`;
  }
}

export async function searchBacklog(userId: string, input: BacklogQuery) {
  const conditions = buildConditions(userId, input);

  // `sql.raw` su un valore che viene da un enum Zod: sono le due sole stringhe
  // possibili, e non c'è modo di passarle come parametro in una ORDER BY.
  const direction = sql.raw(input.direction === 'asc' ? 'asc' : 'desc');

  /**
   * Fase 1: **solo gli id**, già filtrati, ordinati e paginati.
   *
   * Il conteggio totale viene da una window function nella stessa query: è il
   * numero prima di `LIMIT`, e prenderlo così evita un secondo giro al database
   * con gli stessi identici filtri da tenere allineati a mano.
   */
  const rows = await db
    .select({
      id: schema.backlog.id,
      total: sql<number>`count(*) over()`.mapWith(Number),
    })
    .from(schema.backlog)
    .innerJoin(schema.games, eq(schema.games.id, schema.backlog.gameId))
    .where(and(...conditions))
    .orderBy(
      sql`${sortExpression(input.sort)} ${direction} nulls last`,
      // Spareggio obbligatorio, non rifinitura: su `rating` o `duration` i
      // pareggi sono la norma (tutti i non votati valgono uguale), e senza un
      // secondo criterio stabile Postgres è libero di rendere lo stesso insieme
      // in ordine diverso a ogni pagina — con righe che compaiono due volte e
      // altre che non compaiono mai.
      sql`${schema.backlog.id} asc`,
    )
    .limit(input.limit)
    .offset(input.offset);

  if (rows.length === 0) {
    // Zero righe non vuol dire zero risultati: può essere una pagina oltre la
    // fine. Il totale però non c'è — la window function non rende niente su un
    // insieme vuoto — e ricalcolarlo qui costerebbe una query per un caso che
    // la UI non produce. Chi pagina oltre la fine sa già quanti sono.
    return { entries: [], total: 0 };
  }

  const ids = rows.map((row) => row.id);
  const total = rows[0]?.total ?? 0;

  // Fase 2: idratazione con la forma condivisa. La query relazionale di Drizzle
  // non sa filtrare su colonne di `games` né sui raccordi, ed è tutta la ragione
  // per cui questa lettura è in due fasi.
  const entries = await db.query.backlog.findMany({
    ...entryQuery,
    where: inArray(schema.backlog.id, ids),
  });

  // `IN` non conserva l'ordine: senza questo riordino l'ordinamento funziona in
  // SQL e sparisce nella risposta, che è il modo peggiore di sbagliarlo.
  const byId = new Map(entries.map((entry) => [entry.id, entry]));

  return {
    entries: ids
      .map((id) => byId.get(id))
      .filter((entry) => entry !== undefined)
      .map(toEntry),
    total,
  };
}

/**
 * Di che cosa si compone il pannello dei filtri per questo utente.
 *
 * Solo i valori che compaiono nel suo backlog: una tendina con 96 piattaforme di
 * cui ne possiedi tre nasconde le tre che contano. Il costo è una query per
 * elenco, tutte su indici che ci sono già.
 */
/**
 * Le righe che la lista mostra di default: dell'utente, e non nascoste.
 *
 * Il pannello dei filtri parla della lista di sempre: una piattaforma che
 * compare solo su giochi nascosti non va proposta come filtro.
 */
function visibleOf(userId: string) {
  return and(
    eq(schema.backlog.userId, userId),
    isNull(schema.backlog.hiddenAt),
  );
}

export async function listBacklogFilterOptions(userId: string) {
  const platforms = await db
    .selectDistinct({
      slug: schema.platforms.slug,
      name: schema.platforms.name,
      igdbId: schema.platforms.igdbId,
    })
    .from(schema.ownerships)
    .innerJoin(
      schema.backlog,
      eq(schema.backlog.id, schema.ownerships.backlogId),
    )
    .innerJoin(
      schema.platforms,
      eq(schema.platforms.slug, schema.ownerships.platformSlug),
    )
    // Una piattaforma che hai solo su copie «non più tue» darebbe zero
    // risultati: il filtro quelle copie non le conta.
    .where(
      and(visibleOf(userId), isNull(schema.ownerships.subscriptionEndedAt)),
    )
    .orderBy(schema.platforms.name);

  const storeRows = await db
    .selectDistinct({ store: schema.ownerships.store })
    .from(schema.ownerships)
    .innerJoin(
      schema.backlog,
      eq(schema.backlog.id, schema.ownerships.backlogId),
    )
    .where(
      and(
        visibleOf(userId),
        // Nullo sugli inserimenti manuali: "nessuno store" non è uno store da
        // offrire come filtro.
        sql`${schema.ownerships.store} is not null`,
      ),
    )
    .orderBy(schema.ownerships.store);

  // A che titolo si hanno le copie, offerti solo se ce n'è almeno una **fra le
  // righe visibili**: una famiglia Steam che compare solo su giochi nascosti non
  // va proposta, come per i negozi. Il nullo (comprato) non è una voce.
  const subscriptionRows = await db
    .selectDistinct({ subscription: schema.ownerships.subscription })
    .from(schema.ownerships)
    .innerJoin(
      schema.backlog,
      eq(schema.backlog.id, schema.ownerships.backlogId),
    )
    .where(
      and(
        visibleOf(userId),
        sql`${schema.ownerships.subscription} is not null`,
      ),
    )
    .orderBy(schema.ownerships.subscription);

  // I supporti delle copie visibili, come gli abbonamenti: «Fisico» non si
  // offre a chi non ha un disco, e il nullo (non dichiarato) non è una voce.
  const mediumRows = await db
    .selectDistinct({ medium: schema.ownerships.medium })
    .from(schema.ownerships)
    .innerJoin(
      schema.backlog,
      eq(schema.backlog.id, schema.ownerships.backlogId),
    )
    .where(and(visibleOf(userId), isNotNull(schema.ownerships.medium)))
    .orderBy(schema.ownerships.medium);

  // I tipi presenti nel backlog visibile. I nulli restano fuori: un gioco non
  // ancora arricchito non è una voce da offrire, e chi lo spuntasse non saprebbe
  // che cosa ha spuntato. L'ordine lo dà Postgres, che ordina un enum come è
  // stato dichiarato: prima «Gioco», poi DLC ed espansioni.
  const gameTypeRows = await db
    .selectDistinct({ gameType: schema.games.gameType })
    .from(schema.backlog)
    .innerJoin(schema.games, eq(schema.games.id, schema.backlog.gameId))
    .where(and(visibleOf(userId), isNotNull(schema.games.gameType)))
    .orderBy(schema.games.gameType);

  const attributes = await db
    .select({
      id: schema.igdbAttributes.id,
      kind: schema.igdbAttributes.kind,
      name: schema.igdbAttributes.name,
      games: sql<number>`count(*)::int`,
    })
    .from(schema.gameAttributes)
    .innerJoin(
      schema.backlog,
      eq(schema.backlog.gameId, schema.gameAttributes.gameId),
    )
    .innerJoin(
      schema.igdbAttributes,
      eq(schema.igdbAttributes.id, schema.gameAttributes.attributeId),
    )
    .where(visibleOf(userId))
    .groupBy(schema.igdbAttributes.id)
    .orderBy(schema.igdbAttributes.kind, schema.igdbAttributes.name);

  // Le etichette presenti nel backlog visibile, nell'ordine dell'elenco: è
  // l'ordine dell'enum, e Postgres ordina un enum come è stato dichiarato.
  const genreRows = await db
    .selectDistinct({
      label: sql<GenreLabel>`unnest(${schema.games.genreLabels})`.as('label'),
    })
    .from(schema.backlog)
    .innerJoin(schema.games, eq(schema.games.id, schema.backlog.gameId))
    .where(visibleOf(userId))
    .orderBy(sql`label`);

  return {
    platforms,
    stores: storeRows
      .map((row) => row.store)
      .filter((store): store is Store => store !== null),
    subscriptions: subscriptionRows
      .map((row) => row.subscription)
      .filter(
        (subscription): subscription is Subscription => subscription !== null,
      ),
    media: mediumRows
      .map((row) => row.medium)
      .filter((medium): medium is Medium => medium !== null),
    gameTypes: gameTypeRows
      .map((row) => row.gameType)
      .filter((type): type is GameType => type !== null),
    attributes,
    genreLabels: genreRows.map((row) => row.label),
    showOpenCritic: openCriticVisible(),
  };
}
