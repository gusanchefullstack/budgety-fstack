import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("captureServerEvent", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("never fails the caller's work outside a request (a paid agent run stays a success)", async () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test");
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_HOST", "https://us.i.posthog.com");
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const { captureServerEvent } = await import("@/lib/analytics/server");
    expect(() =>
      captureServerEvent("user-1", "agent_run", { agent: "AG-03", trigger: "on_demand" }),
    ).not.toThrow();
    expect(errors).toHaveBeenCalledWith(expect.stringContaining("skipped"), expect.any(String));
    errors.mockRestore();
  });
});
