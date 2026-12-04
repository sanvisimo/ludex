-- L'interruttore generale smette di fare da cancello: un account si aggiorna da
-- solo se è acceso il suo. Chi aveva il generale spento ha gli account spenti,
-- così il rilascio non accende niente che prima stava fermo.
UPDATE "store_accounts" SET "auto_sync" = false
WHERE "user_id" IN (
  SELECT "user_id" FROM "user_settings" WHERE "auto_sync_library" = false
);
