import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  historyKey,
  MAX_CANDIDATES,
  mergeSuggestions,
  rankCandidates,
  suggestPromptRow,
  type ReviewTransaction,
  type SuggestItem,
} from "@/lib/domain/suggestions";
import { ALLOCATOR_INSTRUCTIONS } from "@/lib/agents/prompts/allocator";
import { BUDGET_BUILDER_INSTRUCTIONS } from "@/lib/agents/prompts/budgetBuilder";
import { builderPrompt, readBuilderText } from "@/lib/domain/automaticBudget";
import { ANALYST_INSTRUCTIONS } from "@/lib/agents/prompts/analyst";

const monthly = (id: string) =>
  Array.from({ length: 12 }, (_, i) => {
    const m = String(i + 1).padStart(2, "0");
    return { id: `${id}-${m}`, periodStart: `2027-${m}-01`, periodEnd: `2027-${m}-28` };
  });

const item = (
  id: string,
  kind: "income" | "expense",
  amount: string,
  extra: Partial<SuggestItem> = {},
): SuggestItem => ({
  id,
  name: id,
  category: `${id} cat`,
  kind,
  amount,
  frequency: "monthly",
  payorId: null,
  providerId: null,
  buckets: monthly(id),
  ...extra,
});

const tx = (extra: Partial<ReviewTransaction> = {}): ReviewTransaction => ({
  id: "tx-1",
  type: "expense",
  date: "2027-02-10",
  amount: "98",
  currency: "USD",
  description: "Corner shop",
  payorId: null,
  providerId: "shop",
  counterparty: "Corner shop",
  ...extra,
});

describe("AC-18.3 AG-02 candidates (D-113)", () => {
  it("only items of the same kind with a bucket on the date; linked counterparty, history, then amount", () => {
    const items = [
      item("Salary", "income", "3000"),
      item("Gym", "expense", "40"),
      item("Groceries", "expense", "100"),
      item("Rent", "expense", "1000", { providerId: "landlord" }),
      item("Shop", "expense", "500", { providerId: "shop" }),
      item("Ended", "expense", "98", {
        buckets: [{ id: "x", periodStart: "2027-01-01", periodEnd: "2027-01-31" }],
      }),
    ];
    const history = new Map([[historyKey("shop", "groceries"), 4]]);
    const ranked = rankCandidates(tx(), items, history, "USD");
    expect(ranked.map((c) => c.item)).toEqual(["Shop", "Groceries", "Rent", "Gym"]);
    expect(ranked[0]).toMatchObject({ id: "c1", sameCounterparty: true, bucketId: "Shop-02" });
    expect(ranked[1]).toMatchObject({ id: "c2", pastMatches: 4 });
  });

  it("amount closeness is ignored when the currencies differ, and the list is capped", () => {
    const many = Array.from({ length: 20 }, (_, i) =>
      item(`I${String(i).padStart(2, "0")}`, "expense", String(10 + i)),
    );
    const ranked = rankCandidates(tx({ currency: "EUR", providerId: null }), many, new Map(), "USD");
    expect(ranked).toHaveLength(MAX_CANDIDATES);
    expect(ranked.every((c) => c.score === 0)).toBe(true);
  });

  it("the model sees no ids of ours: refs and candidate ids only", () => {
    const ranked = rankCandidates(tx(), [item("Groceries", "expense", "100")], new Map(), "USD");
    const row = suggestPromptRow("t1", tx(), ranked);
    expect(JSON.stringify(row)).not.toContain("tx-1");
    expect(JSON.stringify(row)).not.toContain("Groceries-02");
    expect(row.candidates[0]).toEqual({
      id: "c1",
      category: "Groceries cat",
      item: "Groceries",
      planned: "100",
      frequency: "monthly",
      sameCounterparty: false,
      pastMatches: 0,
    });
  });

  it("only an offered candidate counts; unknown ids, 'none' and missing answers are no suggestion", () => {
    const candidates = rankCandidates(tx(), [item("Groceries", "expense", "100")], new Map(), "USD");
    const batch = [
      { ref: "t1", transactionId: "a", candidates },
      { ref: "t2", transactionId: "b", candidates },
      { ref: "t3", transactionId: "c", candidates },
      { ref: "t4", transactionId: "d", candidates },
    ];
    const outcomes = mergeSuggestions(batch, {
      suggestions: [
        { transaction: "t1", candidate: "C1", reason: "  Usual grocery run. " },
        { transaction: "t2", candidate: "c9", reason: "made up" },
        { transaction: "t3", candidate: "none", reason: "" },
      ],
    });
    expect(outcomes).toEqual([
      {
        transactionId: "a",
        status: "ready",
        itemId: "Groceries",
        bucketId: "Groceries-02",
        reason: "Usual grocery run.",
      },
      { transactionId: "b", status: "none" },
      { transactionId: "c", status: "none" },
      { transactionId: "d", status: "none" },
    ]);
  });
});

