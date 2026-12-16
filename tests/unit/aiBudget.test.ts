import { describe, expect, it } from "vitest";
import { aiSpendKey, costUsd, isOverCap, monthlyCapUsd } from "@/lib/domain/aiBudget";

describe("AI spend meter (D-069)", () => {
  it("prices Haiku 5.5 tokens at $0.10 in / $0.50 out per million", () => {
    expect(costUsd(1_000_000, 0)).toBeCloseTo(0.1);
    expect(costUsd(0, 1_000_000)).toBeCloseTo(0.5);
    expect(costUsd(1310, 132)).toBeCloseTo(0.000197, 6);
  });

  it("keys spend by calendar month in UTC", () => {
    expect(aiSpendKey(new Date("2027-01-31T23:59:00Z"))).toBe("ai_spend:2027-01");
  });

  it("stops on-demand AI at the cap, default $10", () => {
    expect(monthlyCapUsd(undefined)).toBe(10);
    expect(monthlyCapUsd("abc")).toBe(10);
    expect(monthlyCapUsd("5")).toBe(5);
    expect(isOverCap(9.99, 10)).toBe(false);
    expect(isOverCap(10, 10)).toBe(true);
  });
});
