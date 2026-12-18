-- P7: a bucket's real date is the latest allocated payment that still stands. Buckets refreshed before
-- this rule kept a reversed payment's date; recompute those (only buckets that hold a reversal).
UPDATE "bucket" b SET "real_date" = t.latest
FROM (
  SELECT bk."id",
    max(tx."date") FILTER (
      WHERE tx."reversal_of_id" IS NULL
        AND NOT EXISTS (SELECT 1 FROM "transaction" r WHERE r."reversal_of_id" = tx."id")
    ) AS latest
  FROM "bucket" bk
  JOIN "transaction" tx ON tx."bucket_id" = bk."id" AND tx."status" = 'allocated'
  WHERE bk."id" IN (SELECT "bucket_id" FROM "transaction" WHERE "reversal_of_id" IS NOT NULL AND "bucket_id" IS NOT NULL)
  GROUP BY bk."id"
) t
WHERE b."id" = t."id";
