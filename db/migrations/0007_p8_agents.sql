CREATE TYPE "public"."agent_trigger" AS ENUM('weekly', 'on_demand');--> statement-breakpoint
CREATE TYPE "public"."alert_kind" AS ENUM('warning', 'needs_review', 'offer');--> statement-breakpoint
CREATE TYPE "public"."alert_level" AS ENUM('info', 'warning');--> statement-breakpoint
CREATE TYPE "public"."analyst_agent" AS ENUM('analyzer', 'forecast', 'advisor');--> statement-breakpoint
CREATE TYPE "public"."agent_batch_status" AS ENUM('submitted', 'collected', 'failed');--> statement-breakpoint
CREATE TYPE "public"."suggestion_status" AS ENUM('ready', 'none', 'skipped');--> statement-breakpoint
CREATE TABLE "agent_batch" (
	"id" text PRIMARY KEY NOT NULL,
	"status" "agent_batch_status" DEFAULT 'submitted' NOT NULL,
	"items" jsonb NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"collected_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "agent_result" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"budget_id" uuid NOT NULL,
	"agent" "analyst_agent" NOT NULL,
	"trigger" "agent_trigger" NOT NULL,
	"fingerprint" text NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "alert" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "alert_kind" NOT NULL,
	"key" text NOT NULL,
	"level" "alert_level" NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"href" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"dismissed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "allocation_suggestion" (
	"transaction_id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"budget_id" uuid NOT NULL,
	"status" "suggestion_status" NOT NULL,
	"item_id" uuid,
	"bucket_id" uuid,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_result" ADD CONSTRAINT "agent_result_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_result" ADD CONSTRAINT "agent_result_budget_id_budget_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."budget"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert" ADD CONSTRAINT "alert_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation_suggestion" ADD CONSTRAINT "allocation_suggestion_transaction_id_transaction_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transaction"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation_suggestion" ADD CONSTRAINT "allocation_suggestion_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation_suggestion" ADD CONSTRAINT "allocation_suggestion_budget_id_budget_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."budget"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation_suggestion" ADD CONSTRAINT "allocation_suggestion_item_id_budget_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."budget_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "allocation_suggestion" ADD CONSTRAINT "allocation_suggestion_bucket_id_bucket_id_fk" FOREIGN KEY ("bucket_id") REFERENCES "public"."bucket"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_result_latest_idx" ON "agent_result" USING btree ("user_id","budget_id","agent","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "alert_user_key_uq" ON "alert" USING btree ("user_id","key");--> statement-breakpoint
CREATE INDEX "allocation_suggestion_budget_idx" ON "allocation_suggestion" USING btree ("budget_id");