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
