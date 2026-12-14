import type { LinkableStore, Store } from './vocabulary';

/**
 * L'URL della pagina del gioco su un negozio, per una copia.
 *
 * `storePage` è ciò che l'import ha salvato su `ownerships.store_page`: il
 * pezzo di indirizzo che il negozio dà, non l'URL intero. Si compone qui, al
 * momento di mostrarlo, come le copertine IGDB: web e mobile chiamano la stessa
 * funzione, e un negozio che cambia la forma dei suoi indirizzi si corregge in
 * un punto solo, senza riscrivere le righe.
 *
 * Le regole vengono dal probe del 30/09/2026, in `docs/negozi.md` («Il link
 * alla pagina del gioco»):
 *
 * - **Steam**: `app/{appid}`.
 * - **GOG**: l'`url` del prodotto (`/en/game/…`), **non** lo `slug`, che a
 *   volte porta sull'elenco dei giochi. Un prodotto senza `url` porta alla
 *   libreria dell'utente, dove il gioco c'è di sicuro.
 * - **PSN**: `product/{productId}` per gli acquisti, `concept/{conceptId}` per
 *   i dischi. Nella regione italiana, l'unica provata.
 * - **Epic**: lo slug della pagina non sta nei nostri dati. Niente link.
 * - **Amazon**: non ha una pagina pubblica per gioco. Niente link.
 * - **EA** (9c): `storePage` è `{serie}/{slug}`, e la copia ne usa lo slug sul
 *   catalogo di EA, `store.ea.com/commerce/app/products/{slug}`. Giusto su 44
 *   giochi su 44 e dice «posseduto», che è ciò che serve a una copia. Il
 *   catalogo dichiara i soli mercati US e CN: se un giorno si chiude, la regola
 *   cambia qui. La card «Links» usa invece ea.com: vedi `storeGameUrl`.
 * - **Xbox** (9e): `storePage` è il `productId`, e la pagina è quella del
 *   negozio di xbox.com, la stessa della card «Links».
 *
 * Nullo = l'icona del negozio senza link.
 */
export function storePageUrl(
  store: Store | null,
  storePage: string | null,
): string | null {
  switch (store) {
    case 'steam':
      return storePage ? `https://store.steampowered.com/${storePage}` : null;
    case 'gog':
      return storePage
        ? `https://www.gog.com${storePage}`
        : 'https://www.gog.com/en/account';
    case 'psn':
      return storePage
        ? `https://store.playstation.com/it-it/${storePage}`
        : null;
    case 'ea': {
      // Lo slug è l'ultimo pezzo: la serie davanti serve solo a ea.com.
      const slug = storePage?.split('/').pop();
      return slug ? `https://store.ea.com/commerce/app/products/${slug}` : null;
    }
    case 'xbox':
      return storePage
        ? `https://www.xbox.com/games/store/x/${storePage}`
        : null;
    case 'nintendo':
      // L'nsuid europeo, dalla wishlist: la libreria della 9d non ne scrive.
      return storePage && /^70\d{12}$/.test(storePage)
        ? `https://ec.nintendo.com/IT/it/titles/${storePage}`
        : null;
    default:
      return null;
  }
}

/**
 * La pagina di un gioco su un negozio, per la card «Links» della scheda.
 *
 * Diversa da `storePageUrl`, che parte da una copia: qui il gioco è quello del
 * catalogo, e di un negozio si sa l'id (`external_ids`) e, se qualcuno ce l'ha
 * importato, la pagina che il negozio stesso ha dato. Prima quella, poi la
 * forma che si ricava dall'id dove è nota (docs/negozi.md): Steam per appid,
 * PSN per concept (gli id numerici sono concept), Xbox per id prodotto.
 *
 * **EA fa eccezione**: qui va la pagina di ea.com per le persone,
 * `/games/{serie}/{slug}`, e non il catalogo della copia. La serie sta solo
 * nella pagina salvata dall'import: senza, niente link. Misurata il 13/10/2026,
 * giusta su 41 giochi su 44; i tre di altri editori (_SteamWorld Dig_,
 * _Syberia II_, _Nox_) su ea.com una pagina non ce l'hanno, e danno 404.
 *
 * Nullo dove un link ufficiale non c'è: GOG dall'id da solo non dà una pagina
 * (gogdb.org non è GOG, e qui sta scritto «GOG»), Epic, Amazon e Nintendo
 * nemmeno. Chi mostra salta quei negozi.
 */
export function storeGameUrl(
  store: Store,
  externalId: string,
  storePage: string | null,
): string | null {
  if (store === 'ea') {
    return storePage?.includes('/')
      ? `https://www.ea.com/games/${storePage}`
      : null;
  }
  // `storePageUrl` dà a GOG senza pagina il login dell'utente: qui non vale.
  if (storePage) return storePageUrl(store, storePage);
  switch (store) {
    case 'steam':
      return storePageUrl('steam', `app/${externalId}`);
    case 'psn':
      return /^\d+$/.test(externalId)
        ? storePageUrl('psn', `concept/${externalId}`)
        : null;
    case 'xbox':
      return storePageUrl('xbox', externalId);
    default:
      return null;
  }
}

