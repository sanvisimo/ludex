# Il filtro «Serie»

**Stato: chiuso il 28/12/2026**, dall'utente (branch `feat/serie`); voce
`series` «fatta» nella roadmap. Anticipato dal
[13a](13-ai.md) su richiesta dell'utente: non dipende dall'AI.

## La richiesta

Raggruppare i giochi per serie: Assassin's Creed, BioShock, Shantae, Metroid.
Si fa con un **filtro** in `/backlog`, non con una riga per serie nella lista:
quella chiederebbe di decidere stato, voto e durata di una riga che vale sette
giochi.

## Quale campo di IGDB

Misurato il 28/12/2026 sui 2354 giochi con `igdbId` del database di sviluppo:

| Campo         | Giochi     | Voci distinte | Con almeno due giochi |
| ------------- | ---------- | ------------- | --------------------- |
| `collections` | 1181 (50%) | 720           | 264                   |
| `franchises`  | 571 (24%)  | 291           | 125                   |

**Solo `collections`.** `franchises` aggiungerebbe 91 giochi, segue il marchio
più che la serie (LEGO, DC Comics, Dungeons & Dragons) e Shantae non ce l'ha.

Limiti accettati: un gioco può stare in più serie (_Metroid Prime_ è in
«Metroid» e in «Metroid Prime»), e qualche edizione speciale non ne ha
(_BioShock: Limited Edition_).

## Cosa si fa

1. **Dato**: tipo `series` in `igdb_attributes`, dalla chiamata di dettaglio che
   l'enrichment fa già. Una migration, un valore in più nell'enum.
2. **Giochi già arricchiti**: `pnpm --filter api igdb:series`, 500 id per
   richiesta. Va lanciato una volta anche in produzione, dopo il deploy.
3. **Filtro** su web e mobile, con la ricerca dentro l'elenco. Le playlist lo
   salvano senza altro lavoro: è un id in `attributes`, come generi e temi.
4. **Pagina del gioco**: un badge. Sul web porta al backlog filtrato, sul mobile
   è senza link come gli altri.
5. **«Nella stessa serie»**, sotto «Altre versioni», web e mobile: tutti i giochi
   della serie secondo IGDB, anche quelli che nessuno possiede (chiesto
   dall'utente a lavoro in corso, 28/12/2026). Stanno in `series_games`, un
   elenco per serie e non per gioco. Arrivano dalla chiamata di dettaglio che
   c'è già, e `igdb:series` riempie le serie già salvate.

## Le scelte

- **Una serie alla volta**: gli attributi sono in AND, e «BioShock» più
  «Metroid» darebbe sempre zero. Sceglierne un'altra sostituisce la prima.
- **Si offrono le serie con almeno due giochi** nel backlog. Con uno solo il
  badge si vede, senza link.
- **Niente numero accanto al nome**: il conteggio comprende i «non mi
  interessa», che la lista esclude, e «Bioshock (6)» ne apriva 5.

- **Nella sezione solo i giochi**: fuori DLC, espansioni, raccolte ed edizioni
  speciali (Assassin's Creed: 51 su 108). Solo quelli in catalogo sarebbero
  stati pochi: 468 serie su 762 ne hanno uno.
- **Una fila sola**, in ordine di uscita e senza doppioni, anche per chi sta in
  due serie. Non ripete il padre e le altre versioni, che hanno la loro fila.
- **L'anno sotto il titolo**: IGDB ha schede diverse con lo stesso nome, per
  esempio quattro «BioShock» fra port e versioni per telefono.

## Verifiche

- Test dell'api, del web e di `packages/ui`, tipi e lint: passati il 28/12/2026.
- `igdb:series` sul database di sviluppo: 1287 giochi con una serie su 2586, e
  757 serie con 6747 giochi.
- Web guardato con Playwright, chiaro e scuro, a 1280 e 390 px.
- **Mancano**: l'app mobile su un telefono (nessuno collegato quel giorno) e
  `igdb:series` in produzione, dopo il deploy.

## Dopo, a parte

Una **pagina della serie**. Idea dell'utente del 28/12/2026, non pianificata. I
suoi giochi sono già in `series_games`.
