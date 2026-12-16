import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { onboardedUser } from "./support/users";

const isDark = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.documentElement.classList.contains("dark"));

test.describe("F-02 Theming", () => {
  for (const scheme of ["dark", "light"] as const) {
    test(`AC-02.1 a first visit follows the OS preference (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/");
      expect(await isDark(page)).toBe(scheme === "dark");
    });
  }

  test("AC-02.2 the toggle switches the theme without a reload and persists after a reload", async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    await page.evaluate(() => {
      (window as unknown as { __noReload: boolean }).__noReload = true;
    });
    await page.getByTestId("theme-toggle").click();
    expect(await isDark(page)).toBe(true);
    expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
    await page.reload();
    expect(await isDark(page)).toBe(true);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });

  test("AC-02.2 the chosen theme applies on every app screen", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await onboardedUser(page, "theme");
    await page.getByTestId("theme-toggle").click();
    for (const path of ["/dashboard", "/budgets", "/transactions", "/reports", "/settings", "/login"]) {
      await page.goto(path);
      expect(await isDark(page), path).toBe(true);
    }
  });
});
