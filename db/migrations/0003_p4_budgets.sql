CREATE TYPE "public"."budget_mode" AS ENUM('manual', 'assisted', 'automatic');--> statement-breakpoint
CREATE TYPE "public"."budget_status" AS ENUM('draft', 'active', 'closed');--> statement-breakpoint
CREATE TYPE "public"."category_kind" AS ENUM('income', 'expense');--> statement-breakpoint
CREATE TYPE "public"."item_frequency" AS ENUM('one_time', 'weekly', 'biweekly', 'monthly', 'yearly', 'custom');--> statement-breakpoint
CREATE TYPE "public"."interval_unit" AS ENUM('day', 'week', 'month');--> statement-breakpoint
CREATE TYPE "public"."needs_wants_savings" AS ENUM('needs', 'wants', 'savings');--> statement-breakpoint
CREATE TABLE "bucket" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"expected_amount" numeric(20, 4) NOT NULL,
	"expected_date" date,
	"real_amount" numeric(20, 4) DEFAULT '0' NOT NULL,
	"real_date" date
);
--> statement-breakpoint
CREATE TABLE "budget" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"base_currency" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"status" "budget_status" DEFAULT 'active' NOT NULL,
	"mode" "budget_mode" DEFAULT 'manual' NOT NULL,
	"rationale" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_dates_order" CHECK ("budget"."end_date" >= "budget"."start_date"),
	CONSTRAINT "budget_at_most_one_year" CHECK ("budget"."end_date" <= greatest(
        ("budget"."start_date" + interval '1 year' - interval '1 day')::date,
        ("budget"."start_date" - interval '1 day' + interval '1 year')::date))
);
--> statement-breakpoint
CREATE TABLE "budget_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category_id" uuid NOT NULL,
	"name" text NOT NULL,
	"frequency" "item_frequency" NOT NULL,
	"interval_n" integer,
	"interval_unit" interval_unit,
	"amount" numeric(20, 4) NOT NULL,
	"expected_date" date,
	"weekday" smallint,
	"day_of_month" smallint,
	"month" smallint,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"payor_id" uuid,
	"provider_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_item_amount_positive" CHECK ("budget_item"."amount" > 0),
	CONSTRAINT "budget_item_dates_order" CHECK ("budget_item"."end_date" >= "budget_item"."start_date"),
	CONSTRAINT "budget_item_one_counterparty" CHECK ("budget_item"."payor_id" is null or "budget_item"."provider_id" is null)
);
--> statement-breakpoint
CREATE TABLE "category" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"budget_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" "category_kind" NOT NULL,
	"needs_wants_savings" "needs_wants_savings",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "category_class_expense_only" CHECK ("category"."kind" = 'expense' or "category"."needs_wants_savings" is null)
);
--> statement-breakpoint
CREATE TABLE "goal" (
	"budget_id" uuid NOT NULL,
	"savings_target" numeric(20, 4) NOT NULL,
	"min_income" numeric(20, 4),
	"max_expense" numeric(20, 4),
	CONSTRAINT "goal_budget_id_pk" PRIMARY KEY("budget_id"),
	CONSTRAINT "goal_amounts_non_negative" CHECK ("goal"."savings_target" >= 0
      and coalesce("goal"."min_income", 0) >= 0 and coalesce("goal"."max_expense", 0) >= 0)
);
--> statement-breakpoint
ALTER TABLE "transaction" ADD COLUMN "bucket_id" uuid;--> statement-breakpoint
ALTER TABLE "bucket" ADD CONSTRAINT "bucket_item_id_budget_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."budget_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget" ADD CONSTRAINT "budget_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_item" ADD CONSTRAINT "budget_item_category_id_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."category"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_item" ADD CONSTRAINT "budget_item_payor_id_payor_id_fk" FOREIGN KEY ("payor_id") REFERENCES "public"."payor"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_item" ADD CONSTRAINT "budget_item_provider_id_provider_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."provider"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category" ADD CONSTRAINT "category_budget_id_budget_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."budget"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal" ADD CONSTRAINT "goal_budget_id_budget_id_fk" FOREIGN KEY ("budget_id") REFERENCES "public"."budget"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bucket_item_period_uq" ON "bucket" USING btree ("item_id","period_start");--> statement-breakpoint
CREATE INDEX "budget_user_start_idx" ON "budget" USING btree ("user_id","start_date" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "budget_item_category_idx" ON "budget_item" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "category_budget_idx" ON "category" USING btree ("budget_id");--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_bucket_id_bucket_id_fk" FOREIGN KEY ("bucket_id") REFERENCES "public"."bucket"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transaction_bucket_idx" ON "transaction" USING btree ("bucket_id");--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_allocated_has_bucket" CHECK (("transaction"."status" = 'allocated') = ("transaction"."bucket_id" is not null));--> statement-breakpoint
-- Hand-written (drizzle-kit can't express it): rule 2 / AC-13.5, no two non-draft budgets of a user overlap.
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint
ALTER TABLE "budget" ADD CONSTRAINT "budget_no_overlap" EXCLUDE USING gist ("user_id" WITH =, daterange("start_date", "end_date", '[]') WITH &&) WHERE ("status" <> 'draft');
