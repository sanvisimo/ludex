import {
  createRouter,
  parseSearchWith,
  stringifySearchWith,
} from '@tanstack/react-router';
import { getGlobalStartContext } from '@tanstack/react-start';

import { routeTree } from './routeTree.gen';

export function getRouter() {
  return createRouter({
    routeTree,
    // Il nonce della CSP, sugli script che il router scrive nella pagina. Nel
    // browser non c'è: vale per la sola risposta che lo porta.
    ssr: { nonce: getGlobalStartContext()?.nonce },
    scrollRestoration: true,
    // Le liste nella query string separate da virgole, come le scriveva nuqs
    // (`?status=backlog,playing`), e non in JSON: i link ai filtri salvati
    // prima del passaggio aprono ancora lo stesso filtro. Il resto resta come
    // lo fa il router. Chi legge una lista la divide: vedi `listOf` in
    // `lib/backlog-filter.ts`.
    stringifySearch: stringifySearchWith((value) =>
      Array.isArray(value) ? value.join(',') : JSON.stringify(value),
    ),
    parseSearch: parseSearchWith(JSON.parse),
  });
}
