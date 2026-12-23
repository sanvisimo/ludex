> **Modifica gli `AGENTS.md`, non i `CLAUDE.md`.** I `CLAUDE.md` contengono solo `@AGENTS.md` e servono a Claude Code, che con il puntatore importa questo file.

## Metodo di lavoro

**Prima analisi, poi decisione, poi codice.** Non scrivere né modificare codice
prima di aver analizzato ciò che si sta per toccare e aver concordato
l'approccio. Vale anche per le modifiche che sembrano banali: se non è stata
analizzata, non si scrive.

- Analizza in sola lettura e presenta un piano breve: cosa si è trovato,
  l'approccio, le alternative rilevanti e le verifiche proporzionate.
- Attendi la mia approvazione esplicita prima di modificare file. Domande,
  feedback e discussioni sulle alternative non autorizzano automaticamente
  l'implementazione.
- Dopo l'approvazione, controlla non ci siano modifiche, nel caso chiedi cosa
  fare. Allinea main ad origin e crea un branch dedicato prima di iniziare lo
  sviluppo.
- Esegui il piano sul branch dedicato senza chiedere conferma per ogni
  passaggio ordinario.
- Se cambia l'approccio o l'ambito, aggiorna il piano e attendi una nuova
  approvazione.

**Una schermata nuova o rifatta si vede prima del codice.** Correggere una
schermata già scritta vuol dire riscriverla, quindi la struttura si decide
prima, dove costa poco:

1. si parte dalla schermata che c'è e dai commenti dell'utente, con uno
   screenshot;
2. una proposta scritta, punto per punto sui commenti, e un **wireframe a bassa
   fedeltà** (Excalidraw: rettangoli ed etichette, niente stile). Si corregge
   lì finché la struttura non è approvata;
3. il codice, una volta sola. L'aspetto si rifinisce sulla pagina vera, senza
   rimettere in discussione la struttura.

Il Design canvas, cioè i mockup ad alta fedeltà, solo se l'utente lo chiede:
costa quanto il codice.

**Sulla grafica la semplicità vale per la struttura, non per la cura.** «La
soluzione più diretta, niente di non richiesto» riguarda cosa c'è nella
schermata: sezioni, campi, azioni. Non riguarda com'è fatta. Spaziature,
gerarchia dei testi, allineamenti, stati (hover, vuoto, caricamento, errore) e
tema scuro fanno parte del lavoro anche se nessuno li nomina. Una schermata che
funziona ma è piatta non è finita.

**Una schermata si consegna dopo averla guardata.** Prima di dirla pronta la si
apre nell'app vera e la si fotografa: tema chiaro e scuro, larghezza desktop e
telefono. Poi la si corregge su quello che si vede, per qualche giro. Che il
codice compili non dice niente sul suo aspetto. Con la consegna vanno gli
screenshot finali.

**Se la direzione visiva è aperta, fino a tre varianti.** Quando l'utente chiede
un aspetto senza fissarlo («più leggibile», «più curata»), si propongono fino a
tre varianti diverse davvero, non tre sfumature della stessa idea. Ognuna ha uno
screenshot e una riga su cosa la distingue. Se l'utente dà un riferimento, per
esempio lo screenshot di un'altra app, si parte da lì e si dice cosa se ne
prende.

**Un lotto si chiude quando l'utente dice che è pronto**, non quando sono
fatti i passi del piano. I commenti che arrivano vedendolo in uso sono ancora
quel lotto: si aggiungono al suo piano, non ne aprono uno nuovo.

**I piani stanno in `plans/`**, uno per lotto, col nome del lotto
(`12a-design-system.md`). La modalità piano li scrive altrove, fuori dal repo:
a decisione presa il piano si sposta qui, e da qui si aggiorna mentre il lotto
procede — le verifiche che rimandava, le cose misurate che l'hanno smentito,
l'ordine cambiato in corsa. Un piano che vive solo nell'area di lavoro dell'agente è
un piano che nessun altro vede e che sparisce cambiando macchina; e siccome
sta nel repo, i link ai file sono relativi a `plans/`, cioè `../`.

**La roadmap pubblica si aggiorna con lo sviluppo** (`apps/web/lib/roadmap.ts` e i
due file dei messaggi): una voce passa a «in corso» **quando il lavoro comincia**
— se non c'è ancora, ci entra direttamente lì —, a «fatto» quando l'utente dice
che il lotto è pronto, e una feature decisa ma non ancora cominciata sta in «in
arrivo». Vale per ciò che chi usa l'app vede; il lavoro interno (refactor, test,
documentazione) non ci va.

