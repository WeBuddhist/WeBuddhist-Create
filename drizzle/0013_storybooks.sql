CREATE TABLE "storybooks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"script_id" uuid,
	"book" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"picture_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"cover_status" "sheet_status" DEFAULT 'none' NOT NULL,
	"cover_asked_at" timestamp with time zone,
	"cover_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "storybooks" ADD CONSTRAINT "storybooks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "storybooks" ADD CONSTRAINT "storybooks_script_id_scripts_id_fk" FOREIGN KEY ("script_id") REFERENCES "public"."scripts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "storybooks_user_id_updated_at_idx" ON "storybooks" USING btree ("user_id","updated_at");--> statement-breakpoint
CREATE INDEX "storybooks_script_id_idx" ON "storybooks" USING btree ("script_id");--> statement-breakpoint
CREATE INDEX "storybooks_picture_ids_idx" ON "storybooks" USING gin ("picture_ids");