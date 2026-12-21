import { describe, expect, it } from "vitest";
import { AI_LOG_DAYS, retentionCutoffs } from "@/lib/domain/retention";

describe("D-146 retention cut-offs", () => {
  it("logs 90 days back, results 12 calendar months back", () => {
    const now = new Date("2027-03-20T09:00:00Z");
    const cut = retentionCutoffs(now);
    expect(AI_LOG_DAYS).toBe(90);
    expect(cut.logs.toISOString()).toBe("2026-12-20T09:00:00.000Z");
    expect(cut.results.toISOString()).toBe("2026-03-20T09:00:00.000Z");
  });
});