## Commenti nel codice

- Solo per un vincolo che il codice non dice da sé: un bug evitato, una
  regola esterna, un compromesso voluto.
- Niente commenti che dicono dove sta una cosa nella pagina, cosa fa il
  codice o com'era prima: la storia sta nel git e in `plans/`.
- Quando tocchi un file, togli i commenti di questo tipo che trovi lì.

---

## Cos'è questo progetto

Game library manager multi-piattaforma. **Non è un tracker**: il cuore è un motore
decisionale che risponde a "cosa gioco adesso" in base a tempo disponibile,
piattaforma e mood. Ogni feature va valutata rispetto a questo obiettivo — se non
aiuta a decidere cosa giocare, è secondaria.

Nasce dall'assenza di un equivalente mobile di Playnite.

## Stack

- **Backend**: **Hono**, Drizzle ORM, PostgreSQL + pgvector
- **API layer**: **oRPC** — tipizzazione end-to-end tra backend e client, senza codegen
- **Auth**: **Better Auth**. Il suo core è un handler `fetch` standard, quindi su
  Hono si monta nativamente senza adapter. Vincolo fermo: gli utenti stanno **nel
  nostro Postgres** (per questo Clerk è escluso).
- **Job queue**: BullMQ + Redis
- **Web**: TanStack Start (Vite) + React
- **Mobile**: Expo + React Native
- **Monorepo**: pnpm + Turborepo
- **LLM**: nessun provider vincolato (Anthropic, OpenAI, llama locale o altro). Il
  provider sta dietro un'interfaccia interna stretta, la scelta si fa allo step 13
  **misurando**: qualità e costo di due o tre modelli sulle stesse richieste vere,
  non per preferenza a priori.

I due usi dell'LLM **non sono sostituibili allo stesso modo**:

- **Ragionamento**: provider intercambiabile a costo quasi nullo.
- **Embedding**: cambiarlo significa cambiare la dimensione della colonna vettoriale
  e **rigenerare gli embedding di tutta la tabella `games`**. Va quindi salvato
  accanto al vettore _quale modello l'ha prodotto_, così la migrazione resta
  gestibile. Nota: Anthropic non espone un endpoint di embeddings.

Tutto TypeScript/Node, per preferenza e non per divieto: un altro linguaggio
(per esempio un servizio Python) entra se porta qualcosa che in TypeScript non
c'è o costerebbe molto di più, e allora si aggiorna questo file. Vale per ogni
scelta scritta qui: se le cose cambiano, cambia anche il file.

**Scelte già scartate, da non riproporre senza una ragione nuova**: NestJS, Express, tRPC (sostituito da
oRPC), Prisma, backend Python, fine-tuning, Base UI + shadcn, react-strict-dom,
NativeWind, gluestack-ui, Panda CSS, DTCG / Style Dictionary. Le ragioni sono in
[docs/scelte-scartate.md](docs/scelte-scartate.md).

## Dove sta il resto

Questo file tiene solo ciò che serve sempre. Il resto:

- **AGENTS.md di cartella**, caricati da soli quando si lavora lì:
  [apps/api](apps/api/AGENTS.md) (fonti esterne, enrichment, arnesi),
  [apps/web](apps/web/AGENTS.md) (build, guscio, `/backlog`, schermate),
  [packages/ui](packages/ui/AGENTS.md) (design system, identità, componenti).
- **`docs/`, da leggere prima di toccare l'argomento**:

| Argomento                                                         | File                                               |
| ----------------------------------------------------------------- | -------------------------------------------------- |
| `games`, `backlog`, `game_type`, voti della critica, tag          | [docs/modello-dati.md](docs/modello-dati.md)       |
| import, possessi, account, scarti, nascondere, togliere una copia | [docs/import-librerie.md](docs/import-librerie.md) |
| i singoli negozi, token, aggiornamento automatico                 | [docs/negozi.md](docs/negozi.md)                   |
| gli step, uno per uno, con cosa contengono                        | [docs/ordine-sviluppo.md](docs/ordine-sviluppo.md) |
| le scelte tecniche scartate                                       | [docs/scelte-scartate.md](docs/scelte-scartate.md) |
| i concorrenti e cosa li separa da Ludex                           | [docs/competitors.md](docs/competitors.md)         |
| il server di produzione: accesso, deploy, log, backup             | [docs/vps.md](docs/vps.md)                         |

