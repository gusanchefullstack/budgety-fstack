import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/data/db";
import { agentLog as agentLogs, agentResult, alert, payor, provider } from "@/db/schema";
import type { BudgetInput, ItemInput } from "@/lib/domain/budgetForms";
import type { AdviceView, AnalysisView, ForecastView } from "@/lib/domain/agentViews";
import { AI_PAUSED_MESSAGE } from "@/lib/domain/aiBudget";
import { createAuthUser, deleteAuthUser } from "./support";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/analytics/server", () => ({ captureServerEvent: vi.fn() }));

let db: Database;
const created: string[] = [];
const budgets = await import("@/lib/data/budgets");
const usage = await import("@/lib/data/usage");
const runs = await import("@/lib/agents/analystRuns");
const page = await import("@/lib/agents/analystPage");
const alerts = await import("@/lib/data/alerts");
const TODAY = "2027-03-20";
const NOW = new Date("2027-03-20T12:00:00Z");

beforeAll(async () => {
  const { createDb } = await import("@/lib/data/db");
  db = createDb(process.env.DATABASE_URL_TEST ?? "");
});

afterAll(async () => {
  for (const id of created) await deleteAuthUser(db, id);
});

afterEach(() => {
  delete process.env.FAKE_ANALYST_FAIL;
});

async function user(): Promise<string> {
  const id = await createAuthUser(db, true);
  created.push(id);
  return id;
}

const budgetInput: BudgetInput = {
  name: "Household",
  startDate: "2027-01-01",
  endDate: "2027-12-31",
  baseCurrency: "USD",
  savingsTarget: "20000",
  minIncome: null,
  maxExpense: null,
};

const item = (name: string, categoryId: string, counterpartyId: string, amount: string): ItemInput => ({
  name,
  categoryId,
  frequency: "monthly",
  amount,
  expectedDate: null,
  weekday: null,
  dayOfMonth: 1,
  month: null,
  intervalN: null,
  intervalUnit: null,
  startDate: "2027-01-01",
  endDate: "2027-12-31",
  counterpartyId,
});

// Salary 3000/month and Rent 1000/month, no transactions yet: income is behind by March.
async function household(owner: string): Promise<string> {
  const [prov] = await db
    .insert(provider)
    .values({ userId: owner, name: "Landlord", category: "housing", currency: "USD" })
    .returning({ id: provider.id });
  const [pay] = await db
    .insert(payor)
    .values({ userId: owner, name: "Acme", category: "employer", currency: "USD" })
    .returning({ id: payor.id });
  const saved = await budgets.createBudget(db, owner, budgetInput);
  if (saved.kind !== "saved") throw new Error(saved.kind);
  for (const [cat, kind, name, cp, amount] of [
    ["Salary", "income", "Acme pay", pay!.id, "3000"],
    ["Housing", "expense", "Rent", prov!.id, "1000"],
  ] as const) {
    const c = await budgets.addCategory(
      db,
      owner,
      saved.id,
      { name: cat, kind, needsWantsSavings: kind === "expense" ? "needs" : null },
      TODAY,
    );
    if (c.kind !== "ok") throw new Error(c.kind);
    const it = await budgets.saveItem(db, owner, saved.id, null, item(name, c.value, cp, amount), TODAY);
    if (it.kind !== "ok") throw new Error(it.kind);
  }
  return saved.id;
}

