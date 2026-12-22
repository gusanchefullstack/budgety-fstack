import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { query, seedBudget, userIdByEmail } from "./support/db";
import { onboardedUser } from "./support/users";

// P8 agents, all on the fake agents (INTEGRATIONS_MODE=fake): no live model in e2e.
const nextYear = new Date().getUTCFullYear() + 1;
const SAVE = 30_000;

async function expectNoAxeViolations(page: Page): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

async function expectFitsWidth(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

const isoDaysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

// The user's local date, as the refresh counter uses it (D-115).
async function localToday(userId: string): Promise<string> {
  const [row] = await query<{ timezone: string | null }>(`select timezone from profile where user_id = $1`, [
    userId,
  ]);
  return new Intl.DateTimeFormat("en-CA", { timeZone: row?.timezone ?? "UTC" }).format(new Date());
}

// Three weeks of salary and rent with a payor and a provider: too little for "From my history" to fill the
// plan itself (D-149), so the Budget Builder drafts it.
async function seedHistory(userId: string): Promise<void> {
  const [acct] = await query<{ id: string }>(
    `insert into account (user_id, name, institution, type, currency, balance) values ($1, 'Checking', 'Chase', 'checking', 'USD', 5000) returning id`,
    [userId],
  );
  const [pay] = await query<{ id: string }>(
    `insert into payor (user_id, name, category, currency) values ($1, 'Acme', 'employer', 'USD') returning id`,
    [userId],
  );
  const [prov] = await query<{ id: string }>(
    `insert into provider (user_id, name, category, currency) values ($1, 'Landlord', 'housing', 'USD') returning id`,
    [userId],
  );
  for (const days of [4, 11, 18]) {
    await query(
      `insert into transaction (user_id, type, account_id, date, amount, currency, account_amount, status, payor_id)
       values ($1, 'income', $2, $3, 3000, 'USD', 3000, 'confirmed', $4)`,
      [userId, acct!.id, isoDaysAgo(days), pay!.id],
    );
    await query(
      `insert into transaction (user_id, type, account_id, date, amount, currency, account_amount, status, provider_id)
       values ($1, 'expense', $2, $3, 1000, 'USD', 1000, 'confirmed', $4)`,
      [userId, acct!.id, isoDaysAgo(days - 2), prov!.id],
    );
  }
}

async function startAutomatic(page: Page, name: string): Promise<void> {
  await page.goto("/budgets/new");
  await page.getByRole("radio", { name: /From my history/ }).check();
  await page.getByLabel("Budget name *").fill(name);
  await page.getByLabel("Start date *").fill(`${nextYear}-01-01`);
  await page.getByLabel("End date *").fill(`${nextYear}-12-31`);
  await expect(page.getByLabel("Savings target *")).toBeHidden();
  await page.getByRole("button", { name: "Build my budget" }).click();
}

test.describe("P8 agents", () => {
  test("AC-15.3 From my history without history: the Budget Builder fails and offers Start empty", async ({
    page,
  }) => {
    await onboardedUser(page, "auto-fail");
    await startAutomatic(page, "Auto fail");
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "We couldn't build a budget automatically. Start empty instead" }),
    ).toBeVisible({ timeout: SAVE });
    await expect(page).toHaveURL(/\/budgets\/new$/);
  });

  test("D-149 AC-15.1 AC-15.2 with little history the Budget Builder drafts a budget with reasons; Approve makes it active", async ({
    page,
  }) => {
    test.slow();
    const user = await onboardedUser(page, "auto-draft");
    const userId = await userIdByEmail(user.email);
    await seedHistory(userId);
    await startAutomatic(page, "Auto plan");
    await expect(page.getByRole("list", { name: "Building your budget" })).toBeVisible();
    await expect(page).toHaveURL(/\/budgets\/[0-9a-f-]{36}$/, { timeout: SAVE });

    await expect(page.getByTestId("draft-banner")).toContainText("Test draft from 2 regular payees.");
    await expect(page.getByTestId("draft-rationale")).toHaveCount(2);
    await expect(page.getByTestId("draft-rationale").first()).toContainText("Test rationale");
    await expect(page.getByText("Draft", { exact: true }).first()).toBeVisible();
    await expectNoAxeViolations(page);
    await expectFitsWidth(page);

    // AC-15.2: a draft is editable like any budget before it is approved.
    const [draft] = await query<{ status: string; mode: string }>(
      `select status, mode from budget where user_id = $1`,
      [userId],
    );
    expect(draft).toEqual({ status: "draft", mode: "automatic" });

    await page.getByRole("button", { name: "Approve budget" }).click();
    await expect(page.getByTestId("draft-banner")).toHaveCount(0, { timeout: SAVE });
    const [approved] = await query<{ status: string }>(`select status from budget where user_id = $1`, [
      userId,
    ]);
    expect(approved?.status).toBe("active");
  });

  test("AC-15.4 Discard deletes the draft", async ({ page }) => {
    test.slow();
    const user = await onboardedUser(page, "auto-discard");
    const userId = await userIdByEmail(user.email);
    await seedHistory(userId);
    await startAutomatic(page, "Auto discard");
    const banner = page.getByTestId("draft-banner");
    await expect(banner).toBeVisible({ timeout: SAVE });
    await banner.getByRole("button", { name: "Discard" }).click();
    await expect(page).toHaveURL(/\/budgets(\?.*)?$/, { timeout: SAVE });
    expect(await query(`select id from budget where user_id = $1`, [userId])).toHaveLength(0);
  });

  test("AC-23.1 AC-23.2 AC-24.1 AC-25.1 AC-21.1 Refresh runs each page's agent; the 6th refresh of the day is refused", async ({
    page,
  }) => {
    test.slow();
    const user = await onboardedUser(page, "analysts");
    const userId = await userIdByEmail(user.email);
    const [provider] = await query<{ id: string }>(
      `insert into provider (user_id, name, category, currency) values ($1, 'Landlord', 'housing', 'USD') returning id`,
      [userId],
    );
    await seedBudget(userId, provider!.id, nextYear);

    await page.goto("/analyzer");
    await expect(page.getByText("No analysis yet")).toBeVisible();
    await expect(page.getByTestId("refresh-left")).toHaveText("5 refreshes left today");
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByTestId("analysis-summary")).toContainText("Test summary", { timeout: SAVE });
    await expect(page.getByTestId("generated-at")).toContainText("refreshed by you");
    await expect(page.getByTestId("refresh-left")).toHaveText("4 refreshes left today");
    await expectNoAxeViolations(page);
    await expectFitsWidth(page);

    await page.goto("/forecast");
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByTestId("forecast-method")).toContainText("Test method", { timeout: SAVE });
    await expectNoAxeViolations(page);

    await page.goto("/advisor");
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByTestId("refresh-left")).toHaveText("2 refreshes left today", { timeout: SAVE });
    await expectNoAxeViolations(page);
    await expectFitsWidth(page);

    // AC-21.1: the results show in recent activity.
    await page.goto("/dashboard");
    await expect(page.getByTestId("activity-agent").first()).toBeVisible();
    await expect(page.getByRole("list", { name: "Recent activity" })).toContainText("Analysis refreshed");

    // AC-23.2: with 5 used today, the next refresh is refused (shared across the three pages).
    await query(`update usage_counter set value = 5 where user_id = $1 and key = $2`, [
      userId,
      `refresh:${await localToday(userId)}`,
    ]);
    await page.goto("/forecast");
    await expect(page.getByTestId("refresh-left")).toHaveText("0 refreshes left today");
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByTestId("refresh-message")).toHaveText("Daily refresh limit reached (5)", {
      timeout: SAVE,
    });
  });

  test("AC-28.1 AC-28.2 the Needs-review alert can be dismissed and stays dismissed", async ({ page }) => {
    const user = await onboardedUser(page, "alerts");
    const userId = await userIdByEmail(user.email);
    const [provider] = await query<{ id: string }>(
      `insert into provider (user_id, name, category, currency) values ($1, 'Landlord', 'housing', 'USD') returning id`,
      [userId],
    );
    await seedBudget(userId, provider!.id, nextYear);
    const [acct] = await query<{ id: string }>(
      `insert into account (user_id, name, institution, type, currency, balance) values ($1, 'Checking', 'Chase', 'checking', 'USD', 1000) returning id`,
      [userId],
    );
    await query(
      `insert into transaction (user_id, type, account_id, date, amount, currency, account_amount, status)
       values ($1, 'expense', $2, $3, 20, 'USD', 20, 'confirmed')`,
      [userId, acct!.id, `${nextYear}-02-02`],
    );

    await page.goto("/dashboard");
    const alert = page.getByTestId("alert-needs_review");
    await expect(alert).toContainText("1 transaction needs review");
    await expectNoAxeViolations(page);
    await alert.getByRole("button", { name: /Dismiss/ }).click();
    await expect(alert).toHaveCount(0);
    // The card hides at once; wait for the server to store the dismissal before reloading.
    await expect
      .poll(
        async () =>
          (
            await query(
              `select 1 from alert where user_id = $1 and key = 'needs_review:1' and dismissed_at is not null`,
              [userId],
            )
          ).length,
      )
      .toBe(1);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await expect(page.getByTestId("alert-needs_review")).toHaveCount(0);
    await expect(page.getByText("No alerts. You're all caught up.")).toBeVisible();
  });
});

