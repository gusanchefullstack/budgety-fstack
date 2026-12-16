import { describe, expect, it } from "vitest";
import { passwordRuleFailures, passwordSchema } from "@/lib/domain/password";

describe("AC-04.2 password policy", () => {
  it("accepts a password that meets every rule", () => {
    expect(passwordRuleFailures("Budgety#2027ok")).toEqual([]);
    expect(passwordSchema.safeParse("Budgety#2027ok").success).toBe(true);
  });

  it.each([
    ["Short#1a", "Password must be at least 12 characters"],
    ["budgety#2027ok", "Password must include an uppercase letter"],
    ["BUDGETY#2027OK", "Password must include a lowercase letter"],
    ["Budgety#Plenty", "Password must include a digit"],
    ["Budgety2027okk", "Password must include a symbol"],
  ])("rejects %s and names the missing rule", (password, message) => {
    expect(passwordRuleFailures(password)).toEqual([message]);
    const result = passwordSchema.safeParse(password);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([message]);
  });

  it("lists every missing rule at once", () => {
    expect(passwordRuleFailures("abc")).toHaveLength(4);
  });
});
