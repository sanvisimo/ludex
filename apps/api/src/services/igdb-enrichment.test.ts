import { db, schema } from '@repo/db';
import { and, eq } from '@repo/db/orm';
import { describe, expect, it, vi } from 'vitest';

import { ago, createGame, igdbMetadata, setSource } from '../../test/factories';
import { fetchIgdbGameMetadata } from '../external/igdb';
import { enqueueEnrichment } from '../queue/enrichment';
import { enrichGameFromIgdb } from './igdb-enrichment';

// Stubbato al confine del servizio esterno e non su `fetch`: il client vero
// serializza le chiamate a 250ms l'una e si porta dietro un token in cache, due
// cose che in un test sono solo attesa e stato condiviso fra casi.
vi.mock('../external/igdb', () => ({ fetchIgdbGameMetadata: vi.fn() }));

// Le etichette di genere chiedono i tag Steam dei giochi con un appid: i casi
// sono in genre-labels.test.ts, qui Steam non ne ha.
vi.mock('../external/steam', () => ({
  fetchSteamAppTags: vi.fn(async () => new Map()),
}));

// L'enrichment IGDB riuscito accoda HLTB e Metacritic: qui non deve toccare Redis.
vi.mock('../queue/enrichment', () => ({ enqueueEnrichment: vi.fn() }));

const mockedFetch = vi.mocked(fetchIgdbGameMetadata);
const mockedEnqueue = vi.mocked(enqueueEnrichment);

function sourceOf(
  gameId: string,
  source: 'hltb' | 'metacritic' | 'opencritic',
) {
  return db.query.gameSources.findFirst({
    where: and(
      eq(schema.gameSources.gameId, gameId),
      eq(schema.gameSources.source, source),
    ),
  });
}

const accodati = () =>
  mockedEnqueue.mock.calls.map(([source, gameId]) => ({ source, gameId }));

function sourceRow(gameId: string) {
  return db.query.gameSources.findFirst({
    where: and(
      eq(schema.gameSources.gameId, gameId),
      eq(schema.gameSources.source, 'igdb'),
    ),
  });
}

function attributeNames(gameId: string) {
  return db
    .select({ name: schema.igdbAttributes.name })
    .from(schema.gameAttributes)
    .innerJoin(
      schema.igdbAttributes,
      eq(schema.igdbAttributes.id, schema.gameAttributes.attributeId),
    )
    .where(eq(schema.gameAttributes.gameId, gameId));
}

