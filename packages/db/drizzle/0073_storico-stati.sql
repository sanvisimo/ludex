CREATE TABLE "backlog_status_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"backlog_id" uuid NOT NULL,
	"from_status" "backlog_status",
	"to_status" "backlog_status" NOT NULL,
	"changed_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "backlog_status_changes" ADD CONSTRAINT "backlog_status_changes_backlog_id_backlog_id_fk" FOREIGN KEY ("backlog_id") REFERENCES "public"."backlog"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "backlog_status_changes_backlog_id_idx" ON "backlog_status_changes" USING btree ("backlog_id");