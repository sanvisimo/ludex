CREATE TABLE "series_games" (
	"attribute_id" integer NOT NULL,
	"igdb_id" integer NOT NULL,
	"name" text NOT NULL,
	"cover_image_id" text,
	"first_release_date" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "series_games_attribute_id_igdb_id_pk" PRIMARY KEY("attribute_id","igdb_id")
);
--> statement-breakpoint
ALTER TABLE "series_games" ADD CONSTRAINT "series_games_attribute_id_igdb_attributes_id_fk" FOREIGN KEY ("attribute_id") REFERENCES "public"."igdb_attributes"("id") ON DELETE cascade ON UPDATE no action;