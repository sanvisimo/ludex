# Amici e pagina profilo

**Stato: idea, scritta il 15/12/2026. Nessun codice.** Nella roadmap `friends`
e `publicProfile` restano «idea». Prima si chiude M5 del
[mobile](mobile.md); la posizione nell'[ordine di
lavoro](../docs/ordine-sviluppo.md) non è ancora decisa.

## Perché insieme

Amici e profilo sono la stessa pagina vista da due pubblici diversi:

- **la pagina dell'amico è il profilo**, visibile solo agli amici. Due lotti
  separati farebbero due pagine da fondere poi;
- **la privacy è una sola**: il profilo promette «cosa ci finisce lo scegli
  tu, voce per voce», gli amici chiedono la stessa scelta. Ogni voce ha tre
  livelli: **nessuno / amici / tutti**.

## Il gancio con «cosa gioco adesso»

Ludex non è un tracker: un feed delle attività degli amici è lo stesso social
che [competitors](../docs/competitors.md) rimprovera a Grouvee. Gli amici
entrano perché rispondono a **«cosa giochiamo insieme stasera»**: i giochi che
abbiamo entrambi, sulla stessa piattaforma, giocabili insieme.

## Cosa manca oggi

- **Un'identità verso gli altri**: Better Auth ha solo nome ed email, niente
  nome utente.
- **Impostazioni di privacy**: non esistono.
- **Le modalità multigiocatore**: c'è solo `hltbHasCoop` da HLTB; le
  `game_modes` e le `multiplayer_modes` di IGDB non le salviamo.

## Passo 1 — Amici, profilo visibile solo agli amici

1. **Invito con un link**, accettato da entrambi, come la condivisione della
   [15d](15d-condivisione.md). Niente nome utente, niente ricerca degli
   utenti, niente richieste da sconosciuti.
2. **Tabella `friendships`**: le due persone, lo stato (in attesa,
   accettata), le date. Togliere un amico vale per entrambi.
3. **Privacy coi tre livelli**, default chiuso; «tutti» non è ancora
   sceglibile. Al primo giro due voci: «i giochi che possiedo» (per i giochi
   in comune) e «cosa sto giocando» (lo stato `playing`). Nascosti ed
   `excluded` mai visibili.
4. **I giochi in comune** con un amico: JOIN dei due backlog in SQL, filtrati
   per piattaforma e per multigiocatore. Niente pannello completo dei filtri:
   se servirà, c'è `BacklogQuery`.
5. **Le modalità multigiocatore da IGDB** (co-op online e locale)
   nell'enrichment, col recupero per i giochi già presenti.
6. **La pagina del profilo e `/amici`**: l'elenco, l'invito, e per ogni
   amico il suo profilo coi giochi in comune. Wireframe Excalidraw prima del
   codice.

Fuori dal passo 1: il feed delle attività, le notifiche, la ricerca per nome,
l'amico dentro il motore decisionale (è il 13).

## Passo 2 — L'apertura a «tutti», con la 15f B

Si attiva il livello «tutti» e si decide l'indirizzo pubblico: un nome utente
(da scegliere e moderare) o un link con un token come la 15d. Si decide
**insieme alla 15f B** (le playlist aperte pubbliche: trovarle, segnalarle,
il nome di chi le fa), perché l'identità pubblica è una sola e la playlist
pubblica di qualcuno porta al suo profilo.

## Da decidere

- **Dove sta nell'ordine.** La proposta del 15/12: mobile → 13a (con le
  [piattaforme dell'utente](piattaforme-dell-utente.md)) e 13b → tag in
  blocco → 13c → amici e profilo, passo 1 e poi passo 2 con la 15f B → il
  catalogo con i filtri. Le notifiche e i numeri che aprono un filtro dove
  c'è un buco.
- **Se il feed «cosa stanno giocando»** entra nel passo 1 o resta fuori.
