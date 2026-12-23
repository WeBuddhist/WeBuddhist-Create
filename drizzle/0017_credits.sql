CREATE TYPE "public"."credit_request_status" AS ENUM('pending', 'approved', 'declined');--> statement-breakpoint
CREATE TABLE "credit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"credits" integer NOT NULL,
	"counted" boolean DEFAULT true NOT NULL,
	"what" text,
	"ref" uuid,
	"refund_of" uuid,
	"by_user_id" uuid,
	"request_id" uuid,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credit_events_kind" CHECK ("credit_events"."kind" in ('spend', 'refund', 'grant'))
);
--> statement-breakpoint
CREATE TABLE "credit_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"status" "credit_request_status" DEFAULT 'pending' NOT NULL,
	"credits" integer,
	"lifted" boolean DEFAULT false NOT NULL,
	"reply" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "credits" integer DEFAULT 100 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "credits_unlimited" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "credit_events" ADD CONSTRAINT "credit_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_events" ADD CONSTRAINT "credit_events_refund_of_credit_events_id_fk" FOREIGN KEY ("refund_of") REFERENCES "public"."credit_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_events" ADD CONSTRAINT "credit_events_by_user_id_users_id_fk" FOREIGN KEY ("by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_events" ADD CONSTRAINT "credit_events_request_id_credit_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."credit_requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_requests" ADD CONSTRAINT "credit_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_requests" ADD CONSTRAINT "credit_requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "credit_events_user_id_created_at_idx" ON "credit_events" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "credit_events_ref_created_at_idx" ON "credit_events" USING btree ("ref","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "credit_events_refund_of_idx" ON "credit_events" USING btree ("refund_of");--> statement-breakpoint
CREATE INDEX "credit_requests_user_id_created_at_idx" ON "credit_requests" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "credit_requests_one_pending_idx" ON "credit_requests" USING btree ("user_id") WHERE "credit_requests"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "credit_requests_pending_created_at_idx" ON "credit_requests" USING btree ("created_at") WHERE "credit_requests"."status" = 'pending';