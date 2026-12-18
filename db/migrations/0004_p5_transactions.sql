CREATE TABLE "fx_rate" (
	"from_ccy" text NOT NULL,
	"to_ccy" text NOT NULL,
	"date" date NOT NULL,
	"rate" numeric(20, 10) NOT NULL,
	CONSTRAINT "fx_rate_from_ccy_to_ccy_date_pk" PRIMARY KEY("from_ccy","to_ccy","date")
);
--> statement-breakpoint
ALTER TABLE "transaction" ADD COLUMN "account_amount" numeric(20, 4);--> statement-breakpoint
ALTER TABLE "transaction" ADD COLUMN "to_account_amount" numeric(20, 4);--> statement-breakpoint
-- Rows from P3/P4 tests were same-currency: the account amount is the amount.
UPDATE "transaction" SET "account_amount" = "amount", "to_account_amount" = CASE WHEN "type" = 'transfer' THEN "amount" END;--> statement-breakpoint
UPDATE "transaction" SET "fx_rate" = NULL, "base_amount" = NULL WHERE "status" <> 'allocated';--> statement-breakpoint
ALTER TABLE "transaction" ALTER COLUMN "account_amount" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_account_amount_positive" CHECK ("transaction"."account_amount" > 0);--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_to_account_amount" CHECK (("transaction"."type" = 'transfer') = ("transaction"."to_account_amount" is not null));--> statement-breakpoint
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_base_only_allocated" CHECK ("transaction"."status" = 'allocated' or ("transaction"."base_amount" is null and "transaction"."fx_rate" is null));--> statement-breakpoint
-- Rule 10 / AC-16.3: an allocated transaction can't be edited or deleted. Allowed: changing only the
-- allocation fields (unallocation by a budget change, moving to a regenerated bucket), and the cascade when
-- the user is deleted (AC-08.4: the user row is already gone when the cascade reaches this table).
CREATE OR REPLACE FUNCTION "transaction_guard_allocated"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" = 'allocated' AND EXISTS (SELECT 1 FROM "neon_auth"."user" WHERE "id" = OLD."user_id") THEN
      RAISE EXCEPTION 'transaction_allocated_immutable: allocated transactions cannot be deleted';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD."status" = 'allocated' AND (
    NEW."user_id", NEW."type", NEW."date", NEW."amount", NEW."currency", NEW."description", NEW."account_id",
    NEW."to_account_id", NEW."payor_id", NEW."provider_id", NEW."source", NEW."reversal_of_id",
    NEW."account_amount", NEW."to_account_amount"
  ) IS DISTINCT FROM (
    OLD."user_id", OLD."type", OLD."date", OLD."amount", OLD."currency", OLD."description", OLD."account_id",
    OLD."to_account_id", OLD."payor_id", OLD."provider_id", OLD."source", OLD."reversal_of_id",
    OLD."account_amount", OLD."to_account_amount"
  ) THEN
    RAISE EXCEPTION 'transaction_allocated_immutable: allocated transactions cannot be edited';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "transaction_guard_allocated"
  BEFORE UPDATE OR DELETE ON "transaction"
  FOR EACH ROW EXECUTE FUNCTION "transaction_guard_allocated"();
