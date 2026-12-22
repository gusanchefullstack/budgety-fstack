ALTER TABLE "budget_item" DROP CONSTRAINT "budget_item_amount_positive";--> statement-breakpoint
ALTER TABLE "budget_item" ADD COLUMN "is_category_line" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "category" ADD COLUMN "monthly_amount" numeric(20, 4);--> statement-breakpoint
CREATE UNIQUE INDEX "budget_item_one_category_line_uq" ON "budget_item" USING btree ("category_id") WHERE "budget_item"."is_category_line";--> statement-breakpoint
ALTER TABLE "budget_item" ADD CONSTRAINT "budget_item_amount_positive" CHECK ("budget_item"."amount" > 0 or ("budget_item"."is_category_line" and "budget_item"."amount" = 0));--> statement-breakpoint
ALTER TABLE "category" ADD CONSTRAINT "category_monthly_amount_non_negative" CHECK (coalesce("category"."monthly_amount", 0) >= 0);