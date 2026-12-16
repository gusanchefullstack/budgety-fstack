import { describe, expect, it } from "vitest";
import { safeReturnTo } from "@/lib/domain/returnTo";

describe("AC-03.5 returnTo is a safe same-origin path", () => {
  it("keeps app paths with query strings", () => {
    expect(safeReturnTo("/budgets?page=2")).toBe("/budgets?page=2");
  });

  it.each([
    null,
    undefined,
    "",
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/api/auth/x",
    "/login",
  ])("rejects %s", (value) => {
    expect(safeReturnTo(value)).toBeNull();
  });
});
