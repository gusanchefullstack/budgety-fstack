import "server-only";
import { z } from "zod";
import { isFakeMode } from "@/lib/integrations/mode";
import { assertUnderTokenTier } from "@/lib/domain/aiBudget";
import { NO_CANDIDATE, type SuggestText, type suggestPromptRow } from "@/lib/domain/suggestions";
import { askAgent, type AgentUsage } from "./eveAsk";

export const ALLOCATOR_AGENT = "transaction-allocator";

export const suggestTextSchema = z.object({
  suggestions: z
    .array(
      z.object({
        transaction: z.string().max(20),
        candidate: z.string().max(20),
        reason: z.string().max(400),
      }),
    )
    .max(40),
});

type PromptRow = ReturnType<typeof suggestPromptRow>;

export function allocatorPrompt(rows: PromptRow[]): string {
  const prompt = JSON.stringify({ transactions: rows });
  assertUnderTokenTier(prompt);
  return prompt;
}

export interface AllocatorPort {
  suggest(rows: PromptRow[]): Promise<{ text: SuggestText; usage: AgentUsage }>;
}

const eveAllocator: AllocatorPort = {
  async suggest(rows) {
    const { data, usage } = await askAgent(ALLOCATOR_AGENT, allocatorPrompt(rows), suggestTextSchema);
    return { text: data, usage };
  },
};

// Fake (INTEGRATIONS_MODE=fake): the top-ranked candidate, or none. FAKE_ALLOCATOR_FAIL makes it throw.
const fakeAllocator: AllocatorPort = {
  async suggest(rows) {
    if (process.env.FAKE_ALLOCATOR_FAIL === "1")
      throw new Error("[agents/transaction-allocator] fake failure");
    return {
      text: {
        suggestions: rows.map((r) => ({
          transaction: r.id,
          candidate: r.candidates[0]?.id ?? NO_CANDIDATE,
          reason: r.candidates[0] ? `Test: usually goes to ${r.candidates[0].item}.` : "",
        })),
      },
      usage: { tokensIn: 900, tokensOut: 120 },
    };
  },
};

export function allocatorAgent(): AllocatorPort {
  return isFakeMode() ? fakeAllocator : eveAllocator;
}
