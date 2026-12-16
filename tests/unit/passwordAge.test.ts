import { describe, expect, it } from "vitest";
import { isPasswordExpired } from "@/lib/domain/passwordAge";

const now = new Date("2027-06-30T12:00:00Z");
const daysAgo = (days: number): Date => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

describe("AC-04.7 password age", () => {
  it("is not expired at 179 days", () => {
    expect(isPasswordExpired(daysAgo(179), now)).toBe(false);
  });

  it("is expired at exactly 180 days and beyond", () => {
    expect(isPasswordExpired(daysAgo(180), now)).toBe(true);
    expect(isPasswordExpired(daysAgo(400), now)).toBe(true);
  });

  it("never expires for Google-only users (no password)", () => {
    expect(isPasswordExpired(null, now)).toBe(false);
  });
});