describe("agent instructions are shared by the eve agent and the app (one source)", () => {
  it.each([
    ["agents/analyst/agent/instructions.md", ANALYST_INSTRUCTIONS],
    ["agents/transaction-allocator/agent/instructions.md", ALLOCATOR_INSTRUCTIONS],
    ["agents/budget-builder/agent/instructions.md", BUDGET_BUILDER_INSTRUCTIONS],
  ])("%s matches its prompt module", (file, text) => {
    expect(readFileSync(file, "utf8")).toBe(text);
  });
});

describe("AC-15.1 / AC-15.3 Budget Builder output is checked by code", () => {
  const line = (
    id: string,
    kind: "income" | "expense",
    amount: string,
    frequency: "monthly" | "one_time" = "monthly",
  ) => ({
    id: `k-${id}`,
    kind,
    entity: { kind: kind === "income" ? ("payor" as const) : ("provider" as const), id: `e-${id}`, name: id },
    category: kind === "income" ? "Employer" : "Housing",
    frequency,
    amount,
    occurrences: 6,
    lastDate: "2026-12-05",
  });
  const draft = {
    currency: "USD",
    months: 6,
    recurring: [line("Acme", "income", "3000"), line("Landlord", "expense", "1000")],
    onceOnly: [line("Sofa shop", "expense", "800", "one_time")],
  };
  const period = { startDate: "2027-01-01", endDate: "2027-12-31", baseCurrency: "USD" };

  it("the model sees refs and history, not our ids", () => {
    const { refs, input } = builderPrompt(draft, period, { family: ["partner"], hobbies: [] });
    expect([...refs.keys()]).toEqual(["l1", "l2", "l3"]);
    expect(JSON.stringify(input)).not.toContain("e-Acme");
    expect(JSON.stringify(input)).toContain('"payee":"Acme"');
  });

  it("keeps known lines once, with their kind; fixes bad amounts and frequencies from the history", () => {
    const { refs } = builderPrompt(draft, period, null);
    const read = readBuilderText(
      {
        summary: "  A plain   draft. ",
        savingsTarget: "abc",
        categories: [
          {
            name: "Salary",
            kind: "income",
            group: "none",
            rationale: "Paid monthly.",
            items: [
              { line: "L1", name: "Acme pay", frequency: "fortnightly", amount: "-5" },
              { line: "l2", name: "Wrong kind", frequency: "monthly", amount: "1000" },
            ],
          },
          {
            name: "Housing",
            kind: "expense",
            group: "needs",
            rationale: "Rent.",
            items: [
              { line: "l2", name: "Rent", frequency: "monthly", amount: "1000.00" },
              { line: "l2", name: "Rent again", frequency: "monthly", amount: "1000" },
              { line: "l9", name: "Invented", frequency: "monthly", amount: "50" },
            ],
          },
        ],
      },
      refs,
      period,
      "USD",
    );
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.draft.summary).toBe("A plain draft.");
    expect(read.draft.savingsTarget).toBe("0");
    expect(
      read.draft.items.map((i) => [i.name, i.kind, i.amount, i.schedule.frequency, i.needsWantsSavings]),
    ).toEqual([
      ["Acme pay", "income", "3000", "monthly", null],
      ["Rent", "expense", "1000.00", "monthly", "needs"],
    ]);
    expect(read.draft.items[0]).toMatchObject({ payorId: "e-Acme", providerId: null });
    expect(read.draft.rationales).toEqual({ "income:Salary": "Paid monthly.", "expense:Housing": "Rent." });
  });

  it("no usable item is a failure; another currency keeps the Assisted message", () => {
    const { refs } = builderPrompt(draft, period, null);
    const empty = { summary: "", savingsTarget: "0", categories: [] };
    expect(readBuilderText(empty, refs, period, "USD")).toEqual({ ok: false, error: "no items" });
    expect(readBuilderText(empty, refs, { ...period, baseCurrency: "EUR" }, "USD")).toMatchObject({
      ok: false,
    });
  });
});
