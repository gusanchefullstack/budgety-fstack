CREATE TYPE "public"."account_source" AS ENUM('manual', 'statement', 'plaid');--> statement-breakpoint
CREATE TYPE "public"."account_type" AS ENUM('checking', 'savings', 'credit_card', 'brokerage', 'cash', 'other');--> statement-breakpoint
CREATE TYPE "public"."payor_category" AS ENUM('employer', 'tenant', 'dividends', 'government', 'other');--> statement-breakpoint
CREATE TYPE "public"."transaction_source" AS ENUM('manual', 'receipt', 'statement', 'plaid');--> statement-breakpoint
CREATE TYPE "public"."transaction_status" AS ENUM('pending', 'confirmed', 'allocated');--> statement-breakpoint
CREATE TYPE "public"."transaction_type" AS ENUM('income', 'expense', 'transfer');--> statement-breakpoint
CREATE TABLE "account" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"institution" text NOT NULL,
	"type" "account_type" NOT NULL,
	"currency" text NOT NULL,
	"balance" numeric(20, 4) NOT NULL,
	"country" text,
	"domain" text,
	"source" "account_source" DEFAULT 'manual' NOT NULL,
	"plaid_account_id" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payor" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"category" "payor_category" NOT NULL,
	"currency" text NOT NULL,
	"country" text,
	"domain" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transaction" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" "transaction_type" NOT NULL,
	"date" date NOT NULL,
	"amount" numeric(20, 4) NOT NULL,
	"currency" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"account_id" uuid NOT NULL,
	"to_account_id" uuid,
	"payor_id" uuid,
	"provider_id" uuid,
	"source" "transaction_source" DEFAULT 'manual' NOT NULL,
	"status" "transaction_status" DEFAULT 'confirmed' NOT NULL,
	"fx_rate" numeric(20, 10),
	"base_amount" numeric(20, 4),
	"reversal_of_id" uuid,
	"plaid_transaction_id" text,
	"dedupe_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transaction_amount_positive" CHECK ("transaction"."amount" > 0),
	CONSTRAINT "transaction_type_links" CHECK (("transaction"."type" = 'income' and "transaction"."provider_id" is null and "transaction"."to_account_id" is null)
        or ("transaction"."type" = 'expense' and "transaction"."payor_id" is null and "transaction"."to_account_id" is null)
        or ("transaction"."type" = 'transfer' and "transaction"."to_account_id" is not null and "transaction"."payor_id" is null and "transaction"."provider_id" is null))
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payor" ADD CONSTRAINT "payor_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_to_account_id_account_id_fk" FOREIGN KEY ("to_account_id") REFERENCES "public"."account"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_payor_id_payor_id_fk" FOREIGN KEY ("payor_id") REFERENCES "public"."payor"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_provider_id_provider_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."provider"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_reversal_of_id_transaction_id_fk" FOREIGN KEY ("reversal_of_id") REFERENCES "public"."transaction"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "payor_user_idx" ON "payor" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "transaction_user_date_idx" ON "transaction" USING btree ("user_id","date" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "transaction_user_status_idx" ON "transaction" USING btree ("user_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "transaction_reversal_uq" ON "transaction" USING btree ("reversal_of_id");--> statement-breakpoint
CREATE UNIQUE INDEX "transaction_plaid_uq" ON "transaction" USING btree ("plaid_transaction_id");--> statement-breakpoint
CREATE UNIQUE INDEX "transaction_account_dedupe_uq" ON "transaction" USING btree ("account_id","dedupe_hash");--> statement-breakpoint
CREATE INDEX "transaction_account_idx" ON "transaction" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "transaction_payor_idx" ON "transaction" USING btree ("payor_id");--> statement-breakpoint
CREATE INDEX "transaction_provider_idx" ON "transaction" USING btree ("provider_id");