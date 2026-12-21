import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/data/db";
import {
  account,
  agentBatch,
  allocationSuggestion,
  agentLog as agentLogs,
  agentResult,
  alert,
  budget,
  jobRun,
  payor,
  profile,
  provider,
  transaction,
} from "@/db/schema";
import type { BudgetInput, ItemInput } from "@/lib/domain/budgetForms";
import type { AdviceView, AnalysisView, ForecastView } from "@/lib/domain/agentViews";
import { AI_PAUSED_MESSAGE } from "@/lib/domain/aiBudget";
import { AUTOMATIC_FAILED_MESSAGE } from "@/lib/domain/agentViews";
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
const dispatch = await import("@/lib/jobs/dispatch");
const { batchPort } = await import("@/lib/agents/batch");
const txs = await import("@/lib/data/transactions");
const suggest = await import("@/lib/agents/suggest");
const suggestionData = await import("@/lib/data/allocationSuggestions");
const build = await import("@/lib/agents/buildBudget");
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
  delete process.env.FAKE_ALLOCATOR_FAIL;
  delete process.env.FAKE_BUILDER_FAIL;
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

describe("P8 daily dispatcher (C-08, D-119)", () => {
  // A day in March 2027 that falls in this user's weekly slot.
  function slotDay(userId: string): Date {
    const day = new Date("2027-03-15T09:00:00Z");
    while (dispatch.daySlot(day) !== dispatch.weeklySlot(userId)) day.setUTCDate(day.getUTCDate() + 1);
    return day;
  }

  const deps = () => {
    const sent: { to: string; subject: string }[] = [];
    return {
      sent,
      deps: {
        batch: batchPort(),
        send: async (e: { to: string; subject: string; text: string }) => void sent.push(e),
      },
    };
  };

  it("AC-23.3 weekly: submitted in the user's slot, collected the next day, skipped while nothing changed", async () => {
    const owner = await user();
    const budgetId = await household(owner);
    await db.insert(profile).values({ userId: owner, timezone: "UTC" });
    const day = slotDay(owner);
    const { deps: d } = deps();

    const first = await dispatch.submitWeekly(db, d, day, { only: [owner] });
    expect(first.weekly).toBe("ran");
    const batches = await db.select().from(agentBatch);
    const mine = batches.filter((b) => (b.items as { userId: string }[]).some((i) => i.userId === owner));
    expect(mine).toHaveLength(1);
    expect(
      (mine[0]!.items as { userId: string; kind: string }[])
        .filter((i) => i.userId === owner)
        .map((i) => i.kind),
    ).toEqual(["analyzer", "forecast", "advisor"]);
    // A second run the same day doesn't submit the user again.
    await dispatch.submitWeekly(db, d, day, { only: [owner] });
    const again = (await db.select().from(agentBatch)).filter((b) =>
      (b.items as { userId: string }[]).some((i) => i.userId === owner),
    );
    expect(again).toHaveLength(1);
    const [claimRow] = await db.select().from(jobRun).where(eq(jobRun.userId, owner));
    expect(claimRow?.status).toBe("done");

    const nextDay = new Date(day.getTime() + 24 * 60 * 60 * 1000);
    await dispatch.collectBatches(db, d, nextDay);
    const stored = await db.select().from(agentResult).where(eq(agentResult.userId, owner));
    expect(stored.map((r) => [r.agent, r.trigger]).sort()).toEqual([
      ["advisor", "weekly"],
      ["analyzer", "weekly"],
      ["forecast", "weekly"],
    ]);
    expect(await alerts.activeAlerts(db, owner)).toHaveLength(1);
    const logs = await db.select().from(agentLogs).where(eq(agentLogs.userId, owner));
    expect(logs).toHaveLength(3);

    // A week later, nothing changed: no new requests for this user.
    const weekLater = new Date(day.getTime() + 7 * 24 * 60 * 60 * 1000);
    const third = await dispatch.submitWeekly(db, d, weekLater, { only: [owner] });
    expect(third.skippedUnchanged).toBeGreaterThanOrEqual(3);
    const latest = (await db.select().from(agentBatch)).filter((b) =>
      (b.items as { userId: string }[]).some((i) => i.userId === owner),
    );
    expect(latest).toHaveLength(1);
    expect(budgetId).toBeTruthy();
  });

  it("AC-28.3 weekly runs pause from 80% of the monthly cap", async () => {
    await usage.addToAppCounter(db, "ai_spend:2098-05", 8.5);
    const { deps: d } = deps();
    expect(await dispatch.submitWeekly(db, d, new Date("2098-05-10T09:00:00Z"))).toEqual({
      weekly: "paused",
      submitted: 0,
      skippedUnchanged: 0,
    });
  });

  it("budgets past their end date are closed", async () => {
    const owner = await user();
    const budgetId = await household(owner);
    expect(await dispatch.closeEndedBudgets(db, "2028-01-05")).toBeGreaterThanOrEqual(1);
    const [row] = await db.select({ status: budget.status }).from(budget).where(eq(budget.id, budgetId));
    expect(row?.status).toBe("closed");
  });

  it("AC-04.7 the password reminder goes once, 7 days before expiry", async () => {
    const owner = await user();
    const now = new Date("2027-06-01T09:00:00Z");
    await db
      .insert(profile)
      .values({ userId: owner, passwordChangedAt: new Date(now.getTime() - 175 * 24 * 60 * 60 * 1000) });
    const { sent, deps: d } = deps();
    await dispatch.remindPasswords(db, d, now);
    await dispatch.remindPasswords(db, d, new Date(now.getTime() + 24 * 60 * 60 * 1000));
    expect(sent.filter((e) => e.to === `it-${owner}@example.com`)).toHaveLength(1);
  });

  it("the owner is emailed once at 50% and once at 80% of the cap", async () => {
    process.env.AI_OWNER_EMAIL = "owner@example.com";
    try {
      // A month no other run has used, so the counters start at zero.
      const year = 3000 + Math.floor(Math.random() * 6000);
      const now = new Date(`${year}-02-10T09:00:00Z`);
      const key = `ai_spend:${year}-02`;
      const { sent, deps: d } = deps();
      await usage.addToAppCounter(db, key, 5.5);
      expect(await dispatch.ownerMeterAlerts(db, d, now)).toEqual([0.5]);
      expect(await dispatch.ownerMeterAlerts(db, d, now)).toEqual([]);
      await usage.addToAppCounter(db, key, 3);
      expect(await dispatch.ownerMeterAlerts(db, d, now)).toEqual([0.8]);
      expect(sent.map((e) => e.subject)).toEqual([
        "Budgety AI spend at 50% of the monthly cap",
        "Budgety AI spend at 80% of the monthly cap",
      ]);
    } finally {
      delete process.env.AI_OWNER_EMAIL;
    }
  });
});

