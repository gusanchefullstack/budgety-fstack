import { expect, test } from "@playwright/test";
import { backdatePassword, latestResetToken, query, setOnboardingStep, userIdByEmail } from "./support/db";
import { TEST_PASSWORD, logInViaUi, signUpViaApi, uniqueEmail } from "./support/users";

const NEW_PASSWORD = "Renewed#2027pw";

test.describe("F-04 Authentication", () => {
  test("AC-04.1 email sign-up creates the account and opens onboarding", async ({ page }) => {
    const email = uniqueEmail("signup");
    await page.goto("/signup");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(TEST_PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/onboarding\/contact$/);
    const rows = await query<{ onboarding_step: string; has_password: boolean }>(
      `select onboarding_step, password_changed_at is not null as has_password from profile where user_id = $1`,
      [await userIdByEmail(email)],
    );
    expect(rows).toEqual([{ onboarding_step: "contact", has_password: true }]);
  });

  test("AC-04.2 a weak password is rejected with the missing rules named", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("Email").fill(uniqueEmail("weak"));
    await page.getByLabel("Password").fill("lowercaseonly");
    await page.getByRole("button", { name: "Create account" }).click();
    const errors = page.locator("#password-errors");
    await expect(errors).toContainText("Password must include an uppercase letter");
    await expect(errors).toContainText("Password must include a digit");
    await expect(errors).toContainText("Password must include a symbol");
    await expect(errors).not.toContainText("at least 12 characters");
    await expect(page).toHaveURL(/\/signup$/);
  });

  test("AC-04.3 signing up with an existing email shows the duplicate message", async ({ page, context }) => {
    const user = await signUpViaApi(page, "dup");
    await context.clearCookies();
    await page.goto("/signup");
    await page.getByLabel("Email").fill(user.email);
    await page.getByLabel("Password").fill(TEST_PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByTestId("form-message")).toHaveText("An account with this email already exists");
  });

  test("AC-04.4 the Google button starts Google sign-in and returns through /welcome", async ({ page }) => {
    let body: { provider?: string; callbackURL?: string } = {};
    await page.route("**/api/auth/sign-in/social", async (route) => {
      body = route.request().postDataJSON() as typeof body;
      await route.fulfill({ json: { url: "/signup?google=stub", redirect: true } });
    });
    await page.goto("/signup");
    await page.getByRole("button", { name: "Sign up with Google" }).click();
    await expect.poll(() => body.provider).toBe("google");
    expect(new URL(body.callbackURL ?? "", "http://x").pathname).toBe("/welcome");
  });

  test("AC-04.5 valid credentials open the dashboard or the first unfinished onboarding step", async ({
    page,
    context,
  }) => {
    const user = await signUpViaApi(page, "login");
    await context.clearCookies();
    await page.goto("/login");
    await logInViaUi(page, user);
    await expect(page).toHaveURL(/\/onboarding\/contact$/);

    await setOnboardingStep(user.email, "done");
    await context.clearCookies();
    await page.goto("/login");
    await logInViaUi(page, user);
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("AC-04.5 invalid credentials show one message that never says which field was wrong", async ({
    page,
    context,
  }) => {
    const user = await signUpViaApi(page, "badlogin");
    await context.clearCookies();
    for (const attempt of [
      { email: user.email, password: "Wrong#Password1" },
      { email: uniqueEmail("nobody"), password: TEST_PASSWORD },
    ]) {
      await page.goto("/login");
      await logInViaUi(page, attempt);
      await expect(page.getByTestId("form-message")).toHaveText("Email or password is incorrect");
      await expect(page).toHaveURL(/\/login$/);
    }
  });

  test("AC-04.6 reset: same response for any email, 1-hour single-use link that sets the new password", async ({
    page,
    context,
  }) => {
    const user = await signUpViaApi(page, "reset");
    await context.clearCookies();

    const responses: string[] = [];
    for (const email of [user.email, uniqueEmail("ghost")]) {
      await page.goto("/forgot-password");
      await page.getByLabel("Email").fill(email);
      await page.getByRole("button", { name: "Send reset link" }).click();
      const status = page.getByTestId("form-message");
      await expect(status).toBeVisible();
      responses.push((await status.textContent()) ?? "");
    }
    expect(responses[0]).toBe(responses[1]);

    await expect.poll(() => latestResetToken(user.email)).not.toBeNull();
    const reset = await latestResetToken(user.email);
    expect(reset!.lifetimeSeconds).toBe(3600);

    await page.goto(`/reset-password?token=${reset!.token}`);
    await page.getByLabel("New password").fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "Set new password" }).click();
    await expect(page).toHaveURL(/\/login\?reset=1$/);

    await logInViaUi(page, { email: user.email, password: NEW_PASSWORD });
    await expect(page).toHaveURL(/\/onboarding\/contact$/);

    await context.clearCookies();
    await page.goto(`/reset-password?token=${reset!.token}`);
    await page.getByLabel("New password").fill("Another#2027pw");
    await page.getByRole("button", { name: "Set new password" }).click();
    await expect(page.getByTestId("form-message")).toContainText("invalid or has expired");
  });

  test("AC-04.7 a password older than 180 days must be changed, and not to the same one", async ({
    page,
    context,
  }) => {
    const user = await signUpViaApi(page, "aged");
    await setOnboardingStep(user.email, "done");
    await backdatePassword(user.email, 181);
    await context.clearCookies();
    await page.goto("/login");
    await logInViaUi(page, user);
    await expect(page).toHaveURL(/\/account\/new-password$/);

    await page.goto("/budgets");
    await expect(page).toHaveURL(/\/account\/new-password$/);

    await page.getByLabel("Current password").fill(user.password);
    await page.getByLabel("New password").fill(user.password);
    await page.getByRole("button", { name: "Set new password" }).click();
    await expect(page.locator("#password-errors")).toContainText("must be different");

    await page.getByLabel("Current password").fill(user.password);
    await page.getByLabel("New password").fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "Set new password" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto("/budgets");
    await expect(page).toHaveURL(/\/budgets$/);
  });

  test("AC-04.8 logout ends the session, lands on / and app routes then require login", async ({
    page,
  }, testInfo) => {
    await signUpViaApi(page, "logout");
    if (testInfo.project.name === "mobile") {
      await page.getByRole("button", { name: "Open menu" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Logout" }).click();
    } else {
      await page.getByRole("complementary").getByRole("button", { name: "Logout" }).click();
    }
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?returnTo=%2Fdashboard$/);
  });
});
