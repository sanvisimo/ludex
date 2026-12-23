/**
 * L'intestazione con la password di chi aggiunge una passkey. Sta qui e non
 * nell'URL, che finisce nei log: la chiamata di Better Auth è una GET e un
 * corpo non ce l'ha. Il valore passa da `encodeURIComponent`, perché
 * un'intestazione non accetta caratteri fuori da Latin-1.
 */
export const CURRENT_PASSWORD_HEADER = 'x-current-password';
