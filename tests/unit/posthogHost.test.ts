import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { posthogApiHost } = await import("@/lib/analytics/deletePerson");

describe("AC-08.4 PostHog person deletion", () => {
  it("calls the app host, not the ingestion host", () => {
    expect(posthogApiHost("https://us.i.posthog.com")).toBe("https://us.posthog.com");
    expect(posthogApiHost("https://eu.i.posthog.com/")).toBe("https://eu.posthog.com");
  });
});
