import { describe, expect, it, vi } from "vitest";
import { eventSchemas, validateEventProperties } from "@/lib/analytics/events";
import { REPORTS } from "@/lib/domain/reports";

describe("AC-27.1 key events are defined", () => {
  it("has a schema for every key event", () => {
    expect(Object.keys(eventSchemas).sort()).toEqual(
      [
        "account_deleted",
        "agent_run",
        "budget_created",
        "entity_created",
        "import_completed",
        "logged_in",
        "onboarding_step_completed",
        "report_exported",
        "signed_up",
        "transaction_created",
        // P9 (build-log task 8)
        "offers_found",
        "digest_sent",
        "bank_connected",
        "voice_used",
      ].sort(),
    );
  });
});

describe("AC-27.2 no amounts, account numbers, names or free text in event properties", () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);

  it("accepts every report the app can export", () => {
    for (const { code } of Object.values(REPORTS))
      expect(validateEventProperties("report_exported", { report: code })).toEqual({ report: code });
  });

  it("accepts whitelisted properties", () => {
    expect(validateEventProperties("budget_created", { mode: "manual" })).toEqual({ mode: "manual" });
  });

  it.each([
    ["amount", { source: "manual", amount: 120.5 }],
    ["account number", { source: "manual", accountNumber: "1234" }],
    ["provider name", { source: "manual", provider: "Acme Power" }],
    ["free text", { source: "manual", note: "rent for june" }],
  ])("drops an event that carries %s", (_label, properties) => {
    // @ts-expect-error -- deliberately passing properties outside the whitelist
    expect(validateEventProperties("transaction_created", properties)).toBeNull();
  });

  it("rejects free-form values in enum properties", () => {
    // @ts-expect-error -- deliberately passing a value outside the enum
    expect(validateEventProperties("entity_created", { type: "Acme Power" })).toBeNull();
  });
});
