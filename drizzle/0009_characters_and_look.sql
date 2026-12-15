CREATE TYPE "public"."character_role" AS ENUM('character', 'prop', 'place');--> statement-breakpoint
CREATE TYPE "public"."sheet_status" AS ENUM('none', 'drawing', 'drawn', 'failed');--> statement-breakpoint
CREATE TABLE "script_characters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"script_id" uuid NOT NULL,
	"name" text NOT NULL,
	"role" character_role DEFAULT 'character' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"features" text DEFAULT '' NOT NULL,
	"sort" integer NOT NULL,
	"sheet_asset_id" uuid,
	"earlier_sheet_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"sheet_status" "sheet_status" DEFAULT 'none' NOT NULL,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "scripts" ADD COLUMN "style" text;--> statement-breakpoint
ALTER TABLE "scripts" ADD COLUMN "palette" text;--> statement-breakpoint
ALTER TABLE "scripts" ADD COLUMN "look_approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "scripts" ADD COLUMN "format" text DEFAULT '16:9' NOT NULL;--> statement-breakpoint
ALTER TABLE "script_characters" ADD CONSTRAINT "script_characters_script_id_scripts_id_fk" FOREIGN KEY ("script_id") REFERENCES "public"."scripts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "script_characters" ADD CONSTRAINT "script_characters_sheet_asset_id_media_assets_id_fk" FOREIGN KEY ("sheet_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "script_characters_script_id_sort_idx" ON "script_characters" USING btree ("script_id","sort");--> statement-breakpoint
CREATE INDEX "script_characters_sheet_asset_id_idx" ON "script_characters" USING btree ("sheet_asset_id");