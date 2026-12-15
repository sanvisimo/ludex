// L'id di una wishlist Xbox: 64 caratteri esadecimali, lo SHA-256 di qualcosa
// che non è lo xuid, e un indice della lista (`0`). Sta solo nel link
// «Condividi» di xbox.com (`/it-IT/wishlist/<id>?ocid=…`), che l'utente
// incolla: va bene anche l'id da solo. Misurato il 14/12/2026,
// plans/xbox-wishlist.md.
const ID = /(?:^|\/wishlist\/)([0-9a-f]{64}\d{1,3})(?=$|[/?#])/i;

/** L'id della wishlist dal link incollato, maiuscolo; nullo se non c'è. */
export function parseXboxWishlistLink(link: string): string | null {
  const match = ID.exec(link.trim());
  return match?.[1]?.toUpperCase() ?? null;
}
