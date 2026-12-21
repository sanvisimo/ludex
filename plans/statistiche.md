# Statistiche

**Proposta del 21/12/2026, non ancora approvata né cominciata.** Messa da
parte dall'utente («per ora pushamo e basta»): quando si riprende, il piano si
riapprova, poi si parte dal passo 1.

Nasce da Pyroblast (vedi [competitors](../docs/competitors.md)): lo storico e
le statistiche piacciono sempre, e i dati per mostrarle li abbiamo già. Il
[Wrapped](wrapped.md) li mostra solo per un anno, e il suo link nella home
compare solo a dicembre. Manca una pagina sempre aperta, coi numeri di sempre.

## Contesto

Letto sul codice il 21/12/2026:

- I calcoli ci sono già in `buildWrapped`
  ([wrapped.ts](../apps/api/src/services/wrapped.ts)), ma per un anno: la CTE
  `played` è scritta dentro la funzione, con le righe di `play_entries` del
  periodo (o, per il 2026, i giochi con l'ultima partita nell'anno).
- Per «sempre» basta sommare tutte le righe di `play_entries`, comprese quelle
  senza giorno («prima di PileCue») e le correzioni a mano, anche negative.
- Le voci del menu utente stanno in `apps/web/src/components/user-menu.tsx`:
  Playlist, Wishlist, Account, Librerie, Admin; nel menu del telefono anche
  Backlog.

## Da Pyroblast

Si prende: i riquadri coi numeri in alto, la classifica per ore con le barre,
le ore per piattaforma, il filtro per piattaforma.

Si lascia: vetrina e totali degli achievement (non li importiamo), la «Gamer
DNA» (è il profilo utente del 13), «Best session» e «This week». I negozi
danno un totale che cresce, non le sessioni, e le ore nuove sono datate al
giorno dell'import, ogni 3–7 giorni secondo il negozio: «questa settimana»
sarebbe sbagliato più spesso che giusto.

## La pagina

`/stats`, «Statistiche», solo da loggati.

1. **Filtro per piattaforma** in alto: «Tutte» e le piattaforme su cui si
   hanno ore.
2. **Quattro numeri**: giochi in libreria, ore totali, in corso (`playing`),
   finiti (`played` + `completed`).
3. **I più giocati di sempre**: i primi 10 con copertina, ore e barra, link
   alla pagina del gioco.
4. **Ore per piattaforma**, a barre.
5. **Generi per ore**, la stessa query del Wrapped.
6. Stato vuoto per chi non ha ancora ore, skeleton durante il caricamento.

Regole uguali al Wrapped, così i numeri tornano: i giochi nascosti non
contano, un gioco va sulla piattaforma della copia con più ore, il filtro
tiene i giochi assegnati a quella piattaforma.

Voce «Statistiche» nel menu utente dopo Wishlist, su desktop e nel menu del
telefono. Il mobile dopo, con le sue schermate, come il Wrapped.

## Codice

- `played` diventa una funzione con un periodo (un anno, o sempre); il Wrapped
  la usa com'è oggi.
- `services/stats.ts` con `buildStats(userId, platform?)`, e la rotta
  `stats.get({ platform? })` in `packages/contracts`.
- Test contro Postgres: le righe senza giorno contano, una correzione
  negativa abbassa il totale, i nascosti restano fuori, il filtro per
  piattaforma, e il Wrapped dà gli stessi numeri di prima.

## Passi

1. Branch `feat/statistiche` da `main`; voce `stats` «in corso» nella roadmap
   (`apps/web/lib/roadmap.ts` e i due file dei messaggi).
2. **Wireframe** in Excalidraw (`statistiche.excalidraw`), corretto finché la
   struttura non è approvata.
3. API e test (`pnpm --filter api test`).
4. Pagina web; screenshot in tema chiaro e scuro, desktop e telefono, e
   correzioni su quello che si vede.
5. PR.

## Ordine

Proposto: subito, prima del mobile, come seguito del Wrapped sugli stessi
dati. Da decidere quando si riprende.
