import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { NYC, countRows, query, setProfileStep, userIdByEmail } from "./support/db";
import { logInViaUi, onboardedUser, signUpViaApi } from "./support/users";

async function answer(page: Page, text: string): Promise<void> {
  await page.getByLabel("Your answer").fill(text);
  await page.getByRole("button", { name: "Send" }).click();
}

async function fillRequired(page: Page): Promise<void> {
  await page.getByLabel("First name *").fill("Ana");
  await page.getByLabel("Last name *").fill("García");
  await page.getByLabel("Timezone *").selectOption("America/Denver");
}

async function expectNoAxeViolations(page: Page): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

async function expectFitsWidth(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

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
].join("\n");

async function stepIs(page: Page, path: string, heading: string): Promise<void> {
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
}

async function next(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Continue" }).click();
}

test.describe("F-05 First-login setup (D-147)", () => {
  test("AC-05.1 AC-05.3 AC-05.4 AC-05.7 – AC-05.11 contact, import, accounts, payors, providers, then the budget", async ({
    page,
  }) => {
    const user = await signUpViaApi(page, "onboard");
    await page.goto("/onboarding/contact");
    await expect(page.getByRole("heading", { name: "Tell us about you" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Setup progress" })).toContainText("Step 1 of 6");
    await expectNoAxeViolations(page);

    await page.getByLabel("First name *").fill("Ana");
    await page.getByLabel("Last name *").fill("García");
    // AC-05.3: the pin fills the five address fields, which stay editable.
    const home = page.getByRole("group", { name: "Home address" });
    await home.getByRole("button", { name: "Pick on map" }).click();
    await home.getByRole("button", { name: "Drop pin" }).click();
    await expect(page.getByTestId("home-address-status")).toHaveText("Address filled from the map pin");
    await expect(home.getByLabel("Street")).toHaveValue("20 W 34th St.");
    await expect(home.getByLabel("City")).toHaveValue("New York");
    await expect(home.getByLabel("ZIP")).toHaveValue("10001");
    await expect(home.getByLabel("State")).toHaveValue("NY");
    await expect(home.getByLabel("Country")).toHaveValue("United States");
    await home.getByLabel("Street").fill("22 W 34th St.");
    // AC-05.4: the timezone pre-fills from the home location and can be changed.
    await expect(page.getByLabel("Timezone *")).toHaveValue("America/New_York");
    await page.getByLabel("Timezone *").selectOption("America/Chicago");
    await page.getByRole("button", { name: "Save and continue" }).click();

    // AC-05.10: the import step comes first; the review leads back to setup.
    await stepIs(page, "/onboarding/import", "Start from your statements");
    await expectNoAxeViolations(page);
    await expect(page.getByRole("button", { name: "Continue" })).toHaveCount(0);
    await expectFitsWidth(page);
    await expect(page.locator("section[data-ready]")).toBeVisible();
    await page
      .getByLabel("Statement file")
      .setInputFiles({ name: "bank-export.csv", mimeType: "text/csv", buffer: Buffer.from(CSV) });
    await expect(page.getByRole("heading", { name: "Account" })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("link", { name: "Setup" })).toHaveAttribute("href", "/onboarding/import");
    await page.getByLabel("Account name").fill("Main checking");
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByRole("heading", { name: "4 transactions imported" })).toBeVisible();
    await page.getByRole("link", { name: "Back to setup" }).click();
    await stepIs(page, "/onboarding/import", "Start from your statements");
    await expect(page.getByRole("heading", { name: "Imported" })).toBeVisible();
    await expect(page.getByText("bank-export.csv")).toBeVisible();
    // With something imported, the step no longer offers to skip: Continue moves on.
    await expect(page.getByRole("button", { name: /Skip/ })).toHaveCount(0);
    await next(page);

    // AC-05.7: the imported account is listed; another can be added without leaving the step.
    await stepIs(page, "/onboarding/accounts", "Your accounts");
    await expect(page.getByRole("list", { name: "Accounts" })).toContainText("Main checking");
    await expectNoAxeViolations(page);
    await expectFitsWidth(page);
    await next(page);

    // AC-05.8: the payor the import found, plus one added here.
    await stepIs(page, "/onboarding/payors", "Who pays you");
    const payors = page.getByRole("list", { name: "Payors" });
    await expect(payors).toContainText("Acme Payroll");
    await page.getByText("Add a payor").click();
    await page.getByLabel("Name *").fill("Side Gig LLC");
    await page.getByLabel("Category *").selectOption({ index: 1 });
    await page.getByLabel("Currency *").selectOption("USD");
    await page.getByRole("button", { name: "Add payor" }).click();
    await stepIs(page, "/onboarding/payors", "Who pays you");
    await expect(payors).toContainText("Side Gig LLC");
    await next(page);

    // AC-05.9: providers, with a way to the nearby suggestions.
    await stepIs(page, "/onboarding/providers", "Whom you pay");
    await expect(page.getByRole("list", { name: "Providers" })).toContainText("City Power");
    await expect(page.getByRole("link", { name: "pick from providers near you" })).toHaveAttribute(
      "href",
      "/providers/nearby",
    );
    // Back keeps what was saved: the user's step stays at providers.
    await page.getByRole("link", { name: "Back" }).click();
    await stepIs(page, "/onboarding/payors", "Who pays you");
    await page.goto("/onboarding/providers");
    await next(page);

    // AC-05.11: the budget step; creating a budget finishes setup.
    await stepIs(page, "/onboarding/budget", "Plan your money");
    await expectNoAxeViolations(page);
    await page.getByRole("link", { name: "Create my budget" }).click();
    await expect(page.getByRole("link", { name: "Setup" })).toHaveAttribute("href", "/onboarding/budget");
    await page.getByLabel(/Savings target/).fill("1000");
    await page.getByRole("button", { name: "Create budget" }).click();
    await expect(page).toHaveURL(/\/budgets\/[0-9a-f-]{36}$/);

    const id = await userIdByEmail(user.email);
    const [profile] = await query<{ timezone: string; street: string; step: string }>(
      `select timezone, home_address->>'street' as street, onboarding_step as step from profile where user_id = $1`,
      [id],
    );
    expect(profile).toEqual({ timezone: "America/Chicago", street: "22 W 34th St.", step: "done" });
    await page.goto("/welcome");
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("AC-05.1 AC-05.7 skipping the import, adding an account by hand and finishing without a budget", async ({
    page,
  }) => {
    const user = await signUpViaApi(page, "skip");
    await setProfileStep(user.email, "import");
    await page.goto("/onboarding/import");
    await page.getByRole("button", { name: "Skip, I'll add them by hand" }).click();

    await stepIs(page, "/onboarding/accounts", "Your accounts");
    await expect(page.getByText("No accounts yet.")).toBeVisible();
    // With nothing yet, the add form starts open.
    await page.getByLabel("Account name *").fill("Wallet");
    await page.getByLabel("Financial institution *").fill("Cash");
    await page.getByLabel("Type *").selectOption({ label: "Cash" });
    await page.getByLabel("Currency *").selectOption("USD");
    await page.getByLabel("Current balance *").fill("40");
    await page.getByRole("button", { name: "Add account" }).click();
    await stepIs(page, "/onboarding/accounts", "Your accounts");
    await expect(page.getByRole("list", { name: "Accounts" })).toContainText("Wallet");
    await next(page);
    await stepIs(page, "/onboarding/payors", "Who pays you");
    await next(page);
    await stepIs(page, "/onboarding/providers", "Whom you pay");
    await next(page);
    await stepIs(page, "/onboarding/budget", "Plan your money");
    await page.getByRole("button", { name: "Finish without a budget" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    const [profile] = await query<{ step: string }>(
      `select onboarding_step as step from profile where user_id = $1`,
      [await userIdByEmail(user.email)],
    );
    expect(profile).toEqual({ step: "done" });
  });

  test("AC-05.2 saving without first name, last name or timezone shows Required on each field", async ({
    page,
  }) => {
    await signUpViaApi(page, "required");
    await page.goto("/onboarding/contact");
    await page.getByRole("button", { name: "Save and continue" }).click();
    for (const field of ["firstName", "lastName", "timezone"])
      await expect(page.locator(`#${field}-errors`)).toHaveText("Required");
    await expect(page).toHaveURL(/\/onboarding\/contact$/);
  });

  test("AC-05.6 an invalid phone for the chosen country code is rejected", async ({ page }) => {
    await signUpViaApi(page, "phone");
    await page.goto("/onboarding/contact");
    await fillRequired(page);
    await page.getByLabel("Country code").selectOption("US");
    await page.getByLabel("Phone").fill("12345");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await expect(page.locator("#phone-errors")).toHaveText("Enter a valid phone number");
    await page.getByLabel("Phone").fill("(212) 555-0101");
    await page.getByRole("button", { name: "Save and continue" }).click();
    await expect(page).toHaveURL(/\/onboarding\/import$/);
  });

  test("AC-05.5 after Contact info, logging in again lands on the import step, and later steps can't be skipped to", async ({
    page,
  }) => {
    const user = await signUpViaApi(page, "resume");
    await page.goto("/onboarding/contact");
    await fillRequired(page);
    await page.getByRole("button", { name: "Save and continue" }).click();
    await expect(page).toHaveURL(/\/onboarding\/import$/);
    await page.goto("/onboarding/payors");
    await expect(page).toHaveURL(/\/onboarding\/import$/);

    await page.context().clearCookies();
    await page.goto("/login");
    await logInViaUi(page, user);
    await expect(page).toHaveURL(/\/onboarding\/import$/);
  });

  test("D-147 a user saved at the retired assistant step continues at the import", async ({ page }) => {
    const user = await signUpViaApi(page, "retired");
    await setProfileStep(user.email, "assistant");
    await page.goto("/onboarding/assistant");
    await expect(page).toHaveURL(/\/onboarding\/import$/);
    await page.goto("/welcome");
    await expect(page).toHaveURL(/\/onboarding\/import$/);
  });
});

test.describe("F-06 Profile assistant (from Profile, D-147)", () => {
  test("AC-06.1 AC-06.2 AC-06.3 the assistant asks, summarizes and saves About me", async ({ page }) => {
    await onboardedUser(page, "assistant");
    await page.goto("/profile/assistant");
    // AC-06.1: family, then hobbies, then routines, answered by typing.
    const log = page.getByRole("log", { name: "Conversation" });
    await expect(log).toContainText("Who lives with you");
    await answer(page, "My partner Ana and our two kids");
    await expect(log).toContainText("Anyone else who depends on you");
    await answer(page, "No, that's all");
    await expect(log).toContainText("What do you enjoy doing in your free time");
    await answer(page, "Cycling and photography");
    await expect(log).toContainText("what does a typical weekday look like");
    await answer(page, "Weekdays I commute by train. Weekends we hike");

    // AC-06.2: the summary can be edited before it's saved.
    await expect(page.getByRole("heading", { name: "Here's what I understood" })).toBeVisible();
    await expect(page.getByLabel("Family and household")).toHaveValue("My partner Ana and our two kids");
    await expect(page.getByLabel("Weekend routine")).toHaveValue("Weekends we hike");
    await page.getByLabel("Hobbies").fill("Cycling\nPhotography");
    await page.getByRole("button", { name: "Confirm and save" }).click();

    // AC-06.3: the confirmed insights appear in Edit profile under "About me".
    await expect(page).toHaveURL(/\/profile\?saved=insight$/);
    const aboutMe = page.getByTestId("about-me");
    await expect(aboutMe).toContainText("Photography");
    await expect(aboutMe).toContainText("My partner Ana and our two kids");
    await expect(aboutMe).toContainText("Weekdays I commute by train");
  });

  test("AC-06.5 when the assistant fails the user sees the fallback message and the error is logged", async ({
    page,
  }) => {
    const user = await signUpViaApi(page, "agentfail");
    const id = await setProfileStep(user.email, "done");
    await page.goto("/profile/assistant");
    await answer(page, "[simulate-failure] my family");
    await expect(page.getByTestId("form-message")).toHaveText(
      "The assistant is unavailable, you can skip and try later from your profile",
    );
    await expect(page.getByRole("link", { name: "Back to profile" })).toBeVisible();
    const logs = await query<{ agent: string; level: string; error: string }>(
      `select agent, level, error from agent_logs where user_id = $1`,
      [id],
    );
    expect(logs).toEqual([
      { agent: "profile-assistant", level: "error", error: "[agents/fake] simulated failure" },
    ]);
  });
});

test.describe("F-07 Providers near you (from Providers, D-147)", () => {
  test("AC-07.1 AC-07.2 suggestions grouped by category become favorite providers", async ({ page }) => {
    const user = await signUpViaApi(page, "nearby");
    const id = await setProfileStep(user.email, "done", NYC);
    await page.goto("/providers");
    await page.getByRole("link", { name: "Suggest nearby" }).click();
    await expect(page).toHaveURL(/\/providers\/nearby$/);
    // AC-07.1: suggestions grouped by category, each with name, address and an initials icon.
    await expect(page.getByRole("heading", { name: "Utilities" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Supermarkets and groceries" })).toBeVisible();
    for (const list of await page.locator('[data-testid^="suggestions-"]').all())
      expect(await list.getByRole("listitem").count()).toBeLessThanOrEqual(10);
    await expect(page.getByText("140 West St, New York, NY 10001, United States")).toBeVisible();
    // D-125: Places results shown without a map carry the Google Maps attribution.
    await expect(page.getByTestId("places-attribution")).toHaveText("Suggestions from Google Maps");
    await expectNoAxeViolations(page);
    await expectFitsWidth(page);
    await page.getByLabel(/Verizon/).check();
    await page.getByLabel(/Trader Joe's/).check();
    await page.getByRole("button", { name: "Save favorites" }).click();
    await expect(page).toHaveURL(/\/providers$/);
    // AC-07.2: one favorite provider per selection, with its category and address.
    const providers = await query<{ name: string; category: string; favorite: boolean; street: string }>(
      `select name, category, favorite, address->>'street' as street from provider where user_id = $1 order by name`,
      [id],
    );
    expect(providers).toEqual([
      { name: "Trader Joe's", category: "groceries", favorite: true, street: "675 6th Ave" },
      { name: "Verizon", category: "telecom", favorite: true, street: "140 West St" },
    ]);
  });

  test("AC-07.3 without an address, the page links to the profile", async ({ page }) => {
    await onboardedUser(page, "noaddr");
    await page.goto("/providers/nearby");
    await expect(page.getByTestId("no-address-message")).toHaveText(
      "Add an address to get nearby suggestions",
    );
    await expect(page.getByRole("link", { name: "Add an address" })).toHaveAttribute("href", "/profile");
  });

  test("AC-07.5 picking a suggestion that matches an existing provider marks it favorite without a duplicate", async ({
    page,
  }) => {
    const user = await signUpViaApi(page, "dedupe");
    const id = await setProfileStep(user.email, "done", NYC);
    await query(
      `insert into provider (user_id, name, category, address) values ($1, 'Verizon', 'telecom', $2)`,
      [id, JSON.stringify({ ...NYC, street: "140 West St" })],
    );
    await page.goto("/providers/nearby");
    await page.getByLabel(/Verizon/).check();
    await page.getByRole("button", { name: "Save favorites" }).click();
    await expect(page).toHaveURL(/\/providers$/);
    const rows = await query<{ favorite: boolean }>(`select favorite from provider where user_id = $1`, [id]);
    expect(rows).toEqual([{ favorite: true }]);
    expect(await countRows("provider", id)).toBe(1);
  });
});

// AC-06.4 voice input with the fake integration (D-079): the mic plays a set transcript instead of listening.
// The month's minutes are one app-wide counter, so these run in order and on one project only.
test.describe("P9 Voice input (fake, D-079)", () => {
  test.describe.configure({ mode: "serial" });
  const monthKey = () => `voice_minutes:${new Date().toISOString().slice(0, 7)}`;
  const setUsed = async (minutes: number | null) => {
    await query(`delete from usage_counter where user_id is null and key = $1`, [monthKey()]);
    if (minutes !== null)
      await query(`insert into usage_counter (user_id, key, value) values (null, $1, $2)`, [
        monthKey(),
        minutes,
      ]);
  };
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "shared monthly counter"));
  test.afterAll(async () => setUsed(null));

  test("AC-06.4 the transcript lands in the answer box and a minute is taken", async ({ page }) => {
    await setUsed(null);
    const user = await signUpViaApi(page, "voice");
    await setProfileStep(user.email, "done");
    await page.goto("/profile/assistant");
    await expect(page.getByText("15 voice minutes left this month")).toBeVisible();
    await page.getByTestId("mic-button").click();
    await expect(page.getByTestId("live-transcript")).toBeVisible();
    await expect(page.getByText(/Listening · \d+ s left/)).toBeVisible();
    await expect(page.getByLabel("Your answer")).toHaveValue(
      "We have two kids, nine and twelve, and I swim three mornings a week before work.",
      { timeout: 10_000 },
    );
    await expect(page.getByTestId("live-transcript")).toBeHidden();
    await expect(page.getByText("14 voice minutes left this month")).toBeVisible();
    const rows = await query<{ value: string }>(
      `select value from usage_counter where user_id is null and key = $1`,
      [monthKey()],
    );
    expect(Number(rows[0]?.value)).toBe(1);
    await expect(page.getByRole("button", { name: "Send" })).toBeEnabled();
  });

  test("AC-06.4 with the month's 15 minutes used, the mic is hidden and the chat stays in text", async ({
    page,
  }) => {
    await setUsed(15);
    const user = await signUpViaApi(page, "voice-used");
    await setProfileStep(user.email, "done");
    await page.goto("/profile/assistant");
    await expect(page.getByTestId("voice-used-up")).toHaveText(
      "Voice input is used up for this month. Type your answer instead.",
    );
    await expect(page.getByTestId("mic-button")).toHaveCount(0);
    await expect(page.getByLabel("Your answer")).toBeEditable();
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axe.violations).toEqual([]);
  });
});