describe('enrichGameFromIgdb', () => {
  it('scrive i metadati, gli attributi e segna la fonte sincronizzata', async () => {
    const game = await createGame();
    mockedFetch.mockResolvedValue(
      igdbMetadata({
        name: 'Pikmin 4',
        summary: 'Un sommario',
        aggregatedRating: 87.5,
        attributes: [
          { kind: 'genre', igdbId: 13, name: 'Strategia' },
          { kind: 'theme', igdbId: 17, name: 'Fantasy' },
        ],
      }),
    );

    const esito = await enrichGameFromIgdb(game.id);

    expect(esito).toEqual({ status: 'ok', name: 'Pikmin 4', attributes: 2 });
    const salvato = await db.query.games.findFirst({
      where: eq(schema.games.id, game.id),
    });
    expect(salvato).toMatchObject({
      name: 'Pikmin 4',
      summary: 'Un sommario',
      // Il voto non è più una colonna di `games`: è una riga di `game_scores`,
      // e su `games` resta solo il denormalizzato che il ricalcolo ha scelto.
      criticScore: 87.5,
      criticScoreSource: 'igdb',
    });
    expect(
      await db.query.gameScores.findMany({
        where: eq(schema.gameScores.gameId, game.id),
      }),
    ).toMatchObject([{ source: 'igdb', platformSlug: null, score: 87.5 }]);
    expect(await sourceRow(game.id)).toMatchObject({ status: 'ok' });
    expect((await sourceRow(game.id))?.syncedAt).toBeInstanceOf(Date);
  });

  it('scrive che cos è la scheda, e a quale gioco è attaccata', async () => {
    // Un DLC agganciato per sbaglio da un import sta in lista identico a un
    // gioco: questa è l'unica cosa che permette di accorgersene.
    const game = await createGame();
    mockedFetch.mockResolvedValue(
      igdbMetadata({
        name: 'Phantom Liberty',
        gameType: 'expansion',
        parentIgdbId: 1877,
      }),
    );

    await enrichGameFromIgdb(game.id);

    expect(
      await db.query.games.findFirst({ where: eq(schema.games.id, game.id) }),
    ).toMatchObject({ gameType: 'expansion', parentIgdbId: 1877 });
  });

  it('scrive su cosa è uscito il gioco', async () => {
    // La prova che una copia PS5 non può essere l'Harry Potter del 2001 (9b).
    const game = await createGame();
    mockedFetch.mockResolvedValue(igdbMetadata({ platformIgdbIds: [6, 167] }));

    await enrichGameFromIgdb(game.id);

    expect(
      await db.query.games.findFirst({ where: eq(schema.games.id, game.id) }),
    ).toMatchObject({ platformIgdbIds: [6, 167] });
  });

  it("scrive gli id degli altri negozi, che è la prova d'identità per HLTB", async () => {
    // Fino allo step 9 l'appid Steam ce l'avevano solo i giochi arrivati da un
    // import Steam. Con GOG, Epic e Amazon ne è rimasto senza più di metà del
    // catalogo, e senza appid HLTB può contare solo sul nome — che sull'anno
    // affonda da solo, perché HLTB data l'accesso anticipato e IGDB la 1.0.
    const game = await createGame();
    mockedFetch.mockResolvedValue(
      igdbMetadata({
        storeIds: [
          { store: 'steam', externalId: '638990' },
          { store: 'gog', externalId: '1207658691' },
        ],
      }),
    );

    await enrichGameFromIgdb(game.id);

    const righe = await db
      .select({
        source: schema.externalIds.source,
        externalId: schema.externalIds.externalId,
      })
      .from(schema.externalIds)
      .where(eq(schema.externalIds.gameId, game.id));

    expect(righe).toEqual(
      expect.arrayContaining([
        { source: 'steam', externalId: '638990' },
        { source: 'gog', externalId: '1207658691' },
      ]),
    );
  });

  it('non ruba una mappatura che un import aveva già scritto', async () => {
    // `external_ids` è condivisa fra tutti gli utenti, e ha un unique su
    // `(source, externalId)`. Se IGDB sbaglia — o se due giochi si contendono
    // un appid — chi c'era prima vince: quello viene da una libreria vera,
    // questo da un catalogo di terzi.
    const altro = await createGame();
    await db
      .insert(schema.externalIds)
      .values({ gameId: altro.id, source: 'steam', externalId: '638990' });

    const game = await createGame();
    mockedFetch.mockResolvedValue(
      igdbMetadata({ storeIds: [{ store: 'steam', externalId: '638990' }] }),
    );

    // Non solleva: l'enrichment del gioco va a buon fine lo stesso.
    await expect(enrichGameFromIgdb(game.id)).resolves.toMatchObject({
      status: 'ok',
    });

    const [riga] = await db
      .select({ gameId: schema.externalIds.gameId })
      .from(schema.externalIds)
      .where(eq(schema.externalIds.externalId, '638990'));
    expect(riga?.gameId).toBe(altro.id);
  });

  it('un appid Steam nuovo riapre HLTB e Metacritic rimasti not_found, e li accoda', async () => {
    // È l'evento che il CLAUDE.md chiede: il `not_found` era definitivo
    // rispetto a ciò che sapevamo, e senza appid HLTB e Metacritic avevano solo
    // il nome. La spazzata non lo ripescherebbe mai.
    const game = await createGame();
    for (const source of ['hltb', 'metacritic', 'opencritic'] as const) {
      await setSource({
        gameId: game.id,
        source,
        status: 'not_found',
        attemptedAt: ago.days(3),
      });
    }
    mockedFetch.mockResolvedValue(
      igdbMetadata({ storeIds: [{ store: 'steam', externalId: '638990' }] }),
    );

    await enrichGameFromIgdb(game.id);

    expect(await sourceOf(game.id, 'hltb')).toMatchObject({
      status: 'pending',
      attemptedAt: null,
    });
    expect(await sourceOf(game.id, 'metacritic')).toMatchObject({
      status: 'pending',
    });
    // OpenCritic l'appid non lo guarda: riaprirlo spenderebbe una ricerca delle
    // 25 del giorno per ottenere la stessa risposta.
    expect(await sourceOf(game.id, 'opencritic')).toMatchObject({
      status: 'not_found',
    });
    expect(accodati()).toEqual(
      expect.arrayContaining([
        { source: 'hltb', gameId: game.id },
        { source: 'metacritic', gameId: game.id },
      ]),
    );
  });

  it('un appid che il gioco aveva già non riapre niente', async () => {
    // Il rinfresco mensile riporta sempre gli stessi id: se bastasse vederli
    // per riaprire, ogni mese si ripagherebbe la ricerca che aveva detto di no.
    const game = await createGame();
    await db
      .insert(schema.externalIds)
      .values({ gameId: game.id, source: 'steam', externalId: '638990' });
    await setSource({
      gameId: game.id,
      source: 'hltb',
      status: 'not_found',
      attemptedAt: ago.days(40),
    });
    mockedFetch.mockResolvedValue(
      igdbMetadata({ storeIds: [{ store: 'steam', externalId: '638990' }] }),
    );

    await enrichGameFromIgdb(game.id);

    expect(await sourceOf(game.id, 'hltb')).toMatchObject({
      status: 'not_found',
    });
    expect(accodati()).not.toContainEqual({ source: 'hltb', gameId: game.id });
  });

  it('un appid rubato da un altro gioco non è un evento per questo', async () => {
    const altro = await createGame();
    await db
      .insert(schema.externalIds)
      .values({ gameId: altro.id, source: 'steam', externalId: '638990' });
    const game = await createGame();
    await setSource({
      gameId: game.id,
      source: 'hltb',
      status: 'not_found',
      attemptedAt: ago.days(3),
    });
    mockedFetch.mockResolvedValue(
      igdbMetadata({ storeIds: [{ store: 'steam', externalId: '638990' }] }),
    );

    await enrichGameFromIgdb(game.id);

    expect(await sourceOf(game.id, 'hltb')).toMatchObject({
      status: 'not_found',
    });
  });

  it('non riaccoda HLTB e Metacritic ancora freschi a ogni rinfresco IGDB', async () => {
    // Prima si accodava HLTB sempre: IGDB si rinfresca ogni 30 giorni, e HLTB
    // finiva rifatto a quel ritmo invece che ai suoi 180.
    const game = await createGame();
    for (const source of ['hltb', 'metacritic'] as const) {
      await setSource({
        gameId: game.id,
        source,
        status: 'ok',
        syncedAt: ago.days(35),
        attemptedAt: ago.days(35),
      });
    }
    mockedFetch.mockResolvedValue(igdbMetadata());

    await enrichGameFromIgdb(game.id);

    expect(mockedEnqueue).not.toHaveBeenCalled();
  });

  it('su un gioco nuovo accoda HLTB e Metacritic, non OpenCritic', async () => {
    const game = await createGame();
    mockedFetch.mockResolvedValue(igdbMetadata());

    await enrichGameFromIgdb(game.id);

    expect(accodati()).toEqual([
      { source: 'hltb', gameId: game.id },
      { source: 'metacritic', gameId: game.id },
    ]);
  });

  it('rieseguito porta allo stesso stato invece di accumularlo', async () => {
    const game = await createGame();
    mockedFetch.mockResolvedValue(
      igdbMetadata({
        attributes: [{ kind: 'genre', igdbId: 13, name: 'Strategia' }],
      }),
    );

    await enrichGameFromIgdb(game.id);
    await enrichGameFromIgdb(game.id);

    // È la proprietà che il CLAUDE.md impone all'enrichment: le fonti si
    // riaggiornano nel tempo, e un secondo giro non deve duplicare nulla.
    expect(await attributeNames(game.id)).toEqual([{ name: 'Strategia' }]);
  });

  it('toglie gli attributi che IGDB non riporta più', async () => {
    const game = await createGame();
    mockedFetch.mockResolvedValue(
      igdbMetadata({
        attributes: [
          { kind: 'genre', igdbId: 13, name: 'Strategia' },
          { kind: 'theme', igdbId: 17, name: 'Fantasy' },
        ],
      }),
    );
    await enrichGameFromIgdb(game.id);

    mockedFetch.mockResolvedValue(
      igdbMetadata({
        attributes: [{ kind: 'genre', igdbId: 13, name: 'Strategia' }],
      }),
    );
    await enrichGameFromIgdb(game.id);

    expect(await attributeNames(game.id)).toEqual([{ name: 'Strategia' }]);
  });

  it('aggiorna il nome di un attributo rinominato su IGDB', async () => {
    const primo = await createGame();
    mockedFetch.mockResolvedValue(
      igdbMetadata({
        attributes: [{ kind: 'genre', igdbId: 13, name: 'Strategy' }],
      }),
    );
    await enrichGameFromIgdb(primo.id);

    const secondo = await createGame();
    mockedFetch.mockResolvedValue(
      igdbMetadata({
        attributes: [{ kind: 'genre', igdbId: 13, name: 'Strategia' }],
      }),
    );
    await enrichGameFromIgdb(secondo.id);

    // Un solo vocabolo, col nome nuovo: il conflitto su (kind, igdbId) aggiorna
    // invece di ignorare, o resterebbero due righe per lo stesso genere.
    expect(await attributeNames(primo.id)).toEqual([{ name: 'Strategia' }]);
  });

  it('scrive media, autori e link per la pagina del gioco', async () => {
    const game = await createGame();
    mockedFetch.mockResolvedValue(
      igdbMetadata({
        artworkImageIds: ['ar1'],
        screenshotImageIds: ['sc1', 'sc2'],
        videos: [{ videoId: 'yt1', name: 'Trailer' }],
        developers: ['CD Projekt RED'],
        publishers: ['Bandai Namco'],
        websites: [{ type: 'official', url: 'https://example.com' }],
      }),
    );

    await enrichGameFromIgdb(game.id);

    expect(
      await db.query.games.findFirst({ where: eq(schema.games.id, game.id) }),
    ).toMatchObject({
      artworkImageIds: ['ar1'],
      screenshotImageIds: ['sc1', 'sc2'],
      videos: [{ videoId: 'yt1', name: 'Trailer' }],
      developers: ['CD Projekt RED'],
      publishers: ['Bandai Namco'],
      websites: [{ type: 'official', url: 'https://example.com' }],
    });
  });

  it('i giochi legati si riscrivono: rieseguito non accumula, e perde ciò che IGDB ha tolto', async () => {
    // Remake e simili possono non essere in `games`: la riga tiene nome e
    // copertina per mostrarli, e l'`igdbId` per ritrovarli se un giorno ci
    // entrano. Come gli attributi, a ogni giro si riscrivono in blocco.
    const game = await createGame();
    const remake = {
      kind: 'remake' as const,
      igdbId: 500,
      name: 'Castlevania Remake',
      coverImageId: 'c500',
    };
    const padre = {
      kind: 'parent' as const,
      igdbId: 800,
      name: 'Padre',
      coverImageId: null,
    };
    const estesa = {
      kind: 'expanded' as const,
      igdbId: 700,
      name: 'Estesa',
      coverImageId: null,
    };
    const simili = [
      {
        kind: 'similar' as const,
        igdbId: 601,
        name: 'Uno',
        coverImageId: null,
      },
      {
        kind: 'similar' as const,
        igdbId: 602,
        name: 'Due',
        coverImageId: null,
      },
    ];
    mockedFetch.mockResolvedValue(
      igdbMetadata({ related: [remake, ...simili, estesa, padre] }),
    );

    await enrichGameFromIgdb(game.id);
    await enrichGameFromIgdb(game.id);

    const righe = () =>
      db
        .select({
          kind: schema.gameRelated.kind,
          igdbId: schema.gameRelated.igdbId,
          position: schema.gameRelated.position,
        })
        .from(schema.gameRelated)
        .where(eq(schema.gameRelated.gameId, game.id))
        .orderBy(schema.gameRelated.kind, schema.gameRelated.position);

    // La posizione si conta dentro il tipo: il remake è il primo dei remake,
    // e i simili ripartono da zero. L'ordine è quello dell'enum: il padre esce
    // per primo e i simili restano in fondo.
    expect(await righe()).toEqual([
      { kind: 'parent', igdbId: 800, position: 0 },
      { kind: 'remake', igdbId: 500, position: 0 },
      { kind: 'expanded', igdbId: 700, position: 0 },
      { kind: 'similar', igdbId: 601, position: 0 },
      { kind: 'similar', igdbId: 602, position: 1 },
    ]);

    mockedFetch.mockResolvedValue(igdbMetadata({ related: [simili[1]!] }));
    await enrichGameFromIgdb(game.id);

    expect(await righe()).toEqual([
      { kind: 'similar', igdbId: 602, position: 0 },
    ]);
  });

  it("segna not_found quando IGDB non conosce l'id, senza sollevare", async () => {
    const game = await createGame();
    mockedFetch.mockResolvedValue(null);

    const esito = await enrichGameFromIgdb(game.id);

    // Non `failed`: riprovarlo non lo farebbe comparire, e la spazzata deve
    // poterlo lasciare in pace.
    expect(esito).toEqual({ status: 'not_found' });
    expect(await sourceRow(game.id)).toMatchObject({
      status: 'not_found',
      syncedAt: null,
    });
  });

  it('su un errore temporaneo segna failed, rilancia, e non tocca synced_at', async () => {
    const game = await createGame();
    const sincronizzato = ago.days(2);
    await setSource({
      gameId: game.id,
      status: 'ok',
      syncedAt: sincronizzato,
      attemptedAt: sincronizzato,
    });
    mockedFetch.mockRejectedValue(new Error('IGDB games: 503'));

    // Rilanciato di proposito: è BullMQ a decidere se e quando riprovare.
    await expect(enrichGameFromIgdb(game.id)).rejects.toThrow('503');

    const riga = await sourceRow(game.id);
    expect(riga).toMatchObject({ status: 'failed', error: 'IGDB games: 503' });
    // Un fallimento non deve far sembrare fresco un dato vecchio, né vecchio un
    // dato fresco: `synced_at` resta dov'era.
    expect(riga?.syncedAt?.getTime()).toBe(sincronizzato.getTime());
    expect(riga?.attemptedAt?.getTime()).toBeGreaterThan(
      sincronizzato.getTime(),
    );
  });

  it('salta un gioco non risolto senza scrivere la fonte', async () => {
    const game = await createGame({ igdbId: null });

    const esito = await enrichGameFromIgdb(game.id);

    expect(esito).toMatchObject({ status: 'skipped' });
    // Nessuna riga: segnarlo fallito lo farebbe riprovare in eterno, segnarlo
    // sincronizzato sarebbe una bugia.
    expect(await sourceRow(game.id)).toBeUndefined();
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it('salta un gioco inesistente', async () => {
    const esito = await enrichGameFromIgdb(
      '00000000-0000-0000-0000-000000000000',
    );
    expect(esito).toMatchObject({ status: 'skipped' });
  });
});
