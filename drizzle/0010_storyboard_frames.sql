CREATE TYPE "public"."frame_status" AS ENUM('drawing', 'drawn', 'failed');--> statement-breakpoint
CREATE TABLE "script_frames" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"script_id" uuid NOT NULL,
	"scene_index" integer NOT NULL,
	"cue" text NOT NULL,
	"prompt" text,
	"asset_id" uuid,
	"status" "frame_status" DEFAULT 'drawing' NOT NULL,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "script_frames" ADD CONSTRAINT "script_frames_script_id_scripts_id_fk" FOREIGN KEY ("script_id") REFERENCES "public"."scripts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "script_frames" ADD CONSTRAINT "script_frames_asset_id_media_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "script_frames_script_id_scene_idx" ON "script_frames" USING btree ("script_id","scene_index","created_at");--> statement-breakpoint
CREATE INDEX "script_frames_asset_id_idx" ON "script_frames" USING btree ("asset_id");