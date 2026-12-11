-- Le ore che i negozi avevano già detto prima dello storico: una riga senza
-- giorno per copia, come farebbe il primo import. Gli import dopo scrivono solo
-- la differenza.
INSERT INTO "play_entries" ("backlog_id", "ownership_id", "minutes", "source")
SELECT "backlog_id", "id", "playtime_minutes", 'store'
FROM "ownerships"
WHERE "playtime_minutes" > 0;
