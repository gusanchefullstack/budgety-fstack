import { expect, test, type Page } from "@playwright/test";
import { query, seedBudget, userIdByEmail } from "./support/db";
import { onboardedUser } from "./support/users";

// Two expenses, one in February and one in March.
async function setup(page: Page, label: string): Promise<string> {
  const userId = await userIdByEmail((await onboardedUser(page, label)).email);
  const [account] = await query<{ id: string }>(
    `insert into account (user_id, name, institution, type, currency, balance) values ($1, 'Checking', 'Chase', 'checking', 'USD', 5000) returning id`,
    [userId],
  );
  for (const [date, description] of [
    ["2026-02-01", "February rent"],
    ["2026-03-01", "March rent"],
  ]) {
    await query(
      `insert into transaction (user_id, type, date, amount, currency, account_id, status, account_amount, description)
       values ($1, 'expense', $2, 10, 'USD', $3, 'confirmed', 10, $4)`,
      [userId, date, account!.id, description],
    );
  }
  return userId;
}

// Opens the page with its JavaScript held back, as on a slow connection, until the returned call.
async function openWithoutScripts(page: Page, url: string): Promise<() => void> {
  let release = (): void => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto(url, { waitUntil: "commit" });
  return release;
}

test.describe("F-12 list filters", () => {
  test("AC-12.1 AC-12.2 filters set before the page finishes loading are applied", async ({ page }) => {
    await setup(page, "filters-early");
    const release = await openWithoutScripts(page, "/transactions");
    await page.getByLabel("From date").fill("2026-02-15");
    await page.getByLabel("Search transactions").fill("rent");
    await page.getByLabel("Type", { exact: true }).selectOption("expense");
    release();

    await expect(page).toHaveURL(/[?&]from=2026-02-15/);
    await expect(page).toHaveURL(/[?&]q=rent/);
    await expect(page).toHaveURL(/[?&]type=expense/);
    await expect(page.getByRole("list", { name: "Transactions" }).getByRole("listitem")).toHaveCount(1);
    await expect(page.getByLabel("From date")).toHaveValue("2026-02-15");
    await expect(page.getByLabel("Search transactions")).toHaveValue("rent");
  });

  test("AC-12.2 AC-12.5 a second filter set right after the first keeps both, and Clear filters clears them", async ({
    page,
  }) => {
    await setup(page, "filters-quick");
    await page.goto("/transactions");
    await page.getByLabel("From date").fill("2026-04-01");
    await page.getByLabel("To date").fill("2026-04-30");
    await expect(page).toHaveURL(/[?&]from=2026-04-01/);
    await expect(page).toHaveURL(/[?&]to=2026-04-30/);
    await expect(page.getByText("No matches")).toBeVisible();

    // A filter set after clearing starts again from nothing.
    await page.getByRole("link", { name: "Clear filters" }).click();
    await expect(page).toHaveURL(/\/transactions$/);
    await expect(page.getByLabel("From date")).toHaveValue("");
    await page.getByLabel("To date").fill("2026-02-15");
    await expect(page).toHaveURL(/\/transactions\?to=2026-02-15$/);
    await expect(page.getByRole("list", { name: "Transactions" }).getByRole("listitem")).toHaveCount(1);
  });

  test("the Budgets list shows each budget's name at every width", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "sets its own widths");
    const userId = await setup(page, "budget-widths");
    const [provider] = await query<{ id: string }>(
      `insert into provider (user_id, name, category, currency) values ($1, 'Landlord', 'housing', 'USD') returning id`,
      [userId],
    );
    await seedBudget(userId, provider!.id, new Date().getUTCFullYear() + 1, "Household budget");
    await page.goto("/budgets");
    for (const width of [360, 640, 768, 1024, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const name = page.getByText("Household budget", { exact: true });
      await expect(name).toBeVisible();
      expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth), `cut off at ${width}px`).toBe(
        true,
      );
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
  });
});
