import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// Places cache (D-068, AC-07.4): one row per rounded search point and category, global (not per user).
// A row younger than 30 days answers the lookup without calling Google.
export const placesCache = pgTable("places_cache", {
  queryHash: text("query_hash").primaryKey(),
  payload: jsonb("payload").notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});
