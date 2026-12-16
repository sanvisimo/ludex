import type { GuidedStore } from '@repo/contracts';

/**
 * Dove stanno, fra i passi del collegamento, le cose che non sono testo.
 *
 * I passi in sé sono nei messaggi (`account.stores.<negozio>.steps`), una frase
 * per azione e l'**ultimo è sempre «incolla»**, con il campo. Qui c'è solo ciò che
 * il testo non può dire: a quale passo sta il pulsante che apre il login, e dove
 * va il disegno.
 *
 * Sono indici e non chiavi, perché i passi sono un elenco ordinato: aggiungerne
 * uno a un negozio sposta i numeri, e questi due con loro.
 */
export const linkGuide: Record<
  GuidedStore,
  {
    /** Il passo col pulsante che apre il login (o la pagina del codice, su PSN). */
    openAt: number;
    /** Il passo che ha un disegno schematico, se ce l'ha. */
    illustrationAt?: number;
    /**
     * Il login da fare prima di aprire la pagina del codice, dove il pulsante di
     * `openAt` apre una pagina che vale solo da entrati.
     */
    signIn?: { at: number; url: string };
  }
> = {
  gog: { openAt: 0 },
  epic: { openAt: 0 },
  amazon: { openAt: 0 },
  // Il login parte da playstation.com (il suo «Accedi» porta al sign-in
  // centralizzato di Sony): è lì che il browser prende il cookie npsso che
  // poi legge la pagina del codice. `my.account.sony.com/central/management/`
  // non esiste più.
  psn: {
    openAt: 1,
    signIn: { at: 0, url: 'https://www.playstation.com/' },
  },
  // Il passo del clic destro è quello che nessuno indovina da solo.
  nintendo: { openAt: 0, illustrationAt: 1 },
  ea: { openAt: 1, signIn: { at: 0, url: 'https://www.ea.com/login' } },
};
