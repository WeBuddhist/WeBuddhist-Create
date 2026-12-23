ALTER TABLE "clipper_clips" ADD COLUMN "captions" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "clipper_clips" ADD COLUMN "caption_edits" jsonb DEFAULT '{}'::jsonb NOT NULL;