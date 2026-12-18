// F-15 Automatic budgets (AG-01, AC-15.1 – AC-15.3, D-116). Code summarises the history (the Assisted lines);
// the Budget Builder groups them into categories, sets amounts, frequencies and a savings goal, and explains
// each category. Its answer is checked here with the same rules as a manual budget before anything is saved.
import {
  ASSISTED_MESSAGES,
  assistedFrequencies,
  scheduleFor,
  type AssistedDraft,
  type AssistedFrequency,
  type AssistedLine,
  type AssistedSchedule,
} from "./assistedBudget";
import type { IsoDate } from "./dates";

export const AUTOMATIC_GROUPS = ["needs", "wants", "savings", "none"] as const;
const DECIMAL = /^\d{1,13}(\.\d{1,2})?$/;

export type BuilderText = {
  summary: string;
  savingsTarget: string;
  categories: {
    name: string;
    kind: "income" | "expense";
    group: (typeof AUTOMATIC_GROUPS)[number];
    rationale: string;
    items: { line: string; name: string; frequency: string; amount: string }[];
  }[];
};

// What the model sees: the period, the summary lines (with refs, not our ids) and, if any, the profile notes.
export function builderPrompt(
  draft: AssistedDraft,
  budget: { startDate: IsoDate; endDate: IsoDate },
  about: { family: string[]; hobbies: string[] } | null,
): { refs: Map<string, AssistedLine>; input: unknown } {
  const all = [...draft.recurring, ...draft.onceOnly];
  const refs = new Map(all.map((line, i) => [`l${i + 1}`, line]));
  return {
    refs,
    input: {
      period: { start: budget.startDate, end: budget.endDate },
      currency: draft.currency,
      historyMonths: draft.months,
      lines: [...refs.entries()].map(([id, l]) => ({
        id,
        kind: l.kind,
        payee: l.entity.name,
        payeeCategory: l.category,
        frequency: l.frequency,
        typicalAmount: l.amount,
        occurrences: l.occurrences,
        lastDate: l.lastDate,
      })),
      about: about && (about.family.length || about.hobbies.length) ? about : null,
    },
  };
}

export type AutomaticItem = {
  kind: "income" | "expense";
  category: string;
  needsWantsSavings: "needs" | "wants" | "savings" | null;
  name: string;
  payorId: string | null;
  providerId: string | null;
  amount: string;
  schedule: AssistedSchedule;
};

export type AutomaticDraft = {
  summary: string;
  savingsTarget: string;
  items: AutomaticItem[];
  rationales: Record<string, string>;
};

const clean = (text: string, max: number) => text.replace(/\s+/g, " ").trim().slice(0, max);

// AC-15.3: no usable item → failure. Unknown or reused lines, a kind that doesn't match the line, bad amounts
// or frequencies are corrected from the history rather than trusted.
export function readBuilderText(
  text: BuilderText,
  refs: Map<string, AssistedLine>,
  budget: { startDate: IsoDate; endDate: IsoDate; baseCurrency: string },
  currency: string,
): { ok: true; draft: AutomaticDraft } | { ok: false; error: string } {
  if (budget.baseCurrency !== currency) return { ok: false, error: ASSISTED_MESSAGES.currency(currency) };
  const used = new Set<string>();
  const items: AutomaticItem[] = [];
  const rationales: Record<string, string> = {};
  for (const c of text.categories) {
    const categoryName = clean(c.name, 60);
    if (!categoryName) continue;
    for (const raw of c.items) {
      const ref = raw.line.trim().toLowerCase();
      const line = refs.get(ref);
      if (!line || used.has(ref) || line.kind !== c.kind) continue;
      used.add(ref);
      const frequency = (assistedFrequencies as string[]).includes(raw.frequency)
        ? (raw.frequency as AssistedFrequency)
        : line.frequency;
      const amount =
        DECIMAL.test(raw.amount.trim()) && Number(raw.amount) > 0 ? raw.amount.trim() : line.amount;
      items.push({
        kind: line.kind,
        category: categoryName,
        needsWantsSavings: line.kind === "expense" && c.group !== "none" ? c.group : null,
        name: clean(raw.name, 80) || line.entity.name,
        payorId: line.entity.kind === "payor" ? line.entity.id : null,
        providerId: line.entity.kind === "provider" ? line.entity.id : null,
        amount,
        schedule: scheduleFor(frequency, line.lastDate, budget),
      });
      const rationale = clean(c.rationale, 300);
      if (rationale) rationales[`${line.kind}:${categoryName}`] = rationale;
    }
  }
  if (items.length === 0) return { ok: false, error: "no items" };
  const target = text.savingsTarget.trim();
  return {
    ok: true,
    draft: {
      summary: clean(text.summary, 600),
      savingsTarget: DECIMAL.test(target) ? target : "0",
      items,
      rationales,
    },
  };
}