## Struttura del monorepo

| Workspace            | Contenuto                                                           |
| -------------------- | ------------------------------------------------------------------- |
| `apps/api`           | Hono. Contiene **due entrypoint**: server HTTP e worker BullMQ      |
| `apps/web`           | TanStack Start (Vite), applicazione web                             |
| `apps/mobile`        | Expo / React Native                                                 |
| `packages/db`        | schema Drizzle + client, **unica fonte di verità**. Dipendenze Node |
| `packages/auth`      | istanza Better Auth (server) + `authClient` per web e mobile        |
| `packages/contracts` | router oRPC + schemi Zod condivisi                                  |
| `packages/ui`        | Tamagui, design system condiviso fra web e mobile                   |

Regole di confine:

- **I job BullMQ non girano nel processo che serve le richieste HTTP.** Stesso
  codebase `apps/api`, due file di ingresso: `server.ts` avvia Hono, `worker.ts`
  crea i Worker BullMQ e non espone HTTP. Entrambi importano le stesse funzioni di
  servizio. Serve a scalare e deployare le due cose separatamente: uno scrape
  pesante non deve degradare le API. In sviluppo si lanciano insieme.
- **`apps/mobile` non importa mai `packages/db`**, o il driver Postgres finisce nel
  bundle React Native. Se serve un tipo derivato dallo schema, va ri-esportato come
  tipo puro da `packages/contracts`.
- **Web e mobile condividono i componenti UI tramite `packages/ui`** (Tamagui),
  e condividono i componenti, **non le schermate**: sidebar, tabella densa e
  pannello dei filtri su un telefono diventano bottom tab, lista a schede e
  bottom sheet. `packages/ui` dipende da React e Tamagui e da nient'altro: niente
  router del web (`@tanstack/react-router`, `@tanstack/react-start`), che su
  React Native non esiste, e niente `@repo/contracts` né
  `@repo/db`, perché un componente che conosce `BacklogEntry` è una schermata e
  sta nell'app.

Le due regole su `packages/ui` e `apps/mobile` non sono solo scritte qui: le fa
rispettare `pnpm lint`, con `no-restricted-imports` in
`packages/eslint-config/boundaries.js`.

**Una React sola in tutto il repo**, alla versione che fissa la SDK di Expo:
`overrides` in `pnpm-workspace.yaml`. Metro compila il sorgente di `packages/ui`
risolvendone gli import dalla sua cartella, e due versioni nel repo diventano due
React nel bundle mobile, che rompono gli hook. Si alza insieme alla SDK.

**`apps/mobile` è in costruzione** (`plans/mobile.md`): Expo Router, login con
il plugin Expo di Better Auth (il cookie nel portachiavi, rimandato a mano anche
alle chiamate oRPC), testi propri in `apps/mobile/messages`. `pnpm --filter
mobile start` legge il `.env` della radice.

## Architettura del layer di raccomandazione

RAG, non fine-tuning. Il prompt si costruisce a runtime interrogando il DB
(profilo utente + backlog + metadata arricchiti).

Divisione delle responsabilità — è la regola più importante del progetto:

| Livello       | Responsabilità                                             |
| ------------- | ---------------------------------------------------------- |
| SQL           | filtri hard (`userId`, stato backlog, piattaforma, durata) |
| Vector search | ranking semantico sui candidati                            |
| LLM           | ragionamento contestuale sul set risultante                |

Non spostare i filtri hard nel vector search e non delegare all'LLM lavoro che
SQL può fare in modo deterministico.

## Modello dati, in breve

Le regole complete e il perché sono in [docs/modello-dati.md](docs/modello-dati.md)
e [docs/import-librerie.md](docs/import-librerie.md). Queste valgono sempre:

- **`games` è condivisa fra tutti gli utenti**: UUID interno, `igdbId` unique come
  chiave canonica, e gli id dei negozi in `external_ids`, mai come colonne. Il
  filtro per utente è una **JOIN `backlog` → `games`**, mai `userId` su `games`.
- **Nessuna query può assumere che i metadata siano popolati**: un gioco senza
  `igdbId` è solo non ancora risolto.
- **Una riga di `games` non si cancella**: le FK sono in cascade e si
  porterebbero via i backlog di tutti gli utenti. Unica eccezione, la riga
  assorbita da una fusione (11b), cancellata dopo aver spostato tutto: vedi
  [docs/modello-dati.md](docs/modello-dati.md).
