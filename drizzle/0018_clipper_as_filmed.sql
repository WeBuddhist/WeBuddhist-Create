ALTER TABLE "clipper_clips" ALTER COLUMN "shape" SET DEFAULT 'wide';--> statement-breakpoint
-- A clip now begins as filmed. The clips still as they began, never made and their crop never moved, begin that way too.
UPDATE "clipper_clips" SET "shape" = 'wide' WHERE "shape" = 'upright-crop' AND "focus" = 50 AND "spread" = 0 AND "asset_id" IS NULL AND "made_from" IS NULL;
