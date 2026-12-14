CREATE TYPE "public"."script_status" AS ENUM('generating', 'ready', 'failed');--> statement-breakpoint
CREATE TYPE "public"."script_visibility" AS ENUM('private', 'public');--> statement-breakpoint
CREATE TABLE "scripts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"prompt" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"language" text,
	"duration_seconds" integer NOT NULL,
	"status" "script_status" DEFAULT 'generating' NOT NULL,
	"error_message" text,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"visibility" "script_visibility" DEFAULT 'private' NOT NULL,
	"shared_at" timestamp with time zone,
	"copied_from_id" uuid,
	"model" text,
	"usage" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scripts_public_is_ready" CHECK ("scripts"."visibility" <> 'public' or ("scripts"."status" = 'ready' and "scripts"."shared_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "scripts" ADD CONSTRAINT "scripts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scripts" ADD CONSTRAINT "scripts_copied_from_id_scripts_id_fk" FOREIGN KEY ("copied_from_id") REFERENCES "public"."scripts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scripts_user_id_created_at_idx" ON "scripts" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "scripts_shared_at_idx" ON "scripts" USING btree ("shared_at") WHERE "scripts"."visibility" = 'public';--> statement-breakpoint
CREATE INDEX "scripts_tags_idx" ON "scripts" USING gin ("tags") WHERE "scripts"."visibility" = 'public';