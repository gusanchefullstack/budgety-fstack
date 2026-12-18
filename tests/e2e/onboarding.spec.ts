import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { NYC, countRows, query, setProfileStep, userIdByEmail } from "./support/db";
import { logInViaUi, signUpViaApi } from "./support/users";

async function answer(page: Page, text: string): Promise<void> {
  await page.getByLabel("Your answer").fill(text);
  await page.getByRole("button", { name: "Send" }).click();
}

async function fillRequired(page: Page): Promise<void> {
  await page.getByLabel("First name *").fill("Ana");
  await page.getByLabel("Last name *").fill("García");
  await page.getByLabel("Timezone *").selectOption("America/Denver");
}

test.describe("F-05 – F-07 Onboarding", () => {
  test("AC-05.1 AC-05.3 AC-05.4 AC-06.1 AC-06.2 AC-06.3 AC-07.1 AC-07.2 a new user completes S-05 → S-06 → S-07 and lands on the dashboard", async ({
    page,
  }) => {
    const user = await signUpViaApi(page, "onboard");
    await page.goto("/onboarding/contact");
    await expect(page.getByRole("heading", { name: "Tell us about you" })).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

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

    // AC-06.1: family, then hobbies, then routines, answered by typing.
    await expect(page).toHaveURL(/\/onboarding\/assistant$/);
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

    // AC-07.1: suggestions grouped by category, each with name, address and an initials icon.
    await expect(page).toHaveURL(/\/onboarding\/providers$/);
    await expect(page.getByRole("heading", { name: "Utilities" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Supermarkets and groceries" })).toBeVisible();
    for (const list of await page.locator('[data-testid^="suggestions-"]').all())
      expect(await list.getByRole("listitem").count()).toBeLessThanOrEqual(10);
    await expect(page.getByText("140 West St, New York, NY 10001, United States")).toBeVisible();
    // D-125: Places results shown without a map carry the Google Maps attribution.
    await expect(page.getByTestId("places-attribution")).toHaveText("Suggestions from Google Maps");
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await page.getByLabel(/Verizon/).check();
    await page.getByLabel(/Trader Joe's/).check();
    await page.getByRole("button", { name: "Save favorites" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    const id = await userIdByEmail(user.email);
    // AC-07.2: one favorite provider per selection, with its category and address.
    const providers = await query<{ name: string; category: string; favorite: boolean; street: string }>(
      `select name, category, favorite, address->>'street' as street from provider where user_id = $1 order by name`,
      [id],
    );
    expect(providers).toEqual([
      { name: "Trader Joe's", category: "groceries", favorite: true, street: "675 6th Ave" },
      { name: "Verizon", category: "telecom", favorite: true, street: "140 West St" },
    ]);
    const [profile] = await query<{ timezone: string; street: string; step: string }>(
      `select timezone, home_address->>'street' as street, onboarding_step as step from profile where user_id = $1`,
      [id],
    );
    expect(profile).toEqual({ timezone: "America/Chicago", street: "22 W 34th St.", step: "done" });

    // AC-06.3: the confirmed insights appear in Edit profile under "About me".
    await page.goto("/profile");
    const aboutMe = page.getByTestId("about-me");
    await expect(aboutMe).toContainText("Photography");
    await expect(aboutMe).toContainText("My partner Ana and our two kids");
    await expect(aboutMe).toContainText("Weekdays I commute by train");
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
    await expect(page).toHaveURL(/\/onboarding\/assistant$/);
  });

  test("AC-05.5 after S-05, logging in again lands on S-06, and later steps can't be skipped to", async ({
    page,
  }) => {
    const user = await signUpViaApi(page, "resume");
    await page.goto("/onboarding/contact");
    await fillRequired(page);
    await page.getByRole("button", { name: "Save and continue" }).click();
    await expect(page).toHaveURL(/\/onboarding\/assistant$/);
    await page.goto("/onboarding/providers");
    await expect(page).toHaveURL(/\/onboarding\/assistant$/);

    await page.context().clearCookies();
    await page.goto("/login");
    await logInViaUi(page, user);
    await expect(page).toHaveURL(/\/onboarding\/assistant$/);
  });

  test("AC-05.1 AC-07.3 Skip moves on from S-06 and S-07; without an address S-07 links back to S-05", async ({
    page,
  }) => {
    const user = await signUpViaApi(page, "skip");
    await setProfileStep(user.email, "assistant");
    await page.goto("/onboarding/assistant");
    await page.getByRole("button", { name: "Skip" }).click();
    await expect(page).toHaveURL(/\/onboarding\/providers$/);
    await expect(page.getByTestId("no-address-message")).toHaveText(
      "Add an address to get nearby suggestions",
    );
    await expect(page.getByRole("link", { name: "Add an address" })).toHaveAttribute(
      "href",
      "/onboarding/contact",
    );
    await page.getByRole("button", { name: "Skip" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("AC-06.5 when the assistant fails the user sees the fallback message and the error is logged", async ({
    page,
  }) => {
    const user = await signUpViaApi(page, "agentfail");
    const id = await setProfileStep(user.email, "assistant");
    await page.goto("/onboarding/assistant");
    await answer(page, "[simulate-failure] my family");
    await expect(page.getByTestId("form-message")).toHaveText(
      "The assistant is unavailable, you can skip and try later from your profile",
    );
    await expect(page.getByRole("button", { name: "Skip" })).toBeVisible();
    const logs = await query<{ agent: string; level: string; error: string }>(
      `select agent, level, error from agent_logs where user_id = $1`,
      [id],
    );
    expect(logs).toEqual([
      { agent: "profile-assistant", level: "error", error: "[agents/fake] simulated failure" },
    ]);
  });

  test("AC-07.5 picking a suggestion that matches an existing provider marks it favorite without a duplicate", async ({
    page,
  }) => {
    const user = await signUpViaApi(page, "dedupe");
    const id = await setProfileStep(user.email, "providers", NYC);
    await query(
      `insert into provider (user_id, name, category, address) values ($1, 'Verizon', 'telecom', $2)`,
      [id, JSON.stringify({ ...NYC, street: "140 West St" })],
    );
    await page.goto("/onboarding/providers");
    await page.getByLabel(/Verizon/).check();
    await page.getByRole("button", { name: "Save favorites" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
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
    await setProfileStep(user.email, "assistant");
    await page.goto("/onboarding/assistant");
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
    await setProfileStep(user.email, "assistant");
    await page.goto("/onboarding/assistant");
    await expect(page.getByTestId("voice-used-up")).toHaveText(
      "Voice input is used up for this month. Type your answer instead.",
    );
    await expect(page.getByTestId("mic-button")).toHaveCount(0);
    await expect(page.getByLabel("Your answer")).toBeEditable();
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(axe.violations).toEqual([]);
  });
});
