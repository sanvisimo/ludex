import { storeAccountName } from '@repo/contracts';
import type { WishlistError } from '@repo/contracts/vocabulary';
import { db, schema } from '@repo/db';
import { eq } from '@repo/db/orm';
import { UnrecoverableError } from 'bullmq';

import { SteamWishlistNotVisibleError } from '../external/steam';
import { XboxWishlistLinkError } from '../external/xbox';
import type { FileJobEntry } from '../queue/imports';
import { importLibrary } from './library-import';
import {
  type StoreAccountRow,
  StoreReauthRequiredError,
} from './store-accounts';
import { importStoreWishlist } from './store-wishlist';

// Ciò che il worker degli import fa dentro un job, fuori da `worker.ts`: quel
// file apre i Worker e Redis appena lo si importa, e un test non può caricarlo.
// Qui restano le decisioni — chi si importa, cosa non si riprova — e al worker
// la sola colla.

/**
 * L'account di un job, riletto dal DB e **ancora collegato**.
 *
 * Si rilegge qui e non arriva dentro il job: fra l'accodamento e adesso può
 * essere stato scollegato, o il suo token rinnovato da qualcun altro. Un job che
 * porta con sé una copia della riga lavora su una verità vecchia di minuti.
 *
 * Scollegato mentre il job aspettava in coda: non è un guasto e riprovare non lo
 * aggiusta, l'utente ha detto che quell'account non lo vuole più.
 */
export async function findLinkedAccount(
  storeAccountId: string,
): Promise<StoreAccountRow> {
  const account = await db.query.storeAccounts.findFirst({
    where: eq(schema.storeAccounts.id, storeAccountId),
  });
  if (!account || account.status === 'unlinked') {
    throw new UnrecoverableError(
      `L'account ${storeAccountId} non è più collegato`,
    );
  }
  return account;
}

/**
 * Il job dell'import da CSV (10): le voci arrivano col job, e le date come
 * stringhe, perché passano da JSON. Il tag del file va su ogni voce, e lo
 * prendono solo i giochi che nascono. Un account che non è da file non si
 * importa così: sarebbe un job accodato a mano, e le voci non sono sue.
 */
export async function runFileImportJob(
  storeAccountId: string,
  entries: FileJobEntry[],
  tag: string,
) {
  const account = await findLinkedAccount(storeAccountId);
  if (!account.fromFile) {
    throw new UnrecoverableError(
      `L'account ${storeAccountId} non è un account da file`,
    );
  }
  return importLibrary(
    account,
    entries.map((entry) => ({
      ...entry,
      lastPlayedAt: entry.lastPlayedAt ? new Date(entry.lastPlayedAt) : null,
      tags: [tag],
    })),
  );
}

/**
 * Il job «importa la wishlist» (15e).
 *
 * Un credenziale morto e una wishlist Steam non visibile non cambiano
 * riprovando: i tre giri con backoff sono per le reti che cadono. Diventano
 * `UnrecoverableError`, che manda il job a fallito subito e libera la chiave di
 * deduplicazione. Ogni altro errore passa com'è, e BullMQ riprova.
 *
 * L'esito si scrive sull'account, perché la scheda lo dica: l'ultimo riuscito, o
 * perché è fallito l'ultimo tentativo. Un tentativo che BullMQ riprova scrive
 * `failed` e quello dopo, se riesce, lo azzera: nel frattempo la scheda mostra
 * l'import in corso, che vince.
 */
export async function runWishlistImportJob(
  storeAccountId: string,
  nintendo?: { nsuid: string; addedAt: string | null }[],
) {
  const account = await findLinkedAccount(storeAccountId);
  try {
    const report = await importStoreWishlist(
      account,
      nintendo?.map((item) => ({
        nsuid: item.nsuid,
        addedAt: item.addedAt ? new Date(item.addedAt) : null,
      })),
    );
    console.log(
      `[import] wishlist ${account.store} ${storeAccountName(account)}: ${report.total} voci, ` +
        `${report.inList} in lista (${report.resolvedByName} per nome, ` +
        `${report.newGames} giochi nuovi), ${report.unresolved} da sistemare`,
    );
    await db
      .update(schema.storeAccounts)
      .set({ wishlistSyncedAt: new Date(), wishlistError: null })
      .where(eq(schema.storeAccounts.id, account.id));
    return report;
  } catch (error) {
    const reason: WishlistError =
      error instanceof SteamWishlistNotVisibleError
        ? 'not_visible'
        : error instanceof XboxWishlistLinkError
          ? 'bad_link'
          : error instanceof StoreReauthRequiredError
            ? 'reauth'
            : 'failed';
    await db
      .update(schema.storeAccounts)
      .set({ wishlistError: reason })
      .where(eq(schema.storeAccounts.id, account.id));

    if (
      error instanceof StoreReauthRequiredError ||
      error instanceof SteamWishlistNotVisibleError ||
      error instanceof XboxWishlistLinkError
    ) {
      throw new UnrecoverableError(error.message);
    }
    throw error;
  }
}
