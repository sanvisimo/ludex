CREATE TABLE "wrapped_shares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"year" integer NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "wrapped_shares_token_unique" UNIQUE("token")
);
--> statement-breakpoint
ALTER TABLE "wrapped_shares" ADD CONSTRAINT "wrapped_shares_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "wrapped_shares_user_year_idx" ON "wrapped_shares" USING btree ("user_id","year");