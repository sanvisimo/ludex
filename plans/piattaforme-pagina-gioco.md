# Le piattaforme nella pagina del gioco

**Stato: in corso dall'11/12/2026.** Branch `feat/piattaforme-pagina-gioco`, da
`main`. Roadmap: `releasePlatforms` in «in corso».

## Perché

Dalla pagina del gioco non si capiva per quali piattaforme è disponibile. Il
dato c'era già: `games.platform_igdb_ids` (9b PSN), le piattaforme su cui IGDB
dice che il gioco è uscito, riempito dall'enrichment e dalla spazzata. Serviva
solo al controllo delle copie, e la pagina non lo riceveva.

## Cosa

- **API**: `findGameDetailById` dà `releasePlatforms`, coppie `{ slug, name }`
  coi nomi e gli slug nostri; `slug` è nullo per le piattaforme fuori tabella
  (Android, iOS…, `outOfTablePlatformName`). Quelle che non sappiamo nominare
  restano fuori: il ripiego «IGDB 170» dell'admin a un utente non dice niente,
  e la prima prova su Terraria lo mostrava. Nullo vuol dire «IGDB non ancora
  passato», lista vuota «IGDB non ne ha».
- **Web**: una sezione «Piattaforme» sotto «Descrizione», un chip per
  piattaforma (`ReleasePlatforms`). Le piattaforme delle tue copie hanno il chip
  pieno con la spunta (e «ce l'hai» per lo screen reader), le altre il contorno.
  Una copia su una piattaforma che IGDB non elenca non aggiunge un chip: la
  sezione dice dove è uscito, le copie hanno il loro pannello.
- **Le icone** (`platformIcon` in `apps/web/lib/platform-family.ts`): la
  tessera colorata di `BrandIcon` per PlayStation, Xbox e Nintendo (dallo
  slug) e per iOS e Android (App Store e Google Play, dal nome: sono senza
  slug); `Monitor` per PC e Mac, di cui non abbiamo i marchi; `Gamepad2` per il
  resto, così ogni chip ne ha una. Sulle tue copie la spunta va in fondo.
- **Le icone dei titoli delle sezioni** (`SectionTitle`, in
  `apps/web/components/section-title.tsx`): una tessera da 20 px come quelle
  dei marchi, viola (`accent5` e il simbolo `accent11`, tratto 2.25: con
  `accent3` nel tema chiaro non si vedeva). Voti della critica `Award`, Copie
  `Library`, Link `Link2`, Descrizione `BookOpen`, Piattaforme `Joystick`,
  Gioco principale `Puzzle`, Altre versioni `Copy`, Giochi simili `Compass`.
  «Quanto dura» e IsThereAnyDeal tengono il loro marchio.
- **Prima prova, scartata**: una riga «Disponibile su …» nella hero, sotto anno
  e autori. Sullo sfondo e accanto ai generi si leggeva male e non si capiva
  che fossero piattaforme (commento dell'utente, 11/12/2026).
- **Niente link a `/backlog`**: lì il filtro delle piattaforme dice dove
  _possiedi_ il gioco, non dove è uscito.
- Il mobile non ha ancora una pagina del gioco: resta fuori.

## Verifiche

- `pnpm --filter api test` (il caso nuovo in `games.test.ts`), lint e
  typecheck.
- La pagina vista nell'app: tema chiaro e scuro, desktop e telefono, anche un
  gioco uscito su molte piattaforme.
