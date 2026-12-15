ALTER TYPE "public"."wishlist_error" ADD VALUE 'bad_link' BEFORE 'failed';--> statement-breakpoint
ALTER TABLE "store_accounts" ADD COLUMN "external_wishlist_id" text;