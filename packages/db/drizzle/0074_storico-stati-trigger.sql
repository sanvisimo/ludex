-- I cambi di stato del backlog, scritti dal database: vedi
-- `backlog_status_changes` in packages/db/src/schema/status-changes.ts.
CREATE FUNCTION "record_backlog_status_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "backlog_status_changes" ("backlog_id", "from_status", "to_status")
  VALUES (
    NEW."id",
    CASE WHEN TG_OP = 'UPDATE' THEN OLD."status" END,
    NEW."status"
  );
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "backlog_status_inserted"
AFTER INSERT ON "backlog"
FOR EACH ROW EXECUTE FUNCTION "record_backlog_status_change"();
--> statement-breakpoint
CREATE TRIGGER "backlog_status_updated"
AFTER UPDATE OF "status" ON "backlog"
FOR EACH ROW
WHEN (OLD."status" IS DISTINCT FROM NEW."status")
EXECUTE FUNCTION "record_backlog_status_change"();
