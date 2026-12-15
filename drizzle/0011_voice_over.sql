CREATE TYPE "public"."clip_status" AS ENUM('recording', 'recorded', 'failed');--> statement-breakpoint
ALTER TYPE "public"."media_kind" ADD VALUE 'audio';--> statement-breakpoint
CREATE TABLE "script_audio" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"script_id" uuid NOT NULL,
	"scene_index" integer NOT NULL,
	"narration" text NOT NULL,
	"voice" text NOT NULL,
	"asset_id" uuid,
	"duration_ms" integer,
	"status" "clip_status" DEFAULT 'recording' NOT NULL,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "scripts" ADD COLUMN "voice" text;--> statement-breakpoint
ALTER TABLE "script_audio" ADD CONSTRAINT "script_audio_script_id_scripts_id_fk" FOREIGN KEY ("script_id") REFERENCES "public"."scripts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "script_audio" ADD CONSTRAINT "script_audio_asset_id_media_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "script_audio_script_id_scene_idx" ON "script_audio" USING btree ("script_id","scene_index","created_at");--> statement-breakpoint
CREATE INDEX "script_audio_asset_id_idx" ON "script_audio" USING btree ("asset_id");