test.describe("P9 Offer Scout (fake data in the DB)", () => {
  test("AC-26.4 with no favorite providers the Offers tab says to star some", async ({ page }) => {
    await onboardedUser(page, "offers-none");
    await page.goto("/advisor?tab=offers");
    await expect(page.getByTestId("offers-no-favorites")).toContainText("Star providers to get offers");
    await expectNoAxeViolations(page);
  });

  test("AC-26.2 AC-28.1 the Offers tab lists each offer; a new offer shows in the dashboard Alerts card", async ({
    page,
  }) => {
    const user = await onboardedUser(page, "offers-list");
    const id = await userIdByEmail(user.email);
    const [prov] = await query<{ id: string }>(
      `insert into provider (user_id, name, category, domain, favorite) values ($1, 'Trader Joe''s', 'groceries', 'traderjoes.com', true) returning id`,
      [id],
    );
    const [o] = await query<{ id: string }>(
      `insert into offer (user_id, provider_id, title, summary, url, valid_until) values
         ($1, $2, 'Member savings', 'Save 10% with the free card.', 'https://www.traderjoes.com/deals', '2099-01-31')
       returning id`,
      [id, prov!.id],
    );
    await query(
      `insert into offer (user_id, title, summary, url, found_at) values
         ($1, 'Free bike workshop', 'Fix your own bike for free.', 'https://example.org/bikes', now() - interval '20 days')`,
      [id],
    );
    await query(
      `insert into alert (user_id, kind, key, level, title, href) values ($1, 'offer', $2, 'info', 'New offer: Trader Joe''s: Member savings', '/advisor?tab=offers')`,
      [id, `offer:${o!.id}`],
    );

    await page.goto("/advisor?tab=offers");
    const offers = page.getByTestId("offer");
    await expect(offers).toHaveCount(2);
    const first = offers.first();
    await expect(first).toContainText("Trader Joe's");
    await expect(first).toContainText("New");
    await expect(first).toContainText("Member savings");
    await expect(first).toContainText("Save 10% with the free card.");
    await expect(first).toContainText("Jan 31, 2099");
    await expect(first.getByRole("link", { name: /View offer/ })).toHaveAttribute(
      "href",
      "https://www.traderjoes.com/deals",
    );
    await expect(offers.nth(1)).toContainText("For you");
    await expect(offers.nth(1)).not.toContainText("New");
    await expectNoAxeViolations(page);
    await expectFitsWidth(page);

    // D-138: without a budget, the alerts sit under the welcome.
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Welcome to Budgety" })).toBeVisible();
    await expect(page.getByTestId("alert-offer")).toContainText("Member savings");
    await expectNoAxeViolations(page);
    await expectFitsWidth(page);

    await seedBudget(id, prov!.id, nextYear);
    await page.goto("/dashboard");
    await expect(page.getByTestId("alert-offer")).toContainText("Member savings");
  });
});