describe("P8 AG-02 suggestions (F-18, AC-18.3, AC-18.4, D-113)", () => {
  // A Needs-review expense: no provider, so the P5 rule can't place it.
  async function reviewExpense(owner: string, amount = "990"): Promise<string> {
    const [acct] = await db
      .insert(account)
      .values({
        userId: owner,
        name: "Checking",
        institution: "Bank",
        type: "checking",
        currency: "USD",
        balance: "5000",
      })
      .returning({ id: account.id });
    const saved = await txs.saveTransaction(db, owner, null, {
      type: "expense",
      accountId: acct!.id,
      date: "2027-02-03",
      amount,
      currency: "USD",
      description: "Transfer to landlord",
      toAccountId: null,
      payorId: null,
      providerId: null,
    });
    if (saved.kind !== "ok") throw new Error(saved.kind);
    return saved.id;
  }

  it("AC-18.3 / AC-18.4 suggests the ranked item; the suggestion alone changes nothing; Approve allocates", async () => {
    const owner = await user();
    await household(owner);
    const id = await reviewExpense(owner);
    expect(await suggest.suggestAllocations(db, owner, [id])).toEqual({ suggested: 1 });
    // Asking again doesn't call the agent for the same row.
    expect(await suggest.suggestAllocations(db, owner, [id])).toEqual({ suggested: 0 });

    const views = await suggestionData.suggestionViews(db, owner, [id]);
    expect(views.get(id)).toMatchObject({
      state: "ready",
      item: "Rent",
      category: "Housing",
      periodStart: "2027-02-01",
      counterparty: { name: "Landlord" },
    });
    const [before] = await db.select().from(transaction).where(eq(transaction.id, id));
    expect(before).toMatchObject({ status: "confirmed", bucketId: null });

    const ready = await suggestionData.readySuggestion(db, owner, id);
    const allocated = await txs.allocateManually(db, owner, id, ready!.itemId);
    expect(allocated.kind).toBe("ok");
    const [after] = await db.select().from(transaction).where(eq(transaction.id, id));
    expect(after?.status).toBe("allocated");
    const logs = await db.select().from(agentLogs).where(eq(agentLogs.userId, owner));
    expect(logs.map((l) => l.agent)).toEqual(["AG-02"]);
    expect(JSON.stringify(logs)).not.toContain("landlord");
  });

  it("AC-18.3 Skip keeps the row in Needs review; another user can't skip or read it", async () => {
    const owner = await user();
    const other = await user();
    await household(owner);
    const id = await reviewExpense(owner);
    await suggest.suggestAllocations(db, owner, [id]);
    expect(await suggest.suggestAllocations(db, other, [id])).toEqual({ suggested: 0 });
    expect(await suggestionData.skipSuggestion(db, other, id)).toBe(false);
    expect((await suggestionData.suggestionViews(db, other, [id])).size).toBe(0);
    expect(await suggestionData.skipSuggestion(db, owner, id)).toBe(true);
    expect((await suggestionData.suggestionViews(db, owner, [id])).get(id)).toEqual({ state: "skipped" });
    expect(await suggestionData.readySuggestion(db, owner, id)).toBeNull();
    const counts = await txs.countTransactions(db, owner);
    expect(counts.review).toBe(1);
  });

  it("D-113 editing the budget's items clears its suggestions", async () => {
    const owner = await user();
    const budgetId = await household(owner);
    const id = await reviewExpense(owner);
    await suggest.suggestAllocations(db, owner, [id]);
    const detail = await budgets.getBudget(db, owner, budgetId);
    const rent = detail!.categories.flatMap((c) => c.items).find((i) => i.name === "Rent")!;
    const saved = await budgets.saveItem(
      db,
      owner,
      budgetId,
      rent.id,
      { ...item("Rent", rent.categoryId, rent.providerId!, "1100") },
      TODAY,
    );
    expect(saved.kind).toBe("ok");
    expect(
      await db.select().from(allocationSuggestion).where(eq(allocationSuggestion.userId, owner)),
    ).toEqual([]);
  });

  it("a failed call leaves the row to allocate by hand and logs the error", async () => {
    const owner = await user();
    await household(owner);
    const id = await reviewExpense(owner);
    process.env.FAKE_ALLOCATOR_FAIL = "1";
    expect(await suggest.suggestAllocations(db, owner, [id])).toEqual({ suggested: 0 });
    expect((await suggestionData.suggestionViews(db, owner, [id])).get(id)).toEqual({ state: "none" });
    const logs = await db.select().from(agentLogs).where(eq(agentLogs.userId, owner));
    expect(logs.some((l) => l.level === "error")).toBe(true);
  });
});

