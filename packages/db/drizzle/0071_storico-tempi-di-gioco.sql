CREATE TYPE "public"."play_entry_source" AS ENUM('store', 'manual');--> statement-breakpoint
CREATE TABLE "play_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"backlog_id" uuid NOT NULL,
	"ownership_id" uuid,
	"day" date,
	"minutes" integer NOT NULL,
	"source" "play_entry_source" NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "play_entries_minutes_positive" CHECK ("play_entries"."minutes" > 0)
);
--> statement-breakpoint
ALTER TABLE "play_entries" ADD CONSTRAINT "play_entries_backlog_id_backlog_id_fk" FOREIGN KEY ("backlog_id") REFERENCES "public"."backlog"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "play_entries" ADD CONSTRAINT "play_entries_ownership_id_ownerships_id_fk" FOREIGN KEY ("ownership_id") REFERENCES "public"."ownerships"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "play_entries_backlog_id_idx" ON "play_entries" USING btree ("backlog_id");--> statement-breakpoint
CREATE INDEX "play_entries_ownership_id_idx" ON "play_entries" USING btree ("ownership_id");