import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { query, seedBudget, userIdByEmail } from "./support/db";
import { onboardedUser } from "./support/users";

// The budget is next year, so the flows never depend on today's date; reversals (dated today) fall
// outside it, as they often do in real use.
const year = new Date().getUTCFullYear() + 1;
const DATE = `${year}-03-05`;
const SAVE = 20_000;

async function expectNoAxeViolations(page: Page): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

// No sideways scrolling (matters on the mobile project).
async function expectFitsWidth(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

async function setup(page: Page, label: string) {
  const user = await onboardedUser(page, label);
  const userId = await userIdByEmail(user.email);
  const [account] = await query<{ id: string }>(
    `insert into account (user_id, name, institution, type, currency, balance) values ($1, 'Checking', 'Chase', 'checking', 'USD', 1000) returning id`,
    [userId],
  );
  const [savings] = await query<{ id: string }>(
    `insert into account (user_id, name, institution, type, currency, balance) values ($1, 'Savings', 'Chase', 'savings', 'USD', 0) returning id`,
    [userId],
  );
  const [landlord] = await query<{ id: string }>(
    `insert into provider (user_id, name, category, currency) values ($1, 'Landlord', 'housing', 'USD') returning id`,
    [userId],
  );
  const [grocer] = await query<{ id: string }>(
    `insert into provider (user_id, name, category, currency) values ($1, 'Grocer', 'groceries', 'USD') returning id`,
    [userId],
  );
  return {
    user,
    userId,
    accountId: account!.id,
    savingsId: savings!.id,
    landlordId: landlord!.id,
    grocerId: grocer!.id,
  };
}

async function balance(accountId: string): Promise<number> {
  const [row] = await query<{ balance: string }>(`select balance from account where id = $1`, [accountId]);
  return Number(row!.balance);
}

async function bucketReal(itemId: string, month: number): Promise<number> {
  const [row] = await query<{ real_amount: string }>(
    `select real_amount from bucket where item_id = $1 and extract(month from period_start) = $2`,
    [itemId, month],
  );
  return Number(row!.real_amount);
}

async function fillExpense(page: Page, amount: string, provider: string, description = ""): Promise<void> {
  await page.locator("#date").fill(DATE);
  await page.locator("#amount").fill(amount);
  await page.locator("#providerId").selectOption({ label: provider });
  if (description) await page.locator("#description").fill(description);
}

const message = (page: Page) => page.getByTestId("form-message").first();

test.describe("F-16 / F-18 / F-21 transactions", () => {
  test("AC-16.1 AC-18.1 AC-16.4 AC-21.1 AC-21.2 a manual expense allocates, shows on the dashboard, and a reversal nets it to 0", async ({
    page,
  }) => {
    test.slow();
    const { userId, accountId, landlordId } = await setup(page, "tx-allocate");
    const { budgetId, itemId } = await seedBudget(userId, landlordId, year);

    await page.goto("/transactions");
    await expect(page.getByRole("heading", { name: "No transactions yet" })).toBeVisible();
    await page.goto("/transactions/new");
    await expect(page.getByRole("radio", { name: "Expense" })).toBeChecked();
    await expectNoAxeViolations(page);
    await expectFitsWidth(page);
    await fillExpense(page, "1000", "Landlord", "March rent");
    await page.getByRole("button", { name: "Save transaction" }).click();
    await expect(message(page)).toHaveText("Saved and allocated to Rent.", { timeout: SAVE });
    await expect(page.getByTestId("transaction-status")).toHaveText("Allocated");
    await expect(page.getByRole("button", { name: "Save changes" })).toHaveCount(0);
    expect(await balance(accountId)).toBe(0);
    expect(await bucketReal(itemId, 3)).toBe(1000);
    await expectNoAxeViolations(page);
    await expectFitsWidth(page);

    // AC-21.1 / AC-21.2: the dashboard shows the upcoming budget, its actuals and the new transaction.
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await expect(page.getByText("Household")).toBeVisible();
    await expect(page.getByRole("list", { name: "Recent activity" })).toContainText("March rent");
    await expect(page.getByTestId("alert-needs_review")).toHaveCount(0);
    await expectNoAxeViolations(page);
    await expectFitsWidth(page);

    // D-092: clicking March's bucket shows what was paid, and opens its transactions.
    await page.goto(`/budgets/${budgetId}`);
    await page.getByTestId("bucket-timeline").getByTestId("bucket-column").nth(2).click();
    await expect(page.getByTestId("bucket-readout")).toContainText("Real $1,000.00");
    await page.getByTestId("bucket-readout").getByTestId("bucket-transactions").click();
    await expect(page).toHaveURL(/\/transactions\?bucket=/);
    await expect(page.getByTestId("bucket-filter")).toContainText("Rent");
    const inBucket = page.getByRole("list", { name: "Transactions" }).getByRole("listitem");
    await expect(inBucket).toHaveCount(1);
    await expect(inBucket).toContainText("March rent");
    await expectFitsWidth(page);

    // AC-12.2 / AC-12.5: the date range filters the list and stays in the URL.
    await page.goto("/transactions");
    await page.getByLabel("From date").fill(`${year}-03-06`);
    await expect(page.getByText("No matches")).toBeVisible();
    await page.getByLabel("From date").fill(DATE);
    await expect(page).toHaveURL(new RegExp(`from=${DATE}`));
    await page.getByLabel("To date").fill(DATE);
    await expect(page).toHaveURL(new RegExp(`to=${DATE}`));
    await expect(page.getByRole("link", { name: /March rent/ })).toBeVisible();

    // AC-16.4: Reverse, dated today, lands in the same bucket.
    await page.goto("/transactions");
    await page.getByRole("link", { name: /March rent/ }).click();
    await page.getByRole("button", { name: "Reverse" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Reverse" }).click();
    await expect(message(page)).toHaveText("Reversal created. The pair nets to 0 in its bucket.", {
      timeout: SAVE,
    });
    expect(await bucketReal(itemId, 3)).toBe(0);
    expect(await balance(accountId)).toBe(1000);
    await page.goto("/transactions?allocation=unallocated");
    await expect(page.getByText("No matches")).toBeVisible();
  });

  test("AC-18.3 AC-18.4 a suggestion allocates only on Approve; Skip keeps the row in review", async ({
    page,
  }) => {
    const { userId, landlordId } = await setup(page, "tx-suggest");
    const { itemId } = await seedBudget(userId, landlordId, year);
    for (const amount of ["980", "45.20"]) {
      await page.goto("/transactions/new");
      await fillExpense(page, amount, "Grocer", `Shop ${amount}`);
      await page.getByRole("button", { name: "Save transaction" }).click();
      await expect(page.getByTestId("transaction-status")).toHaveText("Needs review", { timeout: SAVE });
    }

    await page.goto("/transactions?tab=review");
    const row = (name: string) =>
      page.getByRole("list", { name: "Transactions" }).getByRole("listitem").filter({ hasText: name });
    const first = row("Shop 980").getByTestId("allocation-suggestion");
    await expect(first).toContainText("Home · Rent", { timeout: SAVE });
    await expect(first).toContainText("Test: usually goes to Rent.");
    // AC-18.4: nothing is allocated before Approve.
    expect(await bucketReal(itemId, 3)).toBe(0);
    await expectNoAxeViolations(page);
    await expectFitsWidth(page);

    await row("Shop 45.20").getByRole("button", { name: "Skip" }).click();
    await expect(row("Shop 45.20")).toContainText("Suggestion skipped.");

    await first.getByRole("button", { name: "Approve" }).click();
    // Once allocated it leaves Needs review.
    await expect(row("Shop 980")).toHaveCount(0, { timeout: SAVE });
    expect(await bucketReal(itemId, 3)).toBe(980);

    await page.reload();
    await expect(page.getByRole("list", { name: "Transactions" }).getByRole("listitem")).toHaveCount(1);
    await expect(row("Shop 45.20")).toContainText("Suggestion skipped.");
  });

  test("AC-18.2 D-095 an expense no item matches goes to Needs review and is allocated by hand", async ({
    page,
  }) => {
    const { userId, landlordId } = await setup(page, "tx-review");
    const { itemId } = await seedBudget(userId, landlordId, year);
    await page.goto("/transactions/new");
    await fillExpense(page, "45.20", "Grocer");
    await page.getByRole("button", { name: "Save transaction" }).click();
    await expect(message(page)).toHaveText("Saved. It needs review: no single budget item matches it.", {
      timeout: SAVE,
    });
    await expect(page.getByTestId("transaction-status")).toHaveText("Needs review");

    // AC-28.1: the dashboard's Needs-review alert leads to the tab.
    await page.goto("/dashboard");
    await page.getByTestId("alert-needs_review").getByRole("link").click();
    await expect(page).toHaveURL(/tab=review/);
    const rows = page.getByRole("list", { name: "Transactions" }).getByRole("listitem");
    await expect(rows).toHaveCount(1);
    await expect(rows.first().getByTestId("allocation-suggestion")).toBeVisible({ timeout: SAVE });
    await expectNoAxeViolations(page);
    await rows.first().getByRole("link").first().click();

    await page.getByLabel(/Item in Household/).selectOption({ label: "Rent" });
    await page.getByRole("button", { name: "Allocate" }).click();
    await expect(message(page)).toHaveText("Allocated to Rent.", { timeout: SAVE });
    await expect(page.getByTestId("transaction-status")).toHaveText("Allocated");
    expect(await bucketReal(itemId, 3)).toBe(45.2);
  });

  test("AC-16.2 AC-16.6 AC-16.7 AC-16.3 validation, a transfer, and an unallocated expense that can be edited and deleted", async ({
    page,
  }) => {
    const { accountId, savingsId } = await setup(page, "tx-transfer");
    await page.goto("/transactions/new");

    // AC-16.2
    await page.locator("#amount").fill("0");
    await page.getByRole("button", { name: "Save transaction" }).click();
    await expect(page.locator("#amount-errors")).toHaveText("Enter an amount greater than 0");
    await expect(page.locator("#providerId-errors")).toHaveText("Choose a provider");
    await expectNoAxeViolations(page);

    // AC-16.6
    await page.getByText("Transfer", { exact: true }).click();
    await expect(page.getByRole("radio", { name: "Transfer" })).toBeChecked();
    await page.locator("#amount").fill("250");
    await page.locator("#toAccountId").selectOption({ label: "Savings (USD)" });
    await page.getByRole("button", { name: "Save transaction" }).click();
    await expect(message(page)).toHaveText("Transaction saved.", { timeout: SAVE });
    expect([await balance(accountId), await balance(savingsId)]).toEqual([750, 250]);

    // AC-16.7: no budget covers the date → Unallocated; AC-16.3: it can still be edited and deleted.
    await page.goto("/transactions/new");
    await fillExpense(page, "30", "Grocer", "Snacks");
    await page.getByRole("button", { name: "Save transaction" }).click();
    await expect(message(page)).toHaveText(
      "Saved. Its date is outside every budget, so it stays unallocated.",
      {
        timeout: SAVE,
      },
    );
    await expect(page.getByTestId("transaction-status")).toHaveText("Unallocated");
    await page.locator("#amount").fill("35");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page).toHaveURL(/message=/, { timeout: SAVE });
    await expect(page.locator("#amount")).toHaveValue("35");
    // The details show the new amount once the save has finished and the page has refreshed.
    await expect(page.locator("dl")).toContainText("$35.00", { timeout: SAVE });
    await expect.poll(() => balance(accountId), { timeout: SAVE }).toBe(715);
    await page.getByRole("button", { name: "Delete transaction" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete transaction" }).click();
    await expect(message(page)).toHaveText("Transaction deleted.", { timeout: SAVE });
    await expect.poll(() => balance(accountId), { timeout: SAVE }).toBe(750);
  });

  test("AC-17.1 AC-17.2 AC-17.3 a receipt pre-fills the form; nothing is saved until Save", async ({
    page,
  }) => {
    const { userId, landlordId } = await setup(page, "tx-receipt");
    await seedBudget(userId, landlordId, year);
    const count = async () =>
      Number(
        (await query<{ n: string }>(`select count(*) n from "transaction" where user_id = $1`, [userId]))[0]!
          .n,
      );
    await page.goto("/transactions/new");
    // The file input reacts only once the page is interactive.
    await expect(page.locator("section[data-ready]")).toHaveCount(1);

    // A known merchant is matched to its provider (the fake reader returns the fields after the marker).
    const known = `RECEIPT:${JSON.stringify({ merchant: "LANDLORD INC", date: DATE, total: "980.00", currency: "USD" })}\n`;
    await page
      .getByLabel("Receipt photo")
      .setInputFiles({ name: "r1.png", mimeType: "image/png", buffer: Buffer.from(known) });
    await expect(page.getByText(/Filled in from the receipt/)).toBeVisible({ timeout: SAVE });
    await expect(page.locator("#amount")).toHaveValue("980.00");
    await expect(page.locator("#date")).toHaveValue(DATE);
    await expect(page.locator("#providerId")).toHaveValue(landlordId);
    expect(await count()).toBe(0);
    await expectNoAxeViolations(page);

    // An unknown merchant offers "Create provider".
    const unknown = `RECEIPT:${JSON.stringify({ merchant: "Corner Bakery", date: DATE, total: "23.75", currency: "USD" })}\n`;
    await page
      .getByLabel("Receipt photo")
      .setInputFiles({ name: "r2.png", mimeType: "image/png", buffer: Buffer.from(unknown) });
    await expect(page.locator("#amount")).toHaveValue("23.75", { timeout: SAVE });
    const offer = page.getByTestId("create-provider-offer");
    await expect(offer).toContainText("Corner Bakery");
    await offer.getByRole("button", { name: /Create provider/ }).click();
    await expect(offer).toHaveCount(0);
    await expect(page.locator("#providerId").locator("option:checked")).toHaveText("Corner Bakery");
    expect(await count()).toBe(0);

    // AC-17.3: unreadable → manual entry message, nothing pre-filled or saved.
    await page
      .getByLabel("Receipt photo")
      .setInputFiles({ name: "r3.png", mimeType: "image/png", buffer: Buffer.from("[unreadable]") });
    await expect(page.getByText("We couldn't read this receipt. Enter it manually")).toBeVisible({
      timeout: SAVE,
    });

    await page.getByRole("button", { name: "Save transaction" }).click();
    await expect(message(page)).toHaveText("Saved. It needs review: no single budget item matches it.", {
      timeout: SAVE,
    });
    const [saved] = await query<{ source: string; amount: string }>(
      `select source, amount from "transaction" where user_id = $1`,
      [userId],
    );
    expect(saved).toEqual({ source: "receipt", amount: "23.7500" });
    // D-096: receipts are deleted after reading.
    const logs = await query<{ message: string }>(
      `select message from agent_logs where user_id = $1 and agent = 'document-extractor'`,
      [userId],
    );
    expect(logs.length).toBeGreaterThanOrEqual(3);
  });

  test("AC-17.1 D-096 an iPhone HEIC photo is converted to JPEG before it's read", async ({ page }) => {
    const { userId } = await setup(page, "tx-heic");
    await page.goto("/transactions/new");
    await expect(page.locator("section[data-ready]")).toHaveCount(1);
    await page.getByLabel("Receipt photo").setInputFiles({
      name: "IMG_0001.HEIC",
      // Browsers often leave HEIC files untyped.
      mimeType: "",
      buffer: readFileSync(join(process.cwd(), "tests/e2e/fixtures/receipt.heic")),
    });
    await expect(page.getByText(/Filled in from the receipt/)).toBeVisible({ timeout: SAVE });
    await expect(page.locator("#amount")).toHaveValue("23.75");
    const [log] = await query<{ type: string }>(
      `select input_summary->>'mediaType' as type from agent_logs where user_id = $1 and agent = 'document-extractor'`,
      [userId],
    );
    expect(log?.type).toBe("image/jpeg");
  });

  test("AC-18.5 pending transactions count only once confirmed", async ({ page }) => {
    const { userId, accountId, landlordId } = await setup(page, "tx-pending");
    const { itemId } = await seedBudget(userId, landlordId, year);
    const [tx] = await query<{ id: string }>(
      `insert into "transaction" (user_id, type, date, amount, account_amount, currency, account_id, provider_id, source, status)
       values ($1, 'expense', $2, 300, 300, 'USD', $3, $4, 'statement', 'pending') returning id`,
      [userId, DATE, accountId, landlordId],
    );
    // D-140: there is no Pending tab; a pending row shows in All with its status, and is confirmed on its page.
    await page.goto("/transactions?tab=pending");
    const views = page.getByRole("navigation", { name: "Transaction views" }).getByRole("link");
    await expect(views).toHaveText([/^All/, /^Needs review/]);
    const rows = page.getByRole("list", { name: "Transactions" }).getByRole("listitem");
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("Pending");
    expect(await balance(accountId)).toBe(1000);
    await page.goto(`/transactions/${tx!.id}`);
    await page.getByRole("button", { name: "Confirm transaction" }).click();
    await expect(message(page)).toHaveText("1 transaction confirmed.", { timeout: SAVE });
    expect(await balance(accountId)).toBe(700);
    expect(await bucketReal(itemId, 3)).toBe(300);
  });

  test("AC-21.3 a user without a budget sees the welcome state; another user's transaction is not found", async ({
    page,
    browser,
  }) => {
    const { userId, accountId, landlordId } = await setup(page, "tx-owner");
    const [tx] = await query<{ id: string }>(
      `insert into "transaction" (user_id, type, date, amount, account_amount, currency, account_id, provider_id)
       values ($1, 'expense', $2, 5, 5, 'USD', $3, $4) returning id`,
      [userId, DATE, accountId, landlordId],
    );
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Welcome to Budgety" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Create your first budget" })).toBeVisible();
    // Outside every budget nothing needs review, and with no alerts the card stays away (D-138).
    await expect(page.getByText("Alerts", { exact: true })).toHaveCount(0);

    const context = await browser.newContext();
    const other = await context.newPage();
    await onboardedUser(other, "tx-stranger");
    await other.goto(`/transactions/${tx!.id}`);
    await expect(other.getByText(/could not be found/i)).toBeVisible();
    await context.close();
  });
});
