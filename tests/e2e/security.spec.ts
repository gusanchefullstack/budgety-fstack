import { expect, test, type Page } from "@playwright/test";
import { usesTestDatabase } from "./support/env";
import { onboardedUser } from "./support/users";

// Architecture § 6 / D-129: every page is served with the CSP, and the app's own screens trip none of it.
function watchCsp(page: Page): string[] {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy|Content-Security-Policy/i.test(message.text()))
      violations.push(message.text());
  });
  return violations;
}

test.describe("Security headers", () => {
  test("D-129 public pages carry the CSP and trip none of it", async ({ page }) => {
    const violations = watchCsp(page);
    const response = await page.goto("/");
    const csp = response?.headers()["content-security-policy"] ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    // Statements and receipts upload from the browser straight to Vercel Blob; blocking it hangs the upload.
    expect(csp).toContain("https://vercel.com/api/blob/");
    expect(response?.headers()["x-content-type-options"]).toBe("nosniff");
    await page.goto("/login");
    await expect(page.getByRole("button", { name: /Google/ })).toBeVisible();
    expect(violations).toEqual([]);
  });

  test("D-129 the signed-in screens trip none of the CSP", async ({ page }) => {
    // Seven screens plus sign-up; a deployed preview is slower than a local server.
    test.skip(
      !usesTestDatabase,
      "seeds through the test database; the smoke test covers production's screens",
    );
    test.setTimeout(120_000);
    const violations = watchCsp(page);
    await onboardedUser(page, "csp");
    for (const path of [
      "/dashboard",
      "/budgets",
      "/transactions",
      "/import",
      "/reports",
      "/profile",
      "/profile/assistant",
    ]) {
      // Not "networkidle": the Vercel toolbar on previews keeps a connection open.
      await page.goto(path);
      await expect(page.locator("main").first()).toBeVisible();
    }
    expect(violations).toEqual([]);
  });
});