/**
 * La copertina di una voce che non è un gioco: uno scarto d'import.
 *
 * Una voce non risolta non ha `games` né IGDB, e quindi nessuna copertina sua:
 * l'unica immagine è quella che il negozio manda, salvata dall'import in
 * `unresolved_imports.image_url`. **Steam fa eccezione**: la sua CDN è
 * pubblica e si compone dall'appid (`library_600x900`, la verticale), senza
 * una chiamata in più. Provata aperta su due appid il 02/10/2026. Ma per i
 * giochi nuovi quell'indirizzo non c'è (le immagini stanno in cartelle con un
 * codice, 15/10/2026): lì l'import Steam salva l'indirizzo vero, e vince.
 *
 * Nullo = niente copertina, e la riga mostra l'icona del negozio. Un'immagine
 * che non si carica la gestisce chi la mostra: prima `storeCoverFallbackUrl`,
 * poi lo stesso ripiego.
 */
export function storeCoverUrl(
  store: Store,
  externalId: string,
  imageUrl: string | null,
): string | null {
  if (store === 'steam') {
    return (
      imageUrl ??
      `https://cdn.cloudflare.steamstatic.com/steam/apps/${externalId}/library_600x900.jpg`
    );
  }
  return imageUrl;
}

/**
 * La seconda prova, se la copertina non si carica: su Steam l'immagine
 * orizzontale all'indirizzo vecchio. I giochi vecchi e ritirati dallo store la
 * verticale non l'hanno mai avuta, l'orizzontale sì (_Moonrise_, _System Shock:
 * Classic_, misurato il 15/10/2026). Nullo sugli altri negozi.
 */
export function storeCoverFallbackUrl(
  store: Store,
  externalId: string,
): string | null {
  return store === 'steam'
    ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${externalId}/header.jpg`
    : null;
}

/**
 * Un negozio che si collega con un login nel browser e un copia-incolla: tutti
 * i collegabili tranne Steam, che ha il suo modo (il QR o il profilo), e Xbox,
 * che ha un codice da confermare (9e).
 */
export type GuidedStore = Exclude<LinkableStore, 'steam' | 'xbox'>;

/** `ok`: sembra quello giusto. `wrong`: non sembra. Nullo: il campo è vuoto. */
export type PastedLoginCheck = 'ok' | 'wrong' | null;

/**
 * Quello che l'utente ha incollato **sembra** quello che ci serve?
 *
 * Un suggerimento per chi sta incollando, mentre incolla: non decide niente e non
 * blocca il pulsante. Il server resta quello che accetta o rifiuta, con i suoi
 * parser (`parseGogAuthCode` & co. in `apps/api`), e nessuna richiesta parte da
 * qui. Per questo **non deve essere più severa del server**: un indirizzo che il
 * server accetterebbe e che qui risulta «sbagliato» manderebbe l'utente a
 * riprovare per niente. Le regole sono le stesse, scritte con espressioni
 * regolari e non con `URL` — su React Native `searchParams` non è implementato —
 * e `apps/api/src/external/paste-check.test.ts` le confronta con i parser veri.
 *
 * Il caso per cui esiste è Nintendo, dove il pulsante finale **non si clicca**
 * (punta a `npf…://`, che il browser non apre) e si copia il suo indirizzo: chi
 * incolla l'indirizzo della pagina invece di quello del link lo vede subito.
 */
export function checkPastedLogin(
  store: GuidedStore,
  input: string,
): PastedLoginCheck {
  const text = input.trim();
  if (!text) return null;

  const param = (name: string) =>
    new RegExp(`[?&#]${name.replace(/\./g, '\\.')}=[^&\\s#]+`).test(text);
  const isUrl = /^https?:\/\//i.test(text);
  const unquoted = text.replace(/^"|"$/g, '');

  const jsonField = (field: string): boolean => {
    if (!text.startsWith('{')) return false;
    try {
      const value = (JSON.parse(text) as Record<string, unknown>)[field];
      return typeof value === 'string' && value.length > 0;
    } catch {
      return false;
    }
  };

  let ok: boolean;
  switch (store) {
    case 'nintendo':
      ok =
        /session_token_code=[^&\s]+/.test(text) &&
        /[#&?]state=[^&\s]+/.test(text);
      break;
    case 'gog':
      ok = isUrl ? param('code') : /^[\w-]{20,}$/.test(text);
      break;
    case 'epic':
      ok = text.startsWith('{')
        ? jsonField('authorizationCode')
        : /^[0-9a-f]{32}$/i.test(unquoted);
      break;
    case 'amazon':
      ok = isUrl
        ? param('openid.oa2.authorization_code')
        : /^[A-Za-z0-9._-]{10,}$/.test(text);
      break;
    case 'psn':
      ok = text.startsWith('{')
        ? jsonField('npsso')
        : /^[\w-]{40,}$/.test(unquoted);
      break;
    case 'ea':
      // Solo il JSON intero, come `parseEaToken`: la scadenza sta lì dentro.
      ok = jsonField('access_token');
      break;
  }
  return ok ? 'ok' : 'wrong';
}
