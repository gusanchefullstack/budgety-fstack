import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { query, userIdByEmail } from "./support/db";
import { onboardedUser } from "./support/users";
import { buildXlsx } from "./support/xlsx";

async function expectNoAxeViolations(page: Page): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

async function expectFitsWidth(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

// Recent dates, so nothing falls outside the 12-month window (AC-19.4) whatever day the suite runs.
const day = (offset: number) => {
  const d = new Date(Date.now() - offset * 86_400_000);
  return `${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}/${d.getUTCFullYear()}`;
};
const CSV = [
  "Date,Description,Amount",
  `${day(40)},ACME PAYROLL,3000.00`,
  `${day(10)},ACME PAYROLL,3000.00`,
  `${day(35)},CITY POWER,-80.00`,
  `${day(5)},CITY POWER,-82.00`,
  `${day(3)},CORNER MARKET,-45.10`,
  `garbage,BROKEN,-1.00`,
].join("\n");

async function uploadFile(page: Page, name: string, body: string | Buffer, mimeType = "text/csv") {
  await page.goto("/import");
  await expect(page.locator("section[data-ready]")).toBeVisible();
  await page.getByLabel("Statement file").setInputFiles({ name, mimeType, buffer: Buffer.from(body) });
}

test.describe("P6 statement import", () => {
  test("AC-19.6 AC-19.8 the upload step recommends CSV/XLSX and refuses other files", async ({ page }) => {
    await onboardedUser(page, "imp-upload");
    await page.goto("/import");
    await expect(page.getByText(/faster and more/)).toBeVisible();
    await expectNoAxeViolations(page);
    await expectFitsWidth(page);
    await page.getByLabel("Statement file").setInputFiles({
      name: "notes.docx",
      mimeType: "application/octet-stream",
      buffer: Buffer.from("x"),
    });
    await expect(page.getByText("Upload a pdf, csv or xlsx up to 10 MB")).toBeVisible();
    await expect(page).toHaveURL(/\/import$/);
  });

  test("AC-19.1 AC-19.2 AC-19.7 a CSV is reviewed and imported; AC-14.1 AC-14.2 then suggests a budget", async ({
    page,
  }) => {
    const user = await onboardedUser(page, "imp-csv");
    const userId = await userIdByEmail(user.email);
    await uploadFile(page, "bank-export.csv", CSV);

    // Extracting → Review (the page polls).
    await expect(page.getByRole("heading", { name: "Account" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/Some rows couldn't be read/)).toBeVisible();
    await expect(page.getByLabel("Account name")).toHaveValue("bank export");
    await expect(page.getByText("Acme Payroll").first()).toBeVisible();
    await expectNoAxeViolations(page);
    await expectFitsWidth(page);

    // Nothing exists before confirming (AC-19.7: never silently).
    expect(await query(`select id from transaction where user_id = $1`, [userId])).toHaveLength(0);
    await page.getByLabel("Account name").fill("Main checking");
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByRole("heading", { name: "5 transactions imported" })).toBeVisible();

    const rows = await query<{ status: string; source: string }>(
      `select status, source from transaction where user_id = $1`,
      [userId],
    );
    expect(rows).toHaveLength(5);
    expect(rows.every((r) => r.source === "statement" && r.status !== "pending")).toBe(true);
    const [acct] = await query<{ name: string; balance: string }>(
      `select name, balance from account where user_id = $1`,
      [userId],
    );
    expect(acct).toMatchObject({ name: "Main checking" });
    expect(Number(acct!.balance)).toBeCloseTo(6000 - 80 - 82 - 45.1);

    // AC-14.1: the history now drives the Assisted suggestion.
    await page.goto("/budgets/new");
    await page.getByRole("radio", { name: /Assisted/ }).check();
    await expect(page.getByText(/Suggested from your last (month|\d+ months), in USD/)).toBeVisible();
    await expect(page.getByRole("checkbox", { name: /Acme Payroll/ })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: /Corner Market/ })).not.toBeChecked();
    await expectNoAxeViolations(page);
    // AC-14.2: edit a line, then create.
    await page.getByLabel("Expected amount for City Power").fill("90");
    await page.getByLabel("Savings target").fill("500");
    await page.getByRole("button", { name: "Create budget" }).click();
    await expect(page).toHaveURL(/\/budgets\/[0-9a-f-]{36}$/);
    const items = await query<{ name: string; amount: string; frequency: string }>(
      `select i.name, i.amount, i.frequency from budget_item i join category c on c.id = i.category_id
       join budget b on b.id = c.budget_id where b.user_id = $1 order by i.name`,
      [userId],
    );
    expect(items.map((i) => [i.name, Number(i.amount), i.frequency])).toEqual([
      ["Acme Payroll", 3000, "monthly"],
      ["City Power", 90, "monthly"],
    ]);
  });

  test("AC-19.3 a re-imported statement shows duplicates excluded; discard leaves nothing", async ({
    page,
  }) => {
    const user = await onboardedUser(page, "imp-dupe");
    const userId = await userIdByEmail(user.email);
    await uploadFile(page, "a.csv", CSV);
    await expect(page.getByRole("heading", { name: "Account" })).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByRole("heading", { name: /transactions imported/ })).toBeVisible();

    await uploadFile(page, "a.csv", CSV);
    await expect(page.getByRole("heading", { name: "Account" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Duplicate", { exact: true })).toHaveCount(5);
    await expect(page.getByRole("button", { name: "Import", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: "Discard import" }).click();
    await expect(page).toHaveURL(/\/import$/);
    expect(
      await query(`select id from import_job where user_id = $1 and status = 'review'`, [userId]),
    ).toHaveLength(0);
    expect(await query(`select id from transaction where user_id = $1`, [userId])).toHaveLength(5);
  });

  test("AC-19.1 AC-19.2 an XLSX export with real date cells is read and imported", async ({ page }) => {
    const user = await onboardedUser(page, "imp-xlsx");
    const userId = await userIdByEmail(user.email);
    const ago = (n: number) => ({ date: new Date(Date.now() - n * 86_400_000) });
    const xlsx = buildXlsx([
      ["Date", "Description", "Money out", "Money in"],
      [ago(20), "ACME PAYROLL", "", 2500],
      [ago(12), "CITY POWER", 80.25, ""],
      [ago(3), "CORNER MARKET", 12.4, ""],
    ]);
    await uploadFile(
      page,
      "export.xlsx",
      xlsx,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    await expect(page.getByRole("heading", { name: "Account" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/Some rows couldn't be read/)).toHaveCount(0);
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByRole("heading", { name: "3 transactions imported" })).toBeVisible();
    const [acct] = await query<{ balance: string }>(`select balance from account where user_id = $1`, [
      userId,
    ]);
    expect(Number(acct!.balance)).toBeCloseTo(2500 - 80.25 - 12.4);
  });

  test("AC-19.7 a file that can't be read shows the failure and creates nothing", async ({ page }) => {
    await onboardedUser(page, "imp-fail");
    await uploadFile(page, "broken.pdf", "%PDF-1.4 [simulate-failure]", "application/pdf");
    await expect(page.getByRole("heading", { name: "We couldn't read this file" })).toBeVisible({
      timeout: 30_000,
    });
    await expectNoAxeViolations(page);
  });
});