- **`backlog` = possesso**: una riga per gioco e utente, con stato e voto. Le
  copie stanno in `ownerships` (piattaforma, negozio, account, supporto,
  abbonamento). La wishlist è una tabella a parte (step 15).
- **Stati**: `backlog` / `playing` / `played` / `completed` / `dropped` /
  `excluded`. `completed` è il 100%, il platinato, oltre `played`; nessun import
  lo imposta. `excluded` è un giudizio sul gioco; nascondere (`hidden_at`) è una preferenza di
  vista. Non vanno fusi.
- **Niente si cancella per non vederlo**: il prossimo import lo ricreerebbe. Si
  nasconde con `hidden_at`, e una copia tolta si ricorda in
  `ownership_rejections`.
- **I voti della critica** stanno in `game_scores`, per gioco, fonte e
  piattaforma. Non si traducono e non si mediano.
- **Generi e temi IGDB** stanno su `games`; **tag e categorie dell'utente** sono
  per utente, in `user_tags`.

## Ordine di sviluppo

Il dettaglio di ogni step è in [docs/ordine-sviluppo.md](docs/ordine-sviluppo.md).

1. Registrazione e auth
2. Inserimento manuale + prima UI web, con ricerca IGDB
3. Recupero dati esterni: enrichment, IGDB per primo, pipeline BullMQ
4. Import libreria Steam
5. Modifica del gioco: voto, note, tag, possessi
6. Recupero HLTB
7. Filtraggio
8. OpenCritic e Metacritic
9. Altre librerie: 9a GOG, Epic, Amazon · 9b PSN · 9c EA · 9d Nintendo ·
   9e Xbox · 9f Steam con login e Family
10. Import da file CSV — **fatto il 19/10/2026**
11. Admin: 11a ruolo, dati mancanti, scarti, segnalati, utenti · 11b fusione
    di due giochi
12. UI
13. AI: raccomandazione, provider LLM, embedding
14. Gestione abbonamenti
15. Playlist, wishlist e gioco a caso: 15a Playlist (filtri del backlog
    salvati con un nome, per prima) · 15b Wishlist (riusa la tabella delle
    playlist) · 15c Gioco a caso (un pulsante in `/backlog`) · 15d Condivisione
    delle playlist (un link pubblico) · 15e Wishlist dei negozi (Steam, GOG, PSN)
    · 15f Playlist aperte: A scelte a mano, ordinate e con link · B pubbliche
16. Cancellazione ed esportazione dell'account

Poi il mobile. I numeri sono nomi e non si rinumerano: **quello che resta si fa
in quest'ordine** (09/10/2026, aggiornato il 22/10, il 16/11, l'11/12 e il
14/12; il rilascio è fatto dall'08/11, il mobile è anticipato e in corso dal
16/11, il Wrapped coi tempi di gioco passa davanti dall'11/12) — Wrapped ·
mobile ·
13a e 13b · tag in blocco · 13c · poi le
parti pubbliche (15f B, catalogo con i filtri) (la 15e e la 9c sono fatte dal 13/10/2026, i link della pagina del gioco e il gioco a caso dal filtro dal 16/10, l'import CSV dal 19/10, Xbox e gli abbonamenti (14) dal 21/10, i badge della pagina del gioco dal 22/10, le playlist aperte (15f A, anticipate) dal 30/10; `criticMax` e la fonte del voto, anticipati, dall'11/12; la wishlist Nintendo, anticipata, dal 14/12; la wishlist Xbox, anticipata, dal 15/12), con le
ragioni in [docs/ordine-sviluppo.md](docs/ordine-sviluppo.md). Non anticipare
step successivi: se una feature appartiene allo step 13, non implementarla
mentre si lavora sulla 9c.

## Note operative

### Test

`pnpm test` (turbo) oppure `pnpm --filter api test`. Vitest, e **contro un Postgres
vero**: la logica che conta è fatta di upsert, vincoli unique e predicati con
LEFT JOIN, quindi mockare il DB testerebbe il mock. Le fonti esterne si stubbano
invece al confine del modulo di servizio — non su `fetch`, o ci si porta dietro il
rate limiter e il token in cache del client vero.

Il database è `ludex_test` (`TEST_DATABASE_URL`), nello stesso container. Lo crea
e lo migra il global setup, non serve prepararlo a mano; `test/env.ts` si rifiuta
di partire se punta allo stesso database dello sviluppo.

