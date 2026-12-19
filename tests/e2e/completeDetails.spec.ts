import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { query, userIdByEmail } from "./support/db";
import { onboardedUser } from "./support/users";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);
test.beforeEach(async ({ page }) => {
  await page.route("https://img.logo.dev/**", (route) =>
    route.fulfill({ status: 200, contentType: "image/png", body: PNG }),
  );
});

async function expectAccessibleAndFits(page: Page): Promise<void> {
  // A button fades back in once its action ends; measure contrast after that.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test("D-134 Complete details suggests, lets the user correct, and fills only blanks", async ({ page }) => {
  const userId = await userIdByEmail((await onboardedUser(page, "details")).email);
  for (const name of ["Northstar Coffee", "Northstar Fuel", "Corner Market"])
    await query(`insert into provider (user_id, name, category, currency) values ($1, $2, 'other', 'USD')`, [
      userId,
      name,
    ]);
  await page.goto("/providers");
  await page.getByRole("link", { name: "Complete details" }).click();
  await expect(page.getByRole("heading", { name: "Complete details" })).toBeVisible();
  await expectAccessibleAndFits(page);
  await page.getByRole("button", { name: "Look up details" }).click();
  await expect(page.getByText(/^Found for 2 of \d+\./)).toBeVisible();
  await expectAccessibleAndFits(page);

  await page.getByLabel("Website of Northstar Coffee").fill("not a site");
  await page.getByRole("button", { name: "Save 2 selected" }).click();
  await expect(page.getByText("Enter websites like example.com")).toBeVisible();
  await page.getByLabel("Website of Northstar Coffee").fill("coffee.example");
  await page.getByRole("checkbox", { name: "Northstar Fuel" }).uncheck();
  await page.getByRole("button", { name: "Save 1 selected" }).click();
  await expect(page.getByText("Details saved for 1 provider.")).toBeVisible();

  const rows = await query<{ name: string; domain: string | null; country: string | null }>(
    `select name, domain, country from provider where user_id = $1 and name like 'Northstar%' order by name`,
    [userId],
  );
  expect(rows).toEqual([
    { name: "Northstar Coffee", domain: "coffee.example", country: "US" },
    { name: "Northstar Fuel", domain: null, country: null },
  ]);
  await page.getByRole("link", { name: "Back to providers" }).click();
  await expect(
    page.getByRole("listitem").filter({ hasText: "Northstar Coffee" }).getByTestId("brand-logo"),
  ).toBeVisible();
  // Found, dismissed or unknown: all are settled, so there is nothing left to look up.
  await expect(page.getByRole("link", { name: "Complete details" })).toHaveCount(0);
});

test("D-134 an import suggests websites in the review and saves them", async ({ page }) => {
  const userId = await userIdByEmail((await onboardedUser(page, "details-import")).email);
  const d = new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10);
  await page.goto("/import");
  await expect(page.locator("section[data-ready]")).toBeVisible();
  await page.getByLabel("Statement file").setInputFiles({
    name: "bank.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `Date,Description,Amount\n${d},NORTHSTAR COFFEE SEATTLE WA,-5.00\n${d},CORNER MARKET,-9.00\n`,
    ),
  });
  const website = page.getByLabel("Website of Northstar Coffee");
  await expect(website).toHaveValue("northstar.example", { timeout: 30_000 });
  await expect(page.getByText("Seattle, WA, United States")).toBeVisible();
  await expect(page.getByLabel("Website of Corner Market")).toHaveValue("");
  await expectAccessibleAndFits(page);
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByRole("heading", { name: "2 transactions imported" })).toBeVisible();
  const [row] = await query<{ domain: string; country: string; city: string }>(
    `select domain, country, address->>'city' as city from provider where user_id = $1 and name = 'Northstar Coffee'`,
    [userId],
  );
  expect(row).toEqual({ domain: "northstar.example", country: "US", city: "Seattle" });
});
