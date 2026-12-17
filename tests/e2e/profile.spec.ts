import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { NYC, countRows, query, setProfileStep, userIdByEmail } from "./support/db";
import { TEST_PASSWORD, logInViaUi, onboardedUser } from "./support/users";

// A 1×1 transparent PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

async function answer(page: Page, text: string): Promise<void> {
  await page.getByLabel("Your answer").fill(text);
  await page.getByRole("button", { name: "Send" }).click();
}

test.describe("F-08 Edit profile, Settings and account deletion", () => {
  test("AC-08.1 Edit profile changes the contact fields and the photo, re-runs the assistant and changes the password", async ({
    page,
  }) => {
    const user = await onboardedUser(page, "editprofile");
    const id = await setProfileStep(user.email, "done", NYC);
    await page.goto("/profile");
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    await page.getByLabel("First name *").fill("Bea");
    await page.getByLabel("Country code").selectOption("ES");
    await page.getByLabel("Phone").fill("612 345 678");
    const job = page.getByRole("group", { name: "Job address" });
    await job.getByLabel("Street").fill("5 Market St");
    await job.getByLabel("City").fill("Newark");
    await page.getByLabel("Timezone *").selectOption("Europe/Madrid");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByTestId("form-message").first()).toHaveText("Profile saved");
    const [saved] = await query<{ first_name: string; phone_cc: string; timezone: string; job_city: string }>(
      `select first_name, phone_cc, timezone, job_address->>'city' as job_city from profile where user_id = $1`,
      [id],
    );
    expect(saved).toEqual({
      first_name: "Bea",
      phone_cc: "ES",
      timezone: "Europe/Madrid",
      job_city: "Newark",
    });

    await page
      .getByLabel("Profile photo")
      .setInputFiles({ name: "me.png", mimeType: "image/png", buffer: PNG });
    await page.getByRole("button", { name: "Upload photo" }).click();
    await expect(page.getByText("Photo updated")).toBeVisible();
    const photo = page.getByRole("img", { name: "Your profile photo" });
    await expect(photo).toHaveAttribute("src", /\/api\/avatar\?v=/);
    const image = await page.request.get((await photo.getAttribute("src")) ?? "");
    expect(image.headers()["content-type"]).toBe("image/png");

    await page.getByRole("link", { name: "Talk to the assistant" }).click();
    await expect(page).toHaveURL(/\/profile\/assistant$/);
    await answer(page, "Just me and my cat");
    await answer(page, "No");
    await answer(page, "Running");
    await answer(page, "Weekdays I work from home. Weekends I visit family");
    await page.getByRole("button", { name: "Confirm and save" }).click();
    await expect(page).toHaveURL(/\/profile\?saved=insight$/);
    await expect(page.getByTestId("about-me")).toContainText("Running");

    const newPassword = "Budgety#2028ok";
    await page.getByLabel("Current password").fill(TEST_PASSWORD);
    await page.getByLabel("New password").fill(newPassword);
    await page.getByRole("button", { name: "Change password" }).click();
    await expect(page.getByText("Password changed")).toBeVisible();
    await page.context().clearCookies();
    await page.goto("/login");
    await logInViaUi(page, { ...user, password: newPassword });
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("AC-08.2 Settings toggles and theme save immediately", async ({ page }) => {
    const user = await onboardedUser(page, "settings");
    const id = await userIdByEmail(user.email);
    await page.goto("/settings");
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    const alerts = page.getByRole("switch", { name: "In-app alerts" });
    const digest = page.getByRole("switch", { name: "Weekly email digest" });
    await expect(alerts).toBeChecked();
    await expect(digest).not.toBeChecked();

    await alerts.click();
    await expect(page.getByTestId("settings-status")).toHaveText("Saved");
    await digest.click();
    await expect(page.getByTestId("settings-status")).toHaveText("Saved");
    await page.getByRole("radio", { name: "Dark" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(page.getByTestId("settings-status")).toHaveText("Saved");

    await page.reload();
    await expect(alerts).not.toBeChecked();
    await expect(digest).toBeChecked();
    await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
    const [row] = await query<{ alerts_in_app: boolean; digest_email: boolean; theme: string }>(
      `select alerts_in_app, digest_email, theme from profile where user_id = $1`,
      [id],
    );
    expect(row).toEqual({ alerts_in_app: false, digest_email: true, theme: "dark" });
  });

  test("AC-08.3 AC-08.4 AC-08.5 deleting the account needs DELETE, removes every row and ends the session", async ({
    page,
  }) => {
    const user = await onboardedUser(page, "delete");
    const id = await setProfileStep(user.email, "done", NYC);
    await query(
      `insert into provider (user_id, name, category, favorite) values ($1, 'Verizon', 'telecom', true)`,
      [id],
    );
    await query(
      `insert into profile_insight (user_id, family, hobbies, routines, transcript)
       values ($1, '["Partner"]', '{Cycling}', '{"weekday":[],"weekend":[]}', 't')`,
      [id],
    );
    await page.goto("/settings");
    await page.getByRole("button", { name: "Delete account" }).click();
    const dialog = page.getByRole("dialog", { name: "Delete your account?" });
    const confirm = dialog.getByRole("button", { name: "Delete my account" });
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel("Type DELETE to confirm").fill("delete");
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel("Type DELETE to confirm").fill("DELETE");
    await expect(confirm).toBeEnabled();
    await confirm.click();

    await expect(page).toHaveURL(/\/\?deleted=1$/);
    await expect(page.getByTestId("form-message")).toHaveText(
      "Your account and all of its data were deleted.",
    );
    for (const table of ["profile", "profile_insight", "provider", "agent_logs", "usage_counter"])
      expect({ table, rows: await countRows(table, id) }).toEqual({ table, rows: 0 });
    expect(await query(`select id from neon_auth."user" where id = $1`, [id])).toEqual([]);

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
    await logInViaUi(page, user);
    await expect(page.getByTestId("form-message")).toHaveText("Email or password is incorrect");
  });
});
