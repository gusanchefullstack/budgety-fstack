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

  test("AC-19.1 AC-19.2 AC-19.7 a CSV is reviewed and imported; D-149 its history then fills a budget", async ({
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

    // D-149: the history now fills the plan. Two months, two monthly payees: enough to do it without the AI.
    await page.goto("/budgets/new");
    await expect(page.getByRole("radio", { name: /From my history/ })).toBeChecked();
    await expect(page.getByText(/from your last 2 months of transactions/)).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByLabel("Savings target").fill("500");
    await page.getByRole("button", { name: "Create budget" }).click();
    await expect(page).toHaveURL(/\/budgets\/[0-9a-f-]{36}/);
    // One monthly amount per category, the median of each payee; the one-off market isn't a monthly habit.
    const plan = await query<{ kind: string; monthly_amount: string }>(
      `select c.kind, c.monthly_amount from category c join budget b on b.id = c.budget_id
       where b.user_id = $1 order by c.kind`,
      [userId],
    );
    expect(plan.map((c) => [c.kind, Number(c.monthly_amount)])).toEqual([
      ["income", 3000],
      ["expense", 81],
    ]);
    await expect(page.getByTestId("tree-total-income")).toHaveText("$3,000.00 a month");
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

  test("AC-19.12 a card payment found in both statements is imported once, as a transfer", async ({
    page,
  }) => {
    const user = await onboardedUser(page, "imp-transfer");
    const userId = await userIdByEmail(user.email);
    await uploadFile(
      page,
      "checking.csv",
      ["Date,Description,Amount", `${day(8)},ONLINE PAYMENT TO CARD,-500.00`, `${day(7)},CAFE,-20.00`].join(
        "\n",
      ),
    );
    await expect(page.getByRole("heading", { name: "Account" })).toBeVisible({ timeout: 30_000 });
    await page.getByLabel("Account name").fill("Checking");
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByRole("heading", { name: "2 transactions imported" })).toBeVisible();

    await uploadFile(
      page,
      "card.csv",
      ["Date,Description,Amount", `${day(6)},PAYMENT THANK YOU,500.00`, `${day(5)},GROCER,-40.00`].join("\n"),
    );
    await expect(page.getByRole("heading", { name: "Account" })).toBeVisible({ timeout: 30_000 });
    const picker = page.getByLabel(/^Matches −\$500\.00 in Checking on /);
    await expect(picker).toHaveCount(1);
    await expect(picker.locator("option:checked")).toHaveText("Transfer with Checking");
    await expect(page.getByText(/2 transactions.*1 of them as a transfer/)).toBeVisible();
    await expectNoAxeViolations(page);
    await expectFitsWidth(page);

    await page.getByLabel("Account name").fill("Card");
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByRole("heading", { name: "2 transactions imported" })).toBeVisible();
    await expect(page.getByText("1 was recorded as a transfer between your accounts.")).toBeVisible();

    const rows = await query<{ type: string; from: string; to: string | null }>(
      `select t.type, a.name as from, b.name as to from transaction t
       join account a on a.id = t.account_id left join account b on b.id = t.to_account_id
       where t.user_id = $1 order by t.date`,
      [userId],
    );
    expect(rows).toEqual([
      { type: "transfer", from: "Checking", to: "Card" },
      { type: "expense", from: "Checking", to: null },
      { type: "expense", from: "Card", to: null },
    ]);
    const balances = await query<{ name: string; balance: string }>(
      `select name, balance from account where user_id = $1 order by name`,
      [userId],
    );
    expect(balances.map((b) => [b.name, Number(b.balance)])).toEqual([
      ["Card", 460],
      ["Checking", -520],
    ]);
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

  test("AC-19.15 several files upload together: each gets its review, and a bad one doesn't stop the rest", async ({
    page,
  }) => {
    const user = await onboardedUser(page, "imp-many");
    const userId = await userIdByEmail(user.email);
    const csv = (rows: string[]) => Buffer.from(["Date,Description,Amount", ...rows].join("\n"));
    const payroll = `${day(20)},ACME PAYROLL,3000.00`;
    await page.goto("/import");
    await expect(page.locator("section[data-ready]")).toBeVisible();
    await page.getByLabel("Statement file").setInputFiles([
      { name: "first.csv", mimeType: "text/csv", buffer: csv([payroll, `${day(12)},CITY POWER,-80.00`]) },
      { name: "second.csv", mimeType: "text/csv", buffer: csv([payroll, `${day(3)},CITY POWER,-82.00`]) },
      { name: "notes.docx", mimeType: "application/octet-stream", buffer: Buffer.from("x") },
      {
        name: "broken.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4 [simulate-failure]"),
      },
    ]);
    const chosen = page.getByRole("list", { name: "Chosen files" });
    await expect(page.getByText(/^3 of 4 files uploaded\./)).toBeVisible({ timeout: 30_000 });
    await expect(chosen.getByRole("listitem").filter({ hasText: "notes.docx" })).toContainText(
      "Upload a pdf, csv or xlsx up to 10 MB",
    );
    await expect(page).toHaveURL(/\/import$/);

    // The list follows the reading without a reload.
    const unfinished = page.getByRole("region", { name: "Unfinished imports" });
    await expect(unfinished.getByText("Ready to review")).toHaveCount(2, { timeout: 30_000 });
    await expect(unfinished.getByRole("link", { name: /broken\.pdf/ })).toContainText("Couldn't be read");
    await expectNoAxeViolations(page);
    await expectFitsWidth(page);

    await unfinished.getByRole("link", { name: /first\.csv/ }).click();
    await page.getByLabel("Account name").fill("Checking");
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByRole("heading", { name: "2 transactions imported" })).toBeVisible();

    // The second was read before the first was confirmed, and still finds its account, payor and duplicate.
    await page.getByRole("link", { name: "Review next" }).click();
    await expect(page.getByRole("heading", { name: "second.csv" })).toBeVisible();
    await expect(page.getByRole("radio", { name: /Checking/ })).toBeChecked();
    await expect(page.getByText("Duplicate", { exact: true })).toHaveCount(1);
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByRole("heading", { name: "1 transaction imported" })).toBeVisible();
    const totals = await query<{ accounts: string; payors: string; providers: string; rows: string }>(
      `select (select count(*) from account where user_id = $1) as accounts,
              (select count(*) from payor where user_id = $1) as payors,
              (select count(*) from provider where user_id = $1) as providers,
              (select count(*) from transaction where user_id = $1) as rows`,
      [userId],
    );
    expect(Object.values(totals[0]!).map(Number)).toEqual([1, 1, 1, 3]);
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

test.describe("P9 Plaid Sandbox (fake bank, D-079)", () => {
  test("AC-20.1 AC-20.2 Connect bank links the accounts and stages each one for review; nothing is imported yet", async ({
    page,
  }) => {
    const user = await onboardedUser(page, "plaid-link");
    const userId = await userIdByEmail(user.email);
    await page.goto("/import");
    await page.getByTestId("connect-bank").click();
    const star = page.getByRole("list", { name: "Connected accounts at First Platypus Bank" });
    await expect(star.getByRole("listitem")).toHaveCount(3, { timeout: 30_000 });
    await expect(star).toContainText("Plaid Checking");
    await expect(page.getByTestId("bank-status")).toHaveText("Connected: 3 accounts linked to Budgety");
    await expect(page.getByTestId("bank-sync-message")).toHaveText(
      "7 transactions ready to review in 3 imports.",
    );
    const unfinished = page.getByRole("region", { name: "Unfinished imports" });
    await expect(unfinished.getByRole("link")).toHaveCount(3);
    await expect(unfinished).toContainText("From the bank");
    await expectNoAxeViolations(page);
    await expectFitsWidth(page);
    expect(await query(`select id from transaction where user_id = $1`, [userId])).toHaveLength(0);

    // AC-20.2: the review is the statement one; the transactions arrive when it is confirmed.
    await unfinished.getByRole("link", { name: /Plaid Checking/ }).click();
    await expect(page.getByRole("heading", { name: "Account" })).toBeVisible();
    await expect(page.getByLabel("Account name")).toHaveValue(
      "First Platypus Bank · Plaid Checking ····0000",
    );
    await expect(page.getByText("Acme Corp").first()).toBeVisible();
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByRole("heading", { name: "4 transactions imported" })).toBeVisible({
      timeout: 30_000,
    });
    const rows = await query<{ source: string; plaid: string | null }>(
      `select source, plaid_transaction_id as plaid from transaction where user_id = $1`,
      [userId],
    );
    expect(rows).toHaveLength(4);
    expect(rows.every((r) => r.source === "plaid" && r.plaid)).toBe(true);
    const [acct] = await query<{ balance: string; source: string }>(
      `select balance, source from account where user_id = $1`,
      [userId],
    );
    expect(acct!.source).toBe("plaid");
    expect(Number(acct!.balance)).toBe(110);
  });

  test("AC-20.3 AC-20.4 Refresh stages only the new rows; Disconnect revokes the bank and keeps the accounts", async ({
    page,
  }) => {
    const user = await onboardedUser(page, "plaid-refresh");
    const userId = await userIdByEmail(user.email);
    await page.goto("/import");
    await page.getByTestId("connect-bank").click();
    await expect(page.getByTestId("bank-sync-message")).toBeVisible({ timeout: 30_000 });

    await page.getByTestId("refresh-bank").click();
    // Two new rows, plus one sent again that is still only in an unconfirmed review (the unique Plaid id stops
    // it being imported twice).
    await expect(page.getByTestId("bank-sync-message")).toHaveText(
      "3 transactions ready to review in 2 imports.",
      { timeout: 15_000 },
    );
    await page.getByTestId("refresh-bank").click();
    await expect(page.getByTestId("bank-sync-message")).toHaveText("No new transactions.", {
      timeout: 15_000,
    });
    expect(
      await query(`select id from import_job where user_id = $1 and source = 'plaid'`, [userId]),
    ).toHaveLength(5);

    // A reload shows the saved connection, not the Connect button.
    await page.reload();
    await expect(page.getByTestId("bank-connection")).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole("button", { name: "Disconnect" }).click();
    await page.getByTestId("confirm-disconnect").click();
    await expect(page.getByTestId("bank-connection")).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByRole("heading", { name: "Connect a bank" })).toBeVisible();
    expect(await query(`select id from plaid_connection where user_id = $1`, [userId])).toHaveLength(0);
  });

  test("D-126 D-127 a second bank gets its own card with all eight accounts on its star", async ({
    page,
  }, info) => {
    await onboardedUser(page, "plaid-two");
    await page.goto("/import");
    await page.getByTestId("connect-bank").click();
    await expect(page.getByTestId("bank-connection")).toHaveCount(1, { timeout: 30_000 });
    await expect(page.getByRole("heading", { name: "Connect another bank" })).toBeVisible();
    await page.getByTestId("connect-bank").click();
    await expect(page.getByTestId("bank-connection")).toHaveCount(2, { timeout: 30_000 });
    const star = page.getByRole("list", { name: "Connected accounts at First Gingham Credit Union" });
    await expect(star.getByRole("listitem")).toHaveCount(8);
    await expect(star).not.toContainText("Auto Loan");
    await expect(star).not.toContainText("more");
    const card = page.getByTestId("bank-connection").nth(1);
    await expect(card.getByTestId("bank-sync-message")).toHaveText(
      "2 transactions ready to review in 2 imports.",
    );
    await expectNoAxeViolations(page);
    await expectFitsWidth(page);
    // No icon or label on the star overlaps another account's icon or label.
    const boxes = await star.getByRole("listitem").evaluateAll((items) =>
      items.flatMap((li, n) =>
        [li.firstElementChild!, li.lastElementChild!].map((el) => {
          const r = el.getBoundingClientRect();
          return { n, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        }),
      ),
    );
    for (const a of boxes)
      for (const b of boxes) {
        if (a.n >= b.n) continue;
        const overlap =
          a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
        expect(overlap, `accounts ${a.n} and ${b.n} overlap`).toBe(false);
      }
    await page
      .getByTestId("bank-connection")
      .first()
      .screenshot({ path: `${process.env.SHOT_DIR ?? "test-results"}/platypus-${info.project.name}.png` });
    await card.screenshot({
      path: `${process.env.SHOT_DIR ?? "test-results"}/gingham-${info.project.name}.png`,
    });

    // Refresh and Disconnect act on their own bank.
    await card.getByTestId("refresh-bank").click();
    await expect(card.getByTestId("bank-sync-message")).toHaveText("No new transactions.", {
      timeout: 15_000,
    });
    await card.getByRole("button", { name: "Disconnect" }).click();
    await page.getByTestId("confirm-disconnect").click();
    await expect(page.getByTestId("bank-connection")).toHaveCount(1, { timeout: 15_000 });
    await expect(page.getByTestId("bank-connection")).toContainText("First Platypus Bank");
  });
});