Tre cose del setup che non si indovinano rileggendolo:

- `DATABASE_URL` viene dirottata nel **config** di vitest, non in un setup file:
  `@repo/db` apre la connessione al momento dell'import, e qualunque altro punto
  sarebbe una corsa con gli import dei file di test.
- `platforms` è esclusa dal troncamento fra un caso e l'altro: è dato di
  riferimento seedato da una migration, e troncarlo lascerebbe un database rotto,
  non pulito. Ogni nuova tabella seedata va aggiunta a quella lista.
- `fileParallelism` è spento: i file condividono un database solo e si
  troncherebbero le tabelle a vicenda.

Niente inseguimento della copertura: si testano le scritture idempotenti e la
risoluzione dell'identità dei giochi, che sono le cose che rompendosi corrompono
dati condivisi fra tutti gli utenti.

`apps/web` ha un banco suo e piccolo: Vitest in Node sulla sola logica pura di
`lib/` (`pnpm --filter web test`). Nessun test di componenti, e nessun database.

`packages/ui` si testa diversamente, e per la ragione simmetrica: ciò che conta lì
sono stili calcolati, focus da tastiera e contrasto, che jsdom non calcola. Quindi
`pnpm --filter @repo/ui test` monta ogni storia in Chromium (vedi
[packages/ui/AGENTS.md](packages/ui/AGENTS.md)). I test verificano comportamento
e accessibilità, **non le misure**: uno
Switch alto 29 invece di 18 li passava tutti. Per quello c'è Chromatic.

### Ambiente

Node ≥ 24, pnpm 12, Docker. Primo avvio:

```bash
cp .env.example .env   # e genera BETTER_AUTH_SECRET con: openssl rand -base64 32
pnpm install
pnpm db:up             # Postgres e Redis in Docker
pnpm db:migrate
pnpm dev
```

Il `.env` sta **alla radice del repo** e lo leggono tutti i workspace: i task turbo
girano con cwd = cartella del package, quindi il path è sempre `../../.env`.

Porte: web 8085, api 3005, dashboard delle code 3002, Postgres **5435** e Redis
**6380** sull'host (le 5432-5434 e la 6379 sono occupate da altri progetti),
Mailpit 1025 (SMTP) e **8035**, dove si leggono le email che l'app spedisce in
sviluppo: verifica, recupero password, cambio email. Un
`REDIS_URL` rimasto sulla 6379 non dà errore: si collega al Redis dell'altro
progetto, e server e worker lavorano su una coda vuota.

### Comandi

| Comando                          | Cosa fa                                   |
| -------------------------------- | ----------------------------------------- |
| `pnpm dev`                       | avvia tutto (turbo), Metro compreso       |
| `pnpm lint` / `pnpm check-types` | lint e typecheck sul monorepo             |
| `pnpm test`                      | vitest sul monorepo (serve Postgres su)   |
| `pnpm db:up` / `pnpm db:down`    | Postgres, Redis e Mailpit in Docker       |
| `pnpm db:generate`               | genera la migration dal diff dello schema |
| `pnpm db:migrate`                | applica le migration                      |
| `pnpm db:studio`                 | Drizzle Studio                            |
| `pnpm auth:generate`             | rigenera lo schema Better Auth            |
| `pnpm --filter @repo/ui dev`     | Storybook, il banco del design system     |
| `pnpm --filter @repo/ui test`    | le storie in Chromium, con axe            |
| `pnpm --filter web test`         | la logica pura di `apps/web/lib`          |
| `pnpm --filter mobile start`     | solo Metro per l'app Expo                 |
| `pnpm build:android`             | l'APK di release, con la nostra chiave    |

Gli arnesi che si lanciano a mano dal workspace `api` (probe, backfill, dashboard
delle code) sono in [apps/api/AGENTS.md](apps/api/AGENTS.md).

Le variabili d'ambiente nuove vanno dichiarate anche in `globalEnv` dentro
`turbo.json`, altrimenti il lint fallisce e la cache di turbo non le considera.

### Schema

`packages/db/src/schema/auth.ts` è **generato** da `pnpm auth:generate` e viene
riscritto per intero: non modificarlo a mano e non metterci le nostre tabelle.
Quelle vanno in file propri dentro `src/schema/`, riesportati da `schema/index.ts`.
Le migration le produce **solo drizzle-kit**.
