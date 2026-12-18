import "server-only";
import { z } from "zod";
import { isFakeMode } from "@/lib/integrations/mode";
import { assertUnderTokenTier } from "@/lib/domain/aiBudget";
import { AUTOMATIC_GROUPS, type BuilderText } from "@/lib/domain/automaticBudget";
import { askAgent, type AgentUsage } from "./eveAsk";

export const BUDGET_BUILDER_AGENT = "budget-builder";

const text = (max: number) => z.string().max(max);
export const builderTextSchema = z.object({
  summary: text(1200),
  savingsTarget: text(20),
  categories: z
    .array(
      z.object({
        name: text(80),
        kind: z.enum(["income", "expense"]),
        group: z.enum(AUTOMATIC_GROUPS),
        rationale: text(500),
        items: z
          .array(z.object({ line: text(10), name: text(120), frequency: text(20), amount: text(20) }))
          .max(60),
      }),
    )
    .max(30),
});

export interface BudgetBuilderPort {
  build(input: unknown): Promise<{ text: BuilderText; usage: AgentUsage }>;
}

export function builderPromptText(input: unknown): string {
  const prompt = JSON.stringify(input);
  assertUnderTokenTier(prompt);
  return prompt;
}

const eveBuilder: BudgetBuilderPort = {
  async build(input) {
    const { data, usage } = await askAgent(BUDGET_BUILDER_AGENT, builderPromptText(input), builderTextSchema);
    return { text: data, usage };
  },
};

type FakeLine = {
  id: string;
  kind: "income" | "expense";
  payee: string;
  payeeCategory: string;
  frequency: string;
  typicalAmount: string;
};

// Fake (INTEGRATIONS_MODE=fake): one category per payee category, each line as is, a 10% savings goal.
// FAKE_BUILDER_FAIL makes it throw (AC-15.3).
const fakeBuilder: BudgetBuilderPort = {
  async build(input) {
    if (process.env.FAKE_BUILDER_FAIL === "1") throw new Error("[agents/budget-builder] fake failure");
    const lines = (input as { lines: FakeLine[] }).lines.filter((l) => l.frequency !== "one_time");
    const groups = new Map<string, FakeLine[]>();
    for (const l of lines)
      groups.set(`${l.kind}:${l.payeeCategory}`, [...(groups.get(`${l.kind}:${l.payeeCategory}`) ?? []), l]);
    const income = lines.filter((l) => l.kind === "income").reduce((s, l) => s + Number(l.typicalAmount), 0);
    return {
      text: {
        summary: `Test draft from ${lines.length} regular payees.`,
        savingsTarget: (income * 0.1 * 12).toFixed(2),
        categories: [...groups.values()].map((group) => ({
          name: group[0]!.payeeCategory,
          kind: group[0]!.kind,
          group: group[0]!.kind === "income" ? "none" : "needs",
          rationale: `Test rationale for ${group[0]!.payeeCategory}.`,
          items: group.map((l) => ({
            line: l.id,
            name: l.payee,
            frequency: l.frequency,
            amount: l.typicalAmount,
          })),
        })),
      },
      usage: { tokensIn: 2000, tokensOut: 600 },
    };
  },
};

export function budgetBuilderAgent(): BudgetBuilderPort {
  return isFakeMode() ? fakeBuilder : eveBuilder;
}