describe("P8 AG-01 Automatic budgets (F-15, D-116)", () => {
  // Three months of salary and rent on the 2027 household budget, so there is history to build from.
  async function withHistory(owner: string): Promise<void> {
    await household(owner);
    const [acct] = await db
      .insert(account)
      .values({
        userId: owner,
        name: "Main",
        institution: "Bank",
        type: "checking",
        currency: "USD",
        balance: "9000",
      })
      .returning({ id: account.id });
    const [pay] = await db.select({ id: payor.id }).from(payor).where(eq(payor.userId, owner));
    const [prov] = await db.select({ id: provider.id }).from(provider).where(eq(provider.userId, owner));
    for (const m of ["01", "02", "03"]) {
      for (const [type, amount, payorId, providerId] of [
        ["income", "3000", pay!.id, null],
        ["expense", "1000", null, prov!.id],
      ] as const) {
        const saved = await txs.saveTransaction(db, owner, null, {
          type,
          accountId: acct!.id,
          date: `2027-${m}-05`,
          amount,
          currency: "USD",
          description: "",
          toAccountId: null,
          payorId,
          providerId,
        });
        if (saved.kind !== "ok") throw new Error(saved.kind);
      }
    }
  }
  const input = (startDate: string, endDate: string): BudgetInput => ({
    ...budgetInput,
    name: `Auto ${startDate.slice(0, 4)}`,
    startDate,
    endDate,
    savingsTarget: "0",
  });

  it("AC-15.1 / AC-15.2 the draft is saved as a Draft with rationales; it takes no allocations; Approve checks overlap", async () => {
    const owner = await user();
    await withHistory(owner);
    const built = await build.buildAutomaticBudget(db, owner, input("2028-01-01", "2028-12-31"), TODAY);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const draft = await budgets.getBudget(db, owner, built.id);
    expect(draft).toMatchObject({ status: "draft", mode: "automatic" });
    expect(draft!.rationale?.summary).toContain("Test draft");
    expect(Object.values(draft!.rationale?.categories ?? {})).toHaveLength(draft!.categories.length);
    expect(draft!.categories.map((c) => [c.kind, c.items.map((i) => [i.name, i.amount])])).toEqual(
      expect.arrayContaining([
        ["income", [["Acme", "3000.0000"]]],
        ["expense", [["Landlord", "1000.0000"]]],
      ]),
    );
    expect(Number(draft!.savingsTarget)).toBeGreaterThan(0);

    // AC-15.2: nothing allocates into a Draft.
    const [acct] = await db.select({ id: account.id }).from(account).where(eq(account.userId, owner));
    const [pay] = await db.select({ id: payor.id }).from(payor).where(eq(payor.userId, owner));
    const into = await txs.saveTransaction(db, owner, null, {
      type: "income",
      accountId: acct!.id,
      date: "2028-01-05",
      amount: "3000",
      currency: "USD",
      description: "",
      toAccountId: null,
      payorId: pay!.id,
      providerId: null,
    });
    if (into.kind !== "ok") throw new Error(into.kind);
    const [row] = await db.select().from(transaction).where(eq(transaction.id, into.id));
    expect(row).toMatchObject({ status: "confirmed", bucketId: null });

    // A second draft over the active 2027 budget is fine until Approve.
    const overlapping = await build.buildAutomaticBudget(db, owner, input("2027-06-01", "2028-05-31"), TODAY);
    expect(overlapping.ok).toBe(true);
    if (!overlapping.ok) return;
    expect(await budgets.approveDraft(db, owner, overlapping.id)).toEqual({
      kind: "overlap",
      name: "Household",
    });

    const other = await user();
    expect(await budgets.approveDraft(db, other, built.id)).toEqual({ kind: "not_found" });
    expect(await budgets.approveDraft(db, owner, built.id)).toEqual({ kind: "approved" });
    expect((await budgets.getBudget(db, owner, built.id))?.status).toBe("active");
    expect(await budgets.approveDraft(db, owner, built.id)).toEqual({ kind: "not_found" });

    const logs = await db.select().from(agentLogs).where(eq(agentLogs.userId, owner));
    expect(logs.filter((l) => l.agent === "AG-01")).toHaveLength(2);
    expect(JSON.stringify(logs)).not.toContain("Acme");
  });

  it("AC-15.3 a failed run saves nothing and writes agent_logs; no history fails the same way", async () => {
    const owner = await user();
    await withHistory(owner);
    process.env.FAKE_BUILDER_FAIL = "1";
    const failed = await build.buildAutomaticBudget(db, owner, input("2028-01-01", "2028-12-31"), TODAY);
    expect(failed).toEqual({ ok: false, error: AUTOMATIC_FAILED_MESSAGE });
    expect(await budgets.countBudgets(db, owner)).toBe(1);
    const logs = await db.select().from(agentLogs).where(eq(agentLogs.userId, owner));
    expect(logs.some((l) => l.agent === "AG-01" && l.level === "error")).toBe(true);

    const fresh = await user();
    expect(await build.buildAutomaticBudget(db, fresh, input("2028-01-01", "2028-12-31"), TODAY)).toEqual({
      ok: false,
      error: AUTOMATIC_FAILED_MESSAGE,
    });
  });
});