// AC-28.3 on the real pages. The month's spend is one app-wide counter, so this runs on one project only and
// stays in the "paused" range (80% to 100% of the cap), where everything the other tests do still works.
test.describe("AC-28.3 AI paused at 80% of the monthly cap", () => {
  const spendKey = `ai_spend:${new Date().toISOString().slice(0, 7)}`;
  let before: string | null = null;
  const setSpend = async (value: string | null) => {
    await query(`delete from usage_counter where user_id is null and key = $1`, [spendKey]);
    if (value !== null)
      await query(`insert into usage_counter (user_id, key, value) values (null, $1, $2)`, [spendKey, value]);
  };
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "shared monthly counter"));

  test("AC-28.3 the Analyzer, Forecast, Advice and Offers pages say AI is paused", async ({ page }) => {
    await onboardedUser(page, "ai-paused");
    const [row] = await query<{ value: string }>(
      `select value from usage_counter where user_id is null and key = $1`,
      [spendKey],
    );
    before = row?.value ?? null;
    try {
      await setSpend("8.5");
      for (const path of ["/analyzer", "/forecast", "/advisor", "/advisor?tab=offers"]) {
        await page.goto(path);
        await expect(page.getByTestId("ai-paused"), path).toContainText(
          "AI features paused until next month",
        );
        await expectNoAxeViolations(page);
      }
      await page.emulateMedia({ colorScheme: "dark" });
      await page.goto("/analyzer");
      await expect(page.locator("html")).toHaveClass(/dark/);
      await expect(page.getByTestId("ai-paused")).toBeVisible();
      await expectNoAxeViolations(page);
    } finally {
      await setSpend(before);
    }
    await page.goto("/analyzer");
    await expect(page.getByRole("heading", { name: "Analyzer" })).toBeVisible();
    await expect(page.getByTestId("ai-paused")).toHaveCount(0);
  });
});
