CREATE TYPE "public"."clipper_clip_status" AS ENUM('proposed', 'making', 'made', 'failed');--> statement-breakpoint
CREATE TYPE "public"."clipper_source_status" AS ENUM('waiting', 'listening', 'choosing', 'ready', 'failed');--> statement-breakpoint
CREATE TABLE "clipper_clips" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"start_ms" integer NOT NULL,
	"end_ms" integer NOT NULL,
	"title" text NOT NULL,
	"reason" text DEFAULT '' NOT NULL,
	"origin" text DEFAULT 'proposed' NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"edited_at" timestamp with time zone,
	"shape" text DEFAULT 'upright-crop' NOT NULL,
	"focus" integer DEFAULT 50 NOT NULL,
	"status" "clipper_clip_status" DEFAULT 'proposed' NOT NULL,
	"asset_id" uuid,
	"made_from" jsonb,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clipper_clips_ends_after_it_starts" CHECK ("clipper_clips"."end_ms" > "clipper_clips"."start_ms" and "clipper_clips"."start_ms" >= 0)
);
--> statement-breakpoint
CREATE TABLE "clipper_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"video_asset_id" uuid,
	"sound_asset_id" uuid,
	"title" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"longest_seconds" integer DEFAULT 90 NOT NULL,
	"language" text,
	"duration_ms" integer,
	"status" "clipper_source_status" DEFAULT 'waiting' NOT NULL,
	"error_message" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"run_at" timestamp with time zone,
	"proposed_at" timestamp with time zone[] DEFAULT '{}'::timestamptz[] NOT NULL,
	"model" text,
	"usage" jsonb,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clipper_transcripts" (
	"source_id" uuid PRIMARY KEY NOT NULL,
	"service" text NOT NULL,
	"words" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "media_assets" ADD COLUMN "allowance" text DEFAULT 'posts' NOT NULL;--> statement-breakpoint
ALTER TABLE "clipper_clips" ADD CONSTRAINT "clipper_clips_source_id_clipper_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."clipper_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clipper_clips" ADD CONSTRAINT "clipper_clips_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clipper_clips" ADD CONSTRAINT "clipper_clips_asset_id_media_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clipper_sources" ADD CONSTRAINT "clipper_sources_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clipper_sources" ADD CONSTRAINT "clipper_sources_video_asset_id_media_assets_id_fk" FOREIGN KEY ("video_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clipper_sources" ADD CONSTRAINT "clipper_sources_sound_asset_id_media_assets_id_fk" FOREIGN KEY ("sound_asset_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clipper_transcripts" ADD CONSTRAINT "clipper_transcripts_source_id_clipper_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."clipper_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clipper_clips_source_id_sort_idx" ON "clipper_clips" USING btree ("source_id","sort");--> statement-breakpoint
CREATE INDEX "clipper_clips_asset_id_idx" ON "clipper_clips" USING btree ("asset_id");--> statement-breakpoint
CREATE INDEX "clipper_sources_user_id_created_at_idx" ON "clipper_sources" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "clipper_sources_in_progress_idx" ON "clipper_sources" USING btree ("run_at") WHERE "clipper_sources"."status" in ('listening', 'choosing');--> statement-breakpoint
CREATE INDEX "clipper_sources_video_asset_id_idx" ON "clipper_sources" USING btree ("video_asset_id");--> statement-breakpoint
CREATE INDEX "clipper_sources_sound_asset_id_idx" ON "clipper_sources" USING btree ("sound_asset_id");