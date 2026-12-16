ALTER TYPE "public"."script_status" ADD VALUE 'briefed' BEFORE 'ready';--> statement-breakpoint
ALTER TABLE "scripts" ADD COLUMN "brief" jsonb;--> statement-breakpoint
ALTER TABLE "scripts" ADD COLUMN "review" jsonb;--> statement-breakpoint
ALTER TABLE "scripts" ADD COLUMN "revised_from_id" uuid;--> statement-breakpoint
ALTER TABLE "scripts" ADD CONSTRAINT "scripts_revised_from_id_scripts_id_fk" FOREIGN KEY ("revised_from_id") REFERENCES "public"."scripts"("id") ON DELETE set null ON UPDATE no action;