describe("P8 analysts (F-23 – F-25, F-28)", () => {
  it("AC-23.2 the 6th refresh of the day is refused, even when requests race", async () => {
    const owner = await user();
    const results = await Promise.all(
      Array.from({ length: 8 }, () => usage.takeDailyRefresh(db, owner, "2027-03-20", 5)),
    );
    expect(results.filter((r) => r !== null)).toHaveLength(5);
    expect(await usage.getUserCounter(db, owner, "refresh:2027-03-20")).toBe(5);
    expect(await usage.takeDailyRefresh(db, owner, "2027-03-21", 5)).toBe(1);
  });

  it("AC-23.1 / AC-24.1 / AC-25.1 refresh stores each result, logs the run, and the page reads it back", async () => {
    const owner = await user();
    const budgetId = await household(owner);
    for (const kind of ["analyzer", "forecast", "advisor"] as const)
      expect(await runs.refreshAnalyst(db, { userId: owner, kind, today: TODAY, now: NOW })).toEqual({
        ok: true,
      });

    const analysis = await page.loadAnalystPage<AnalysisView>(db, owner, "analyzer", TODAY);
    expect(analysis.budget?.id).toBe(budgetId);
    expect(analysis.refresh).toMatchObject({ used: 3, limit: 5 });
    expect(analysis.result?.trigger).toBe("on_demand");
    expect(analysis.result?.generatedAt).toEqual(NOW);
    expect(analysis.result?.warnings.map((w) => [w.item, w.level])).toEqual([["Acme pay", "behind"]]);
    expect(analysis.result?.warnings[0]?.text).toBe("Test note for Acme pay.");

    const forecast = await page.loadAnalystPage<ForecastView>(db, owner, "forecast", TODAY);
    expect(forecast.result?.method).toContain("Test method");
    const advice = await page.loadAnalystPage<AdviceView>(db, owner, "advisor", TODAY);
    expect(advice.result?.actions.length).toBeGreaterThan(0);

    const logs = await db.select().from(agentLogs).where(eq(agentLogs.userId, owner));
    expect(logs.map((l) => l.agent).sort()).toEqual(["AG-03", "AG-04", "AG-05"]);
    expect(JSON.stringify(logs)).not.toContain("Acme");
  });

  it("AC-28.1 analyzer warnings become alerts; dismissed ones stay dismissed (D-117)", async () => {
    const owner = await user();
    await household(owner);
    await runs.refreshAnalyst(db, { userId: owner, kind: "analyzer", today: TODAY, now: NOW });
    const [first] = await alerts.activeAlerts(db, owner);
    expect(first).toMatchObject({ kind: "warning", title: "Acme pay is behind plan", href: "/analyzer" });

    expect(await alerts.dismissAlert(db, owner, first!.id)).toBe(true);
    await runs.refreshAnalyst(db, { userId: owner, kind: "analyzer", today: TODAY, now: NOW });
    expect(await alerts.activeAlerts(db, owner)).toEqual([]);
    const rows = await db.select().from(alert).where(eq(alert.userId, owner));
    expect(rows).toHaveLength(1);
  });

  it("AC-28.2 another user can't dismiss my alert", async () => {
    const owner = await user();
    const other = await user();
    await household(owner);
    await runs.refreshAnalyst(db, { userId: owner, kind: "analyzer", today: TODAY, now: NOW });
    const [mine] = await alerts.activeAlerts(db, owner);
    expect(await alerts.dismissAlert(db, other, mine!.id)).toBe(false);
    expect(await alerts.activeAlerts(db, owner)).toHaveLength(1);
  });

  it("AC-28.2 the needs-review alert returns only when the count grows past the dismissed one", async () => {
    const owner = await user();
    expect(await alerts.needsReviewDismissedAt(db, owner)).toBe(0);
    await alerts.dismissNeedsReview(db, owner, 4);
    await alerts.dismissNeedsReview(db, owner, 2);
    expect(await alerts.needsReviewDismissedAt(db, owner)).toBe(4);
  });

  it("AC-23.2 a failed run keeps the last result, uses the refresh and logs the failure", async () => {
    const owner = await user();
    const budgetId = await household(owner);
    await runs.refreshAnalyst(db, { userId: owner, kind: "analyzer", today: TODAY, now: NOW });
    process.env.FAKE_ANALYST_FAIL = "1";
    const failed = await runs.refreshAnalyst(db, { userId: owner, kind: "analyzer", today: TODAY });
    expect(failed).toEqual({ ok: false, error: runs.REFRESH_FAILED });
    const results = await db
      .select()
      .from(agentResult)
      .where(and(eq(agentResult.userId, owner), eq(agentResult.budgetId, budgetId)));
    expect(results).toHaveLength(1);
    expect(await usage.getUserCounter(db, owner, "refresh:2027-03-20")).toBe(2);
    const logs = await db.select().from(agentLogs).where(eq(agentLogs.userId, owner));
    expect(logs.some((l) => l.level === "error")).toBe(true);
  });

  it("AC-28.3 at the monthly cap, on-demand runs stop before using a refresh", async () => {
    const owner = await user();
    await household(owner);
    const capMonth = new Date("2099-01-15T00:00:00Z");
    await usage.addToAppCounter(db, "ai_spend:2099-01", 50);
    const result = await runs.refreshAnalyst(db, {
      userId: owner,
      kind: "advisor",
      today: TODAY,
      now: capMonth,
    });
    expect(result).toEqual({ ok: false, error: AI_PAUSED_MESSAGE });
    expect(await usage.getUserCounter(db, owner, "refresh:2027-03-20")).toBe(0);
  });

  it("no budget: refresh explains instead of running", async () => {
    const owner = await user();
    expect(await runs.refreshAnalyst(db, { userId: owner, kind: "analyzer", today: TODAY })).toEqual({
      ok: false,
      error: runs.NO_BUDGET,
    });
  });
});
