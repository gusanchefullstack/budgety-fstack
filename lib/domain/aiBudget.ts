// Claude Haiku 5.5 list prices (architecture § 7.1, platform.claude.com pricing 2026-12-16).
export const HAIKU_INPUT_USD_PER_MTOK = 0.1;
export const HAIKU_OUTPUT_USD_PER_MTOK = 0.5;

export const AI_PAUSED_MESSAGE = "AI features paused until next month";

export function costUsd(tokensIn: number, tokensOut: number): number {
  return (tokensIn * HAIKU_INPUT_USD_PER_MTOK + tokensOut * HAIKU_OUTPUT_USD_PER_MTOK) / 1_000_000;
}

export function aiSpendKey(now: Date): string {
  return `ai_spend:${now.toISOString().slice(0, 7)}`;
}

// D-069: at or above the monthly cap, on-demand AI stops (non-essential AI pauses earlier, at 80%, in P8).
export function isOverCap(spentUsd: number, capUsd: number): boolean {
  return spentUsd >= capUsd;
}

export function monthlyCapUsd(raw: string | undefined): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 10;
}

// Message Batches are billed at half the list price (architecture § 5.3, D-058).
export const BATCH_DISCOUNT = 0.5;

export function batchCostUsd(tokensIn: number, tokensOut: number): number {
  return costUsd(tokensIn, tokensOut) * BATCH_DISCOUNT;
}

// D-069 / AC-28.3: below 80% of the cap everything runs; from 80% the weekly runs (and the P9 Offer Scout)
// pause; at the cap on-demand AI stops too.
export const PAUSE_SHARE = 0.8;
export type AiState = "ok" | "paused" | "stopped";

export function aiState(spentUsd: number, capUsd: number): AiState {
  if (spentUsd >= capUsd) return "stopped";
  if (spentUsd >= capUsd * PAUSE_SHARE) return "paused";
  return "ok";
}

// The owner is emailed once per month at each of these shares of the cap (architecture § 5.3).
export const OWNER_ALERT_SHARES = [0.5, 0.8] as const;

export function ownerAlertsDue(spentUsd: number, capUsd: number, alreadySent: number[]): number[] {
  return OWNER_ALERT_SHARES.filter((share) => spentUsd >= capUsd * share && !alreadySent.includes(share));
}

// R-12 token-tier guardrail: Haiku 5.5 bills prompts over 100k input tokens at 5×. Requests are built from
// code summaries (a few thousand tokens); this conservative estimate (≈ 1 token per 3 characters, an
// overestimate for English and JSON) refuses anything that could cross the tier before it is sent.
export const MAX_INPUT_TOKENS = 100_000;

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3);
}

export function assertUnderTokenTier(text: string): void {
  const estimate = estimateTokens(text);
  if (estimate > MAX_INPUT_TOKENS * 0.9) {
    throw new Error(`[ai] request too large: ~${estimate} tokens (limit ${MAX_INPUT_TOKENS})`);
  }
}
