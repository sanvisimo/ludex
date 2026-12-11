ALTER TABLE "play_entries" DROP CONSTRAINT "play_entries_minutes_positive";--> statement-breakpoint
ALTER TABLE "play_entries" ALTER COLUMN "minutes" SET DEFAULT 0;--> statement-breakpoint
ALTER TABLE "backlog" ADD COLUMN "last_played_at" timestamp;--> statement-breakpoint
ALTER TABLE "play_entries" ADD COLUMN "sessions" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "play_entries" ADD CONSTRAINT "play_entries_not_empty" CHECK ("play_entries"."minutes" <> 0 or "play_entries"."sessions" <> 0);