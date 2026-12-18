import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { query, userIdByEmail } from "./support/db";
import { onboardedUser } from "./support/users";

// A 1×1 PNG served in place of the Logo.dev CDN (the e2e build uses a dummy publishable token).
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

test.beforeEach(async ({ page }) => {
  await page.route("https://img.logo.dev/**", (route) =>
    route.fulfill({ status: 200, contentType: "image/png", body: PNG }),
  );
});

async function expectNoAxeViolations(page: Page): Promise<void> {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

async function save(page: Page, label: string): Promise<void> {
  await page.getByRole("button", { name: label }).click();
}

async function addTransaction(
  userId: string,
  accountId: string,
  link: { payorId?: string; providerId?: string },
): Promise<void> {
  await query(
    `insert into "transaction" (user_id, type, date, amount, account_amount, currency, account_id, payor_id, provider_id)
     values ($1, $2, current_date, 10, 10, 'USD', $3, $4, $5)`,
    [userId, link.payorId ? "income" : "expense", accountId, link.payorId ?? null, link.providerId ?? null],
  );
}

async function insertAccount(userId: string, name: string, archived = false): Promise<string> {
  const [row] = await query<{ id: string }>(
    `insert into account (user_id, name, institution, type, currency, balance, archived_at)
     values ($1, $2, 'Chase', 'checking', 'USD', 10, $3) returning id`,
    [userId, name, archived ? new Date() : null],
  );
  if (!row) throw new Error("insert failed");
  return row.id;
}

test.describe("F-09 Accounts", () => {
  test("AC-09.1 AC-09.2 AC-09.5 the empty list leads to the form; currency is required; the new account shows its icon and balance", async ({
    page,
  }) => {
    await onboardedUser(page, "accounts");
    await page.goto("/accounts");
    await expect(page.getByRole("heading", { name: "No accounts yet" })).toBeVisible();
    // P6: Import opens the statement import, coming back to this list.
    await expect(page.getByRole("link", { name: /Import/ }).first()).toHaveAttribute(
      "href",
      "/import?from=accounts",
    );
    await expectNoAxeViolations(page);

    await page.getByRole("link", { name: "Add manually" }).click();
    await expect(page).toHaveURL(/\/accounts\/new$/);
    await page.getByLabel("Account name *").fill("Everyday checking");
    await page.getByLabel("Financial institution *").fill("Chase");
    await page.getByLabel("Type *").selectOption("checking");
    await page.getByLabel("Current balance *").fill("1234.56");
    await page.getByLabel("Website").fill("https://www.chase.com");
    await save(page, "Save account");
    await expect(page.locator("#currency-errors")).toHaveText("Currency is required");
    // A rejected save keeps everything the user typed.
    await expect(page.getByLabel("Account name *")).toHaveValue("Everyday checking");
    await expectNoAxeViolations(page);

    // Any ISO 4217 code is offered, including less common ones.
    for (const code of ["CLP", "KWD", "XAU"]) {
      await expect(page.getByLabel("Currency *").locator(`option[value="${code}"]`)).toHaveCount(1);
    }
    await page.getByLabel("Currency *").selectOption("USD");
    await save(page, "Save account");
    await expect(page).toHaveURL(/\/accounts$/);

    const row = page.getByRole("list", { name: "Accounts" }).getByRole("listitem");
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Everyday checking");
    await expect(row.getByTestId("brand-logo")).toHaveAttribute(
      "src",
      /img\.logo\.dev\/chase\.com\?token=pk_e2e_fake/,
    );
    await expect(row.getByTestId("account-balance")).toHaveText("$1,234.56");
    await expectNoAxeViolations(page);
  });

  test("AC-09.3 AC-09.4 edit saves; a used account can't be deleted; archive hides it until the Archived filter", async ({
    page,
  }) => {
    const user = await onboardedUser(page, "accountedit");
    const userId = await userIdByEmail(user.email);
    const used = await insertAccount(userId, "Used account");
    const providerRows = await query<{ id: string }>(
      `insert into provider (user_id, name, category, currency) values ($1, 'Shop', 'groceries', 'USD') returning id`,
      [userId],
    );
    await addTransaction(userId, used, { providerId: providerRows[0]?.id });

    await page.goto(`/accounts/${used}`);
    await expect(page.getByRole("heading", { name: "Used account" })).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByLabel("Account name *").fill("Main account");
    await save(page, "Save changes");
    await expect(page.getByText("Account saved")).toBeVisible();
    const [saved] = await query<{ name: string }>(`select name from account where id = $1`, [used]);
    expect(saved?.name).toBe("Main account");

    await page.getByRole("button", { name: "Delete account" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "This account has transactions. Archive it instead" }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Archive account" }).click();
    await expect(page.getByRole("button", { name: "Restore account" })).toBeVisible();
    await page.goto("/accounts");
    await expect(page.getByText("No matches")).toBeVisible();
    await page.getByLabel("Status").selectOption("archived");
    await expect(page).toHaveURL(/status=archived/);
    await expect(page.getByRole("list", { name: "Accounts" })).toContainText("Main account");
    await expect(page.getByRole("list", { name: "Accounts" })).toContainText("Archived");

    // An account with no transactions can be deleted.
    const spare = await insertAccount(userId, "Spare");
    await page.goto(`/accounts/${spare}`);
    await page.getByRole("button", { name: "Delete account" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(page).toHaveURL(/\/accounts$/);
    expect(await query(`select id from account where id = $1`, [spare])).toHaveLength(0);
  });

  test.describe("in a German browser", () => {
    test.use({ locale: "de-DE" });
    test("AC-09.5 the balance uses the account's currency in the user's locale format", async ({ page }) => {
      const user = await onboardedUser(page, "accountlocale");
      const userId = await userIdByEmail(user.email);
      await query(
        `insert into account (user_id, name, institution, type, currency, balance) values ($1, 'Konto', 'BBVA', 'savings', 'EUR', 1234.56)`,
        [userId],
      );
      await page.goto("/accounts");
      await expect(page.getByTestId("account-balance")).toHaveText("1.234,56 €");
    });
  });
});

test.describe("F-10 Payors", () => {
  test("AC-10.1 AC-10.2 AC-10.3 AC-10.4 create with required currency and category, block a used delete, archive", async ({
    page,
  }) => {
    const user = await onboardedUser(page, "payors");
    const userId = await userIdByEmail(user.email);
    await page.goto("/payors/new");
    await page.getByLabel("Name *").fill("Acme Inc.");
    await save(page, "Save payor");
    await expect(page.locator("#category-errors")).toHaveText("Category is required");
    await expect(page.locator("#currency-errors")).toHaveText("Currency is required");
    await expectNoAxeViolations(page);
    await page.getByLabel("Category *").selectOption("employer");
    await page.getByLabel("Currency *").selectOption("EUR");
    await page.getByLabel("Website").fill("acme.com");
    await save(page, "Save payor");
    await expect(page).toHaveURL(/\/payors$/);
    const row = page.getByRole("list", { name: "Payors" }).getByRole("listitem");
    await expect(row).toContainText("Acme Inc.");
    await expect(row.getByTestId("brand-logo")).toHaveAttribute("src", /img\.logo\.dev\/acme\.com/);
    await expectNoAxeViolations(page);

    const [payor] = await query<{ id: string }>(`select id from payor where user_id = $1`, [userId]);
    const account = await insertAccount(userId, "Pay account");
    await addTransaction(userId, account, { payorId: payor?.id });
    await row.getByRole("link").click();
    await page.getByRole("button", { name: "Delete payor" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "This payor has transactions. Archive it instead" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Archive payor" }).click();
    await expect(page.getByRole("button", { name: "Restore payor" })).toBeVisible();
    await page.goto("/payors");
    await expect(page.getByText("No matches")).toBeVisible();
    await page.goto("/payors?status=archived");
    await expect(page.getByRole("list", { name: "Payors" })).toContainText("Acme Inc.");
  });
});

test.describe("F-11 Providers", () => {
  test("AC-11.1 AC-11.2 AC-11.3 AC-11.4 AC-11.5 create, star, favorites filter, blocked delete and archive", async ({
    page,
  }) => {
    const user = await onboardedUser(page, "providers");
    const userId = await userIdByEmail(user.email);
    await page.goto("/providers/new");
    await page.getByLabel("Name *").fill("Verizon");
    await save(page, "Save provider");
    await expect(page.locator("#category-errors")).toHaveText("Category is required");
    await expect(page.locator("#currency-errors")).toHaveText("Currency is required");
    await page.getByLabel("Category *").selectOption("telecom");
    await page.getByLabel("Currency *").selectOption("USD");
    await page.getByLabel("Address").fill("140 West St, New York");
    await page.getByLabel("Website").fill("verizon.com");
    await save(page, "Save provider");
    await expect(page).toHaveURL(/\/providers$/);
    await query(
      `insert into provider (user_id, name, category, currency) values ($1, 'Con Edison', 'utilities', 'USD')`,
      [userId],
    );
    await page.reload();
    const list = page.getByRole("list", { name: "Providers" });
    await expect(list.getByRole("listitem")).toHaveCount(2);
    await expect(
      list.getByRole("listitem").filter({ hasText: "Verizon" }).getByTestId("brand-logo"),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    const star = page.getByRole("button", { name: "Add Verizon to favorites" });
    await star.click();
    await expect(page.getByRole("button", { name: "Remove Verizon from favorites" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect
      .poll(
        async () =>
          (
            await query<{ favorite: boolean }>(
              `select favorite from provider where name = 'Verizon' and user_id = $1`,
              [userId],
            )
          )[0]?.favorite,
      )
      .toBe(true);
    await page.getByLabel("Favorites", { exact: true }).selectOption("1");
    await expect(page).toHaveURL(/favorite=1/);
    await expect(list.getByRole("listitem")).toHaveCount(1);
    await expect(list).toContainText("Verizon");

    const [verizon] = await query<{ id: string }>(
      `select id from provider where name = 'Verizon' and user_id = $1`,
      [userId],
    );
    const account = await insertAccount(userId, "Card");
    await addTransaction(userId, account, { providerId: verizon?.id });
    await page.goto(`/providers/${verizon?.id}`);
    await expect(page.getByLabel("Address")).toHaveValue("140 West St, New York");
    await page.getByRole("button", { name: "Delete provider" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "This provider has transactions. Archive it instead" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Archive provider" }).click();
    await expect(page.getByRole("button", { name: "Restore provider" })).toBeVisible();
    await page.goto("/providers");
    await expect(list.getByRole("listitem")).toHaveCount(1);
    await expect(list).toContainText("Con Edison");
  });
});

const lists = [
  {
    path: "/accounts",
    name: "Accounts",
    table: "account",
    insert: `insert into account (user_id, name, institution, type, currency, balance, created_at) values ($1, $2, 'Chase', 'checking', 'USD', 10, now() - ($3 || ' minutes')::interval)`,
  },
  {
    path: "/payors",
    name: "Payors",
    table: "payor",
    insert: `insert into payor (user_id, name, category, currency, created_at) values ($1, $2, 'employer', 'USD', now() - ($3 || ' minutes')::interval)`,
  },
  {
    path: "/providers",
    name: "Providers",
    table: "provider",
    insert: `insert into provider (user_id, name, category, currency, created_at) values ($1, $2, 'other', 'USD', now() - ($3 || ' minutes')::interval)`,
  },
  {
    // One-day budgets on separate future days, so none overlap (AC-13.5).
    path: "/budgets",
    name: "Budgets",
    table: "budget",
    insert: `insert into budget (user_id, name, base_currency, start_date, end_date, created_at) values ($1, $2, 'USD', current_date + 400 + $3::int, current_date + 400 + $3::int, now() - ($3 || ' minutes')::interval)`,
  },
  {
    // Rows are named by their description; one account holds them all.
    path: "/transactions",
    name: "Transactions",
    table: "transaction",
    setup: `insert into account (user_id, name, institution, type, currency, balance) values ($1, 'Checking', 'Chase', 'checking', 'USD', 0)`,
    insert: `insert into "transaction" (user_id, type, date, amount, account_amount, currency, account_id, description, created_at) values ($1, 'expense', current_date - $3::int, 10, 10, 'USD', (select id from account where user_id = $1 limit 1), $2, now() - ($3 || ' minutes')::interval)`,
  },
] as const;

test.describe("Brand icons", () => {
  test("AC-09.1 an unknown logo falls back to initials; payors and providers without a website never look up by name", async ({
    page,
  }) => {
    const user = await onboardedUser(page, "brand-icons");
    const userId = await userIdByEmail(user.email);
    const requested: string[] = [];
    await page.unroute("https://img.logo.dev/**");
    await page.route("https://img.logo.dev/**", (route) => {
      requested.push(route.request().url());
      return route.fulfill({ status: 404, body: "" });
    });
    await insertAccount(userId, "Unknown bank account");
    await query(
      `insert into provider (user_id, name, category, currency) values ($1, 'Corner bakery', 'other', 'USD')`,
      [userId],
    );

    await query(
      `insert into account (user_id, name, institution, type, currency, balance) values ($1, 'Wallet', 'Cash', 'cash', 'USD', 5)`,
      [userId],
    );
    await page.goto("/accounts");
    await expect(
      page.getByRole("listitem").filter({ hasText: "Wallet" }).getByTestId("brand-initials"),
    ).toBeVisible();
    expect(requested.some((url) => url.includes("/name/Cash"))).toBe(false);
    const account = page.getByRole("listitem").filter({ hasText: "Unknown bank account" });
    await expect(account.getByTestId("brand-initials")).toHaveText("CH");
    expect(requested.some((url) => url.includes("/name/Chase"))).toBe(true);

    await page.goto("/providers");
    const provider = page.getByRole("listitem").filter({ hasText: "Corner bakery" });
    await expect(provider.getByTestId("brand-initials")).toHaveText("CB");
    expect(requested.some((url) => url.includes("Corner"))).toBe(false);
  });
});

test.describe("F-12 List controls", () => {
  for (const list of lists) {
    test(`AC-12.1 – AC-12.6 ${list.name}: search, sort, page size and pages live in the URL; no matches clears`, async ({
      page,
    }) => {
      const user = await onboardedUser(page, `list-${list.table}`);
      const userId = await userIdByEmail(user.email);
      if ("setup" in list) await query(list.setup, [userId]);
      // 24 rows: "Item 01" is the oldest, "Item 24" the newest; one row is named "Zephyr".
      for (let index = 1; index <= 24; index += 1) {
        const name = index === 13 ? "Zephyr" : `Item ${String(index).padStart(2, "0")}`;
        await query(list.insert, [userId, name, String(100 - index)]);
      }
      await page.goto(list.path);
      const rows = page.getByRole("list", { name: list.name }).getByRole("listitem");
      await expect(rows).toHaveCount(20);
      await expect(page.getByTestId("list-total")).toHaveText(
        new RegExp(`1–20 of 24 ${list.name.toLowerCase()}`),
      );
      await expectNoAxeViolations(page);
      // The list fits the screen width (no sideways scrolling on mobile).
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

      // AC-12.1: filters as the user types (debounced), case-insensitive.
      await page.getByLabel(`Search ${list.name.toLowerCase()}`).pressSequentially("zeph", { delay: 40 });
      await expect(rows).toHaveCount(1);
      await expect(rows).toContainText("Zephyr");
      await expect(page).toHaveURL(/q=zeph/);

      // AC-12.5: a reload keeps the view.
      await page.reload();
      await expect(page.getByLabel(`Search ${list.name.toLowerCase()}`)).toHaveValue("zeph");
      await expect(rows).toHaveCount(1);

      // AC-12.6
      await page.getByLabel(`Search ${list.name.toLowerCase()}`).fill("no such thing");
      await expect(page.getByText("No matches")).toBeVisible();
      await expectNoAxeViolations(page);
      await page.getByRole("link", { name: "Clear filters" }).click();
      await expect(page).toHaveURL(new RegExp(`${list.path}$`));
      await expect(rows).toHaveCount(20);

      // AC-12.3: sort by date created, newest first.
      await page.getByLabel("Sort by").selectOption("created:desc");
      await expect(page).toHaveURL(/sort=created&dir=desc/);
      await expect(rows.first()).toContainText("Item 24");

      // AC-12.4: 10 per page, then page 3 holds the last 4.
      await page.getByLabel("Rows per page").selectOption("10");
      await expect(rows).toHaveCount(10);
      await page.getByRole("link", { name: "Next page" }).click();
      await expect(page).toHaveURL(/page=2/);
      await page.getByRole("link", { name: "Next page" }).click();
      await expect(page).toHaveURL(/page=3/);
      await expect(rows).toHaveCount(4);
      await expect(page.getByTestId("list-total")).toHaveText(new RegExp(`21–24 of 24`));
      await page.reload();
      await expect(rows).toHaveCount(4);
      await expect(rows.last()).toContainText("Item 01");
    });
  }
});
