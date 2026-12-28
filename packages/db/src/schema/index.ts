// Punto di ingresso dello schema. `auth.ts` è generato da @better-auth/cli e
// viene RISCRITTO INTERO a ogni rigenerazione: non aggiungere lì le nostre
// tabelle. Le tabelle del dominio (games, backlog, …) vanno in file propri e si
// riesportano da qui.
export * from './auth';
export * from './platforms';
export * from './games';
export * from './backlog';
export * from './play-entries';
export * from './status-changes';
export * from './attributes';
export * from './related';
export * from './data-source';
export * from './sources';
export * from './scores';
export * from './series';
export * from './imports';
export * from './tags';
export * from './playlists';
export * from './wishlist';
export * from './settings';
export * from './reports';
export * from './platform-mismatches';
export * from './relations';
export * from './wrapped';
