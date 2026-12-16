import { jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { authUser } from "@/db/schema/neonAuth";

export type Routines = { weekday: string[]; weekend: string[] };

// One current insight per user: a re-run of the assistant replaces it (spec § 6.1 ProfileInsight).
export const profileInsight = pgTable("profile_insight", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => authUser.id, { onDelete: "cascade" }),
  family: jsonb("family").$type<string[]>().notNull(),
  hobbies: text("hobbies").array().notNull(),
  routines: jsonb("routines").$type<Routines>().notNull(),
  transcript: text("transcript").notNull(),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ProfileInsight = typeof profileInsight.$inferSelect;
