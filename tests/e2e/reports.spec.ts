import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { query, seedBudget, userIdByEmail } from "./support/db";
import { onboardedUser } from "./support/users";

// Next year's budget, so the reports never depend on today's date: before a budget starts, the reports
// cover its whole period.
const year = new Date().getUTCFullYear() + 1;

async function expectNoAxeViolations(page: Page): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

async function expectFitsWidth(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

// Rent (1000 on the 1st, every month): February paid 1100 on the 5th, March paid 1000 on the 1st.
async function setup(page: Page, label: string) {
  const user = await onboardedUser(page, label);
  const userId = await userIdByEmail(user.email);
  const [account] = await query<{ id: string }>(
    `insert into account (user_id, name, institution, type, currency, balance) values ($1, 'Checking', 'Chase', 'checking', 'USD', 5000) returning id`,
    [userId],
  );
  const [landlord] = await query<{ id: string }>(
    `insert into provider (user_id, name, category, currency) values ($1, 'Landlord', 'housing', 'USD') returning id`,
    [userId],
  );
  const { budgetId, itemId } = await seedBudget(userId, landlord!.id, year);
  for (const [month, date, amount] of [
    [2, `${year}-02-05`, "1100"],
    [3, `${year}-03-01`, "1000"],
  ] as const) {
    const [bucket] = await query<{ id: string }>(
      `select id from bucket where item_id = $1 and extract(month from period_start) = $2`,
      [itemId, month],
    );
    await query(
      `insert into transaction (user_id, type, date, amount, currency, account_id, provider_id, status, bucket_id, fx_rate, base_amount, account_amount)
       values ($1, 'expense', $2, $3, 'USD', $4, $5, 'allocated', $6, 1, $3, $3)`,
      [userId, date, amount, account!.id, landlord!.id, bucket!.id],
    );
    await query(`update bucket set real_amount = $2, real_date = $3 where id = $1`, [
      bucket!.id,
      amount,
      date,
    ]);
  }
  return { user, budgetId };
}

test.describe("Reports (F-22, AC-21.4)", () => {
  test("AC-22.1 AC-22.3 reports read the budget, and the date filters change the URL and the figures", async ({
    page,
  }) => {
    await setup(page, "reports-filter");
    await page.goto("/reports?report=r3");
    await expect(page.getByRole("heading", { level: 2, name: /R3 · Monthly trend/ })).toBeVisible();
    await expect(page.getByText(`Household · Jan 1, ${year} – Dec 31, ${year} · USD`)).toBeVisible();
    await expect(page.getByRole("cell", { name: "$2,100.00" }).first()).toBeVisible();

    await page.getByLabel("From").fill(`${year}-03-01`);
    await expect(page).toHaveURL(new RegExp(`from=${year}-03-01`));
    await expect(page.getByText(`Household · Mar 1, ${year} – Dec 31, ${year} · USD`)).toBeVisible();
    await expect(page.getByRole("cell", { name: "$2,100.00" })).toHaveCount(0);
    await expect(page.getByRole("cell", { name: "$1,000.00" }).first()).toBeVisible();

    // AC-22.3: a range with no transactions says so.
    await page.goto(`/reports?report=r3&from=${year}-06-01&to=${year}-06-30`);
    await expect(page.getByText("No data for this period")).toBeVisible();
    await expectFitsWidth(page);
  });

  test("AC-22.4 R2 shows amount accuracy and timing for each bucket", async ({ page }) => {
    await setup(page, "reports-r2");
    await page.goto("/reports?report=r2");
    await expect(page.getByRole("heading", { level: 2, name: /R2 · Bucket execution/ })).toBeVisible();
    await page.getByText("Show buckets").first().click();
    const feb = page.getByRole("row", { name: new RegExp(`February ${year}`) });
    await expect(feb).toContainText("+10%");
    await expect(feb).toContainText("4 days late");
    await expect(page.getByRole("row", { name: new RegExp(`March ${year}`) })).toContainText("On time");
    await expectFitsWidth(page);
  });

  test("AC-22.2 Export PDF downloads the report on screen as a PDF", async ({ page }) => {
    await setup(page, "reports-pdf");
    await page.goto(`/reports?report=r1&to=${year}-03-31`);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("link", { name: "Export PDF" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(
      `budgety-r1-budget-vs-actual-${year}-01-01-to-${year}-03-31.pdf`,
    );
    const pdf = readFileSync(await download.path());
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(2000);
  });

  test("AC-22.1 another user's budget is not found, on the page and as a PDF", async ({ page, browser }) => {
    const { budgetId } = await setup(page, "reports-owner");
    const other = await browser.newPage();
    await onboardedUser(other, "reports-other");
    const pageResponse = await other.goto(`/reports?budget=${budgetId}`);
    expect(pageResponse?.status()).toBe(404);
    const pdf = await other.request.get(`/api/reports/r1/pdf?budget=${budgetId}`);
    expect(pdf.status()).toBe(404);
    await other.close();
  });

  test("D-111 R7 shows where the money went", async ({ page }) => {
    await setup(page, "reports-r7");
    await page.goto("/reports?report=r7");
    await expect(page.getByRole("heading", { level: 2, name: /R7 · Money flow/ })).toBeVisible();
    await expect(page.getByRole("row", { name: /Budget → Home/ })).toBeVisible();
    await expectFitsWidth(page);
  });

  test("AC-21.4 the dashboard shows the income and expenses chart and expected vs real by category", async ({
    page,
  }) => {
    await setup(page, "reports-dashboard");
    await page.goto("/dashboard");
    await expect(page.getByText("Income and expenses")).toBeVisible();
    await expect(page.getByText("Expenses by category")).toBeVisible();
    await expect(page.getByText("No activity yet.")).toHaveCount(0);
    await expectFitsWidth(page);
  });

  test("reports and dashboard charts pass axe in light and dark", async ({ page }) => {
    await setup(page, "reports-axe");
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const url of ["/dashboard", "/reports?report=r1", "/reports?report=r2", "/reports?report=r7"]) {
        await page.goto(url);
        await expect(page.locator("main")).toBeVisible();
        await expectNoAxeViolations(page);
      }
    }
  });
});
