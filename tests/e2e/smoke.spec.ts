import { expect, test } from "@playwright/test";
import { signUpViaApi } from "./support/users";

// Post-deploy smoke test (architecture § 8.2): UI only, so it runs against preview and production alike
// (PLAYWRIGHT_BASE_URL); the account it creates is deleted at the end through the app itself.
test.describe("Smoke", () => {
  test("a new user signs up, onboards, reaches the dashboard and deletes the account", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    const health = await page.request.get("/");
    expect(health.status()).toBe(200);

    await signUpViaApi(page, "smoke");
    await page.goto("/onboarding/contact");
    await page.getByLabel("First name *").fill("Smoke");
    await page.getByLabel("Last name *").fill("Test");
    await page.getByLabel("Timezone *").selectOption("America/New_York");
    await page.getByRole("button", { name: "Save and continue" }).click();
    // D-147: the setup steps after Contact info, each passed without adding anything.
    await expect(page).toHaveURL(/\/onboarding\/import$/);
    await page.getByRole("button", { name: "Skip, I'll add them by hand" }).click();
    for (const step of ["accounts", "payors", "providers"]) {
      await expect(page).toHaveURL(new RegExp(`/onboarding/${step}$`));
      await page.getByRole("button", { name: "Continue" }).click();
    }
    await expect(page).toHaveURL(/\/onboarding\/budget$/);
    await page.getByRole("button", { name: "Finish without a budget" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    for (const path of ["/budgets", "/transactions", "/import", "/reports"]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
    }

    await page.goto("/settings");
    await page.getByRole("button", { name: "Delete account" }).click();
    const dialog = page.getByRole("dialog", { name: "Delete your account?" });
    await dialog.getByLabel("Type DELETE to confirm").fill("DELETE");
    await dialog.getByRole("button", { name: "Delete my account" }).click();
    await expect(page).toHaveURL(/\/\?deleted=1$/, { timeout: 30_000 });
    expect(consoleErrors).toEqual([]);
  });
});
