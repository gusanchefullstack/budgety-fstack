import "server-only";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import { profileInsight } from "@/db/schema";
import { assistedDraft } from "@/lib/data/assisted";
import { createBudget } from "@/lib/data/budgets";
import { captureServerEvent } from "@/lib/analytics/server";
import { AI_PAUSED_MESSAGE } from "@/lib/domain/aiBudget";
import { AUTOMATIC_FAILED_MESSAGE } from "@/lib/domain/agentViews";
import { builderPrompt, readBuilderText } from "@/lib/domain/automaticBudget";
import type { BudgetInput } from "@/lib/domain/budgetForms";
import type { IsoDate } from "@/lib/domain/dates";
import { currentAiState, recordAiFailure, recordAiUsage } from "@/lib/ai/meter";
import { budgetBuilderAgent } from "./budgetBuilder";

const AGENT = "AG-01";
const TIMEOUT_MS = 60_000;

function withTimeout<T>(work: Promise<T>): Promise<T> {
  return Promise.race([
    work,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timed out after 60 s")), TIMEOUT_MS)),
  ]);
}

// AC-15.1 – AC-15.3: run the Budget Builder on the history summary and save its draft as a Draft budget.
export async function buildAutomaticBudget(
  db: Database,
  userId: string,
  input: BudgetInput,
  today: IsoDate,
  now = new Date(),
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if ((await currentAiState(db, now)) === "stopped") return { ok: false, error: AI_PAUSED_MESSAGE };
  const history = await assistedDraft(db, userId, today);
  if (!history) return { ok: false, error: AUTOMATIC_FAILED_MESSAGE };
  const [insight] = await db
    .select({ family: profileInsight.family, hobbies: profileInsight.hobbies })
    .from(profileInsight)
    .where(eq(profileInsight.userId, userId));
  const { refs, input: prompt } = builderPrompt(history, input, insight ?? null);

  const runId = randomUUID();
  try {
    const { text, usage } = await withTimeout(budgetBuilderAgent().build(prompt));
    await recordAiUsage(db, {
      userId,
      agent: AGENT,
      runId,
      message: "automatic budget",
      usage,
      inputSummary: { lines: refs.size, months: history.months },
      now,
    });
    const read = readBuilderText(text, refs, input, history.currency);
    if (!read.ok) {
      if (read.error !== "no items") return { ok: false, error: read.error };
      throw new Error("the draft had no usable items");
    }
    const saved = await createBudget(
      db,
      userId,
      { ...input, savingsTarget: read.draft.savingsTarget },
      read.draft.items,
      { summary: read.draft.summary, rationales: read.draft.rationales },
    );
    if (saved.kind !== "saved") throw new Error(`draft not saved: ${saved.kind}`);
    captureServerEvent(userId, "agent_run", { agent: AGENT, trigger: "on_demand" });
    return { ok: true, id: saved.id };
  } catch (error) {
    await recordAiFailure(db, { userId, agent: AGENT, runId, message: "automatic budget failed", error });
    return { ok: false, error: AUTOMATIC_FAILED_MESSAGE };
  }
}
