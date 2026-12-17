CREATE TYPE "public"."provider_category" AS ENUM('utilities', 'healthcare', 'groceries', 'telecom', 'housing', 'transport', 'entertainment', 'education', 'other');--> statement-breakpoint
CREATE TABLE "profile_insight" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"family" jsonb NOT NULL,
	"hobbies" text[] NOT NULL,
	"routines" jsonb NOT NULL,
	"transcript" text NOT NULL,
	"confirmed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assistant_chat" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"eve_session_id" text,
	"topic_index" smallint DEFAULT 0 NOT NULL,
	"answers_in_topic" smallint DEFAULT 0 NOT NULL,
	"messages" jsonb NOT NULL,
	"pending_insight" jsonb,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "provider" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"category" "provider_category" NOT NULL,
	"currency" text,
	"country" text,
	"address" jsonb,
	"domain" text,
	"favorite" boolean DEFAULT false NOT NULL,
	"offer_page_url" text,
	"place_id" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "profile_insight" ADD CONSTRAINT "profile_insight_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assistant_chat" ADD CONSTRAINT "assistant_chat_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "provider" ADD CONSTRAINT "provider_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "neon_auth"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "provider_user_idx" ON "provider" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "provider_user_name_place_uq" ON "provider" USING btree ("user_id",lower("name"),"place_id");