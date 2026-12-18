import "server-only";
import { and, eq, ne } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import { budget } from "@/db/schema";
import { getBudget } from "@/lib/data/budgets";
import type { BudgetDetail } from "@/lib/domain/budgetModel";
import { dashboardBudget } from "@/lib/domain/dashboard";
import type { IsoDate } from "@/lib/domain/dates";

// S-08 (AC-21.1): the budget covering today, else the next to start, else the latest that ended.
export async function getDashboardBudget(
  db: Database,
  userId: string,
  today: IsoDate,
): Promise<BudgetDetail | null> {
  const rows = await db
    .select({ id: budget.id, status: budget.status, startDate: budget.startDate, endDate: budget.endDate })
    .from(budget)
    .where(and(eq(budget.userId, userId), ne(budget.status, "draft")));
  const chosen = dashboardBudget(rows, today);
  return chosen ? getBudget(db, userId, chosen.id) : null;
}
