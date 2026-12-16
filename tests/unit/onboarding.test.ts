import { describe, expect, it } from "vitest";
import { landingPath } from "@/lib/domain/onboarding";

describe("AC-04.1 / AC-04.4 / AC-04.5 landing after sign-in", () => {
  it("sends a new user to the first onboarding step", () => {
    expect(landingPath("contact", null)).toBe("/onboarding/contact");
  });

  it("sends a user to their first unfinished onboarding step, ignoring returnTo", () => {
    expect(landingPath("providers", "/budgets")).toBe("/onboarding/providers");
  });

  it("sends an onboarded user to the dashboard, or back to returnTo", () => {
    expect(landingPath("done", null)).toBe("/dashboard");
    expect(landingPath("done", "/budgets")).toBe("/budgets");
  });
});
