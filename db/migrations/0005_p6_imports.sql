CREATE TYPE "public"."import_row_kind" AS ENUM('account', 'transaction', 'payor', 'provider');--> statement-breakpoint
CREATE TYPE "public"."import_source" AS ENUM('statement', 'plaid');--> statement-breakpoint
CREATE TYPE "public"."import_status" AS ENUM('extracting', 'review', 'done', 'failed');--> statement-breakpoint
CREATE TABLE "import_job" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"source" "import_source" DEFAULT 'statement' NOT NULL,
	"file_name" text NOT NULL,
	"blob_pathname" text,
	"status" "import_status" DEFAULT 'extracting' NOT NULL,
	"counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "import_row" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"import_job_id" uuid NOT NULL,
	"kind" "import_row_kind" NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"payload" jsonb NOT NULL,
	"duplicate" boolean DEFAULT false NOT NULL,
	"include" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
ALTER TABLE "import_job" ADD CONSTRAINT "import_job_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_row" ADD CONSTRAINT "import_row_import_job_id_import_job_id_fk" FOREIGN KEY ("import_job_id") REFERENCES "public"."import_job"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "import_job_user_created_idx" ON "import_job" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "import_row_job_idx" ON "import_row" USING btree ("import_job_id","kind","position");