describe("D-146 AI record retention (architecture § 4.2)", () => {
  const retention = () => import("@/lib/data/retention");
  const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

  it("deletes AI logs after 90 days and old results, but keeps each budget's latest result", async () => {
    const owner = await user();
    const budgetId = await household(owner);
    const log = (days: number, message: string) => ({
      userId: owner,
      agent: "AG-03",
      runId: message,
      level: "info" as const,
      message,
      createdAt: daysAgo(days),
    });
    await db.insert(agentLogs).values([log(91, "old"), log(89, "recent")]);
    const result = (agent: "analyzer" | "forecast", days: number, fingerprint: string) => ({
      userId: owner,
      budgetId,
      agent,
      trigger: "weekly" as const,
      fingerprint,
      data: {},
      createdAt: daysAgo(days),
    });
    await db
      .insert(agentResult)
      .values([
        result("analyzer", 400, "a-oldest"),
        result("analyzer", 380, "a-old"),
        result("analyzer", 10, "a-latest"),
        result("forecast", 500, "f-only"),
      ]);
    await db.insert(agentBatch).values([
      { id: `done-${owner}`, status: "collected", items: [], submittedAt: daysAgo(120) },
      { id: `waiting-${owner}`, status: "submitted", items: [], submittedAt: daysAgo(120) },
    ]);

    const { pruneAiRecords } = await retention();
    const summary = await pruneAiRecords(db, NOW);
    expect(summary.logs).toBeGreaterThanOrEqual(1);
    expect(summary.results).toBeGreaterThanOrEqual(2);

    const logs = await db.select().from(agentLogs).where(eq(agentLogs.userId, owner));
    expect(logs.map((l) => l.message)).toEqual(["recent"]);
    const results = await db.select().from(agentResult).where(eq(agentResult.userId, owner));
    // The forecast's only result is over 12 months old but still the latest, so the page keeps showing it.
    expect(results.map((r) => r.fingerprint).sort()).toEqual(["a-latest", "f-only"]);
    const batches = (await db.select().from(agentBatch)).map((b) => b.id);
    expect(batches).toContain(`waiting-${owner}`);
    expect(batches).not.toContain(`done-${owner}`);
    await db.delete(agentBatch).where(eq(agentBatch.id, `waiting-${owner}`));

    // A second run finds nothing more of this user's to delete.
    await pruneAiRecords(db, NOW);
    expect(await db.select().from(agentResult).where(eq(agentResult.userId, owner))).toHaveLength(2);
  });
});
