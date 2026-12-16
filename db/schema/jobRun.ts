import { date, integer, pgEnum, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { authUser } from "@/db/schema/neonAuth";

export const jobStatusEnum = pgEnum("job_status", ["pending", "done", "failed"]);

export const jobRun = pgTable(
  "job_run",
  {
    job: text("job").notNull(),
    runDate: date("run_date").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    status: jobStatusEnum("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.job, table.runDate, table.userId] })],
);
