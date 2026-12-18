import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { query, userIdByEmail } from "./support/db";
import { onboardedUser } from "./support/users";

// Dates relative to the day the suite runs, so the flows never start in the past.
const nextYear = new Date().getUTCFullYear() + 1;
const START = `${nextYear}-01-01`;
const END = `${nextYear}-12-31`;
// A save rebuilds buckets in a few database round trips.
const SAVE = 20_000;

async function expectNoAxeViolations(page: Page): Promise<void> {
  // A save button fades back in after a save; measure contrast once transitions have finished.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

async function fillBudget(
  page: Page,
  name: string,
  start: string,
  end: string,
  savings = "5000",
): Promise<void> {
  await page.getByLabel("Budget name *").fill(name);
  await page.getByLabel("Start date *").fill(start);
  await page.getByLabel("End date *").fill(end);
  await page.getByLabel("Savings target *").fill(savings);
}

async function createBudget(page: Page, name: string): Promise<string> {
  await page.goto("/budgets/new");
  await fillBudget(page, name, START, END);
  await page.getByRole("button", { name: "Create budget" }).click();
  await expect(page).toHaveURL(/\/budgets\/[0-9a-f-]{36}$/, { timeout: SAVE });
  return page.url().split("/").pop()!;
}

test.describe("F-13 Budgets", () => {
  test("AC-13.1 – AC-13.8 create a manual budget, add a category and a monthly item, and see its 12 buckets", async ({
    page,
  }) => {
    test.slow(); // several saves in a row, each a few database round trips
    await onboardedUser(page, "budget-create");
    await page.goto("/budgets");
    await expect(page.getByRole("heading", { name: "No budgets yet" })).toBeVisible();
    await page
      .getByRole("link", { name: /New budget/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/budgets\/new$/);

    // AC-13.1: Manual is chosen; AC-14.3: Assisted needs history; Automatic waits for its phase.
    await expect(page.getByRole("radio", { name: /Manual/ })).toBeChecked();
    await expect(page.getByRole("radio", { name: /Assisted/ })).toBeDisabled();
    await expect(page.getByText("Import or record transactions first")).toBeVisible();
    await expect(page.getByRole("radio", { name: /Automatic/ })).toBeDisabled();
    await expectNoAxeViolations(page);

    // AC-13.3, AC-13.4, AC-13.6
    await fillBudget(page, "Household", "2020-01-01", END, "");
    await page.getByRole("button", { name: "Create budget" }).click();
    await expect(page.locator("#startDate-errors")).toHaveText("Start date can't be in the past");
    await expect(page.locator("#savingsTarget-errors")).toHaveText("Savings target is required");
    await page.getByLabel("Start date *").fill(START);
    await page.getByLabel("End date *").fill(`${nextYear + 1}-01-01`);
    await page.getByLabel("Savings target *").fill("5000");
    await page.getByRole("button", { name: "Create budget" }).click();
    // The first reply already had this error (2020 → next year is too long too): wait for the second reply,
    // which no longer has the start-date error, before typing again.
    await expect(page.locator("#startDate-errors")).toHaveCount(0);
    await expect(page.locator("#endDate-errors")).toHaveText("A budget can't be longer than one year");
    await expectNoAxeViolations(page);

    await page.getByLabel("End date *").fill(END);
    await expect(page.getByLabel("End date *")).toHaveValue(END);
    await page.getByRole("button", { name: "Create budget" }).click();
    await expect(page).toHaveURL(/\/budgets\/[0-9a-f-]{36}$/, { timeout: SAVE });
    await expect(page.getByRole("heading", { name: "Household" })).toBeVisible();

    await page.getByLabel("New expense category").fill("Housing");
    await page.getByRole("button", { name: "Add category" }).last().click();
    await expect(page.getByTestId("budget-category").filter({ hasText: "Housing" })).toBeVisible({
      timeout: SAVE,
    });

    // AC-13.7: an item needs a category.
    await page.getByRole("link", { name: "Add item" }).first().click();
    await page.getByLabel("Item name *").fill("Rent");
    await page.getByLabel(/Expected amount/).fill("2000");
    await page.getByRole("button", { name: "Add item" }).click();
    await expect(page.locator("#categoryId-errors")).toHaveText("Choose a category");

    // AC-13.16
    const frequencies = page.getByLabel(/How often/).locator("option");
    await expect(frequencies).toContainText([
      "One-time",
      "Weekly",
      "Biweekly",
      "Monthly",
      "Yearly",
      "Custom",
    ]);

    await page.getByLabel("Category *").selectOption({ label: "Housing" });
    await page.getByLabel(/How often/).selectOption("monthly");
    await page.getByLabel(/Day of the month/).fill("1");
    await page.getByRole("button", { name: "Add item" }).click();
    await expect(page).toHaveURL(/\/budgets\/[0-9a-f-]{36}$/, { timeout: SAVE });

    // AC-13.8: one column per month, each expecting the full amount on the 1st.
    const timeline = page.getByTestId("bucket-timeline");
    await expect(timeline.getByTestId("bucket-column")).toHaveCount(12);
    await timeline.getByTestId("bucket-column").nth(2).click();
    await expect(page.getByTestId("bucket-readout")).toContainText(`Mar 1 – Mar 31, ${nextYear}`);
    await expect(page.getByTestId("bucket-readout")).toContainText("$2,000.00");
    await page.getByRole("button", { name: "Show table" }).click();
    await expect(page.getByRole("table").getByRole("row")).toHaveCount(13);
    await expectNoAxeViolations(page);

    // The plan survives a reload: it came from the database.
    await page.reload();
    await expect(page.getByText("$24,000.00").first()).toBeVisible();
  });

  test("AC-13.5 a budget that overlaps another is refused with that budget's name", async ({ page }) => {
    await onboardedUser(page, "budget-overlap");
    await createBudget(page, `Plan ${nextYear}`);
    await page.goto("/budgets/new");
    await fillBudget(page, "Second plan", `${nextYear}-06-01`, `${nextYear + 1}-05-31`);
    await page.getByRole("button", { name: "Create budget" }).click();
    await expect(page.locator("#startDate-errors")).toHaveText(
      `This period overlaps budget Plan ${nextYear}`,
    );
    // The very next day is fine.
    await page.getByLabel("Start date *").fill(`${nextYear + 1}-01-01`);
    await page.getByLabel("End date *").fill(`${nextYear + 1}-12-31`);
    await page.getByRole("button", { name: "Create budget" }).click();
    await expect(page).toHaveURL(/\/budgets\/[0-9a-f-]{36}$/, { timeout: SAVE });
  });

  test("AC-13.15 deleting a budget asks first; its transactions stay, unallocated", async ({ page }) => {
    test.slow(); // several saves in a row, each a few database round trips
    const user = await onboardedUser(page, "budget-delete");
    const userId = await userIdByEmail(user.email);
    const id = await createBudget(page, "Short-lived");
    await page.getByLabel("New expense category").fill("Housing");
    await page.getByRole("button", { name: "Add category" }).last().click();
    await expect(page.getByTestId("budget-category").filter({ hasText: "Housing" })).toBeVisible({
      timeout: SAVE,
    });
    await page.getByRole("link", { name: "Add item" }).first().click();
    await page.getByLabel("Item name *").fill("Rent");
    await page.getByLabel("Category *").selectOption({ label: "Housing" });
    await page.getByLabel(/Expected amount/).fill("1500");
    await page.getByLabel(/How often/).selectOption("monthly");
    await page.getByLabel(/Day of the month/).fill("1");
    await page.getByRole("button", { name: "Add item" }).click();
    await expect(page.getByTestId("bucket-timeline")).toBeVisible({ timeout: SAVE });

    // Allocate a transaction to January's bucket (P5 does this through the allocation rule).
    const [bucket] = await query<{ id: string }>(
      `select b.id from bucket b join budget_item i on i.id = b.item_id join category c on c.id = i.category_id
       where c.budget_id = $1 order by b.period_start limit 1`,
      [id],
    );
    const [account] = await query<{ id: string }>(
      `insert into account (user_id, name, institution, type, currency, balance) values ($1, 'Checking', 'Chase', 'checking', 'USD', 0) returning id`,
      [userId],
    );
    const [provider] = await query<{ id: string }>(
      `insert into provider (user_id, name, category, currency) values ($1, 'Landlord', 'housing', 'USD') returning id`,
      [userId],
    );
    await query(
      `insert into "transaction" (user_id, type, date, amount, account_amount, currency, account_id, provider_id, status, bucket_id)
       values ($1, 'expense', $2, 1500, 1500, 'USD', $3, $4, 'allocated', $5)`,
      [userId, START, account!.id, provider!.id, bucket!.id],
    );

    await page.getByRole("button", { name: "Delete budget" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Your transactions stay");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("heading", { name: "Short-lived", level: 1 })).toBeVisible();

    await page.getByRole("button", { name: "Delete budget" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete budget" }).click();
    await expect(page).toHaveURL(/\/budgets(\?.*)?$/);
    await expect(page.getByText("1 transaction is no longer allocated")).toBeVisible();
    const rows = await query<{ status: string; bucket_id: string | null }>(
      `select status, bucket_id from "transaction" where user_id = $1`,
      [userId],
    );
    expect(rows).toEqual([{ status: "confirmed", bucket_id: null }]);
  });

  test("another user's budget shows Not found", async ({ page, browser }) => {
    await onboardedUser(page, "budget-owner");
    const id = await createBudget(page, "Private plan");
    const other = await browser.newPage();
    await onboardedUser(other, "budget-intruder");
    // The page streams behind loading.tsx, so the status is already sent; the not-found screen replaces it.
    await other.goto(`/budgets/${id}`);
    await expect(other.getByText(/could not be found/i)).toBeVisible();
    await expect(other.getByText("Private plan")).toHaveCount(0);
    await other.close();
  });
});
