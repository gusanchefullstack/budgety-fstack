import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("P0 e2e smoke: home renders without accessibility violations", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Budgety" })).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
