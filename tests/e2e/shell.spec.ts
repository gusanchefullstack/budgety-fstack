import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { setOnboardingStep } from "./support/db";
import { logInViaUi, signUpViaApi } from "./support/users";

const TOP = ["Dashboard", "Analyzer", "Forecast", "Advisor"];
const SIDE = ["Budgets", "Transactions", "Accounts", "Payors", "Providers", "Reports"];
// D-139: every menu option has an icon, hidden from screen readers because the label already says it.
const ICON = "svg[aria-hidden=true]";

test.describe("F-03 App shell and navigation", () => {
  test("AC-03.1 / AC-03.2 top bar and sidebar show their items in order", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "desktop layout");
    const user = await signUpViaApi(page, "shell");
    await setOnboardingStep(user.email, "done");
    await page.goto("/dashboard");

    const header = page.getByRole("banner");
    await expect(header.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveText(TOP);
    const order = await header.evaluate((el, labels) => {
      const links = [...el.querySelectorAll("a")];
      const nodes = [
        ...labels.map((label) => links.find((a) => a.textContent === label) ?? null),
        el.querySelector("[data-testid=theme-toggle]"),
        el.querySelector("[aria-label='Open account menu']"),
      ];
      return nodes.every((node, i) => {
        const previous = i === 0 ? null : nodes[i - 1];
        if (!node) return false;
        return (
          !previous || Boolean(previous.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)
        );
      });
    }, TOP);
    expect(order).toBe(true);

    const sidebar = page.getByRole("complementary");
    await expect(sidebar.getByRole("navigation", { name: "Sections" }).getByRole("link")).toHaveText(SIDE);
    await expect(page.getByRole("navigation").getByRole("link").locator(ICON)).toHaveCount(
      TOP.length + SIDE.length,
    );
    // The top bar still fits at the narrowest width that shows it.
    await page.setViewportSize({ width: 768, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(header.getByRole("button", { name: "Open account menu" })).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 1280, height: 720 });
    const logout = sidebar.getByRole("button", { name: "Logout" });
    await expect(logout).toBeVisible();
    const sidebarBox = await sidebar.boundingBox();
    const logoutBox = await logout.boundingBox();
    expect(logoutBox!.y).toBeGreaterThan(sidebarBox!.y + sidebarBox!.height / 2);

    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });

  test("AC-03.3 the avatar menu shows Edit profile, Settings and Logout", async ({ page }) => {
    await signUpViaApi(page, "avatar");
    await page.getByRole("button", { name: "Open account menu" }).click();
    await expect(page.getByRole("menuitem")).toHaveText(["Edit profile", "Settings", "Logout"]);
    await expect(page.getByRole("menuitem").locator(ICON)).toHaveCount(3);
    await page.getByRole("menuitem", { name: "Settings" }).click();
    await expect(page).toHaveURL(/\/settings$/);
  });

  test("AC-03.4 the current section is marked active", async ({ page }, testInfo) => {
    await signUpViaApi(page, "active");
    await page.goto("/budgets");
    if (testInfo.project.name === "mobile") {
      await page.getByRole("button", { name: "Open menu" }).click();
      await expect(page.getByRole("dialog").getByRole("link", { name: "Budgets" })).toHaveAttribute(
        "aria-current",
        "page",
      );
      await expect(page.getByRole("dialog").getByRole("link", { name: "Dashboard" })).not.toHaveAttribute(
        "aria-current",
      );
      return;
    }
    await expect(page.getByRole("complementary").getByRole("link", { name: "Budgets" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await page.getByRole("banner").getByRole("link", { name: "Analyzer" }).click();
    await expect(page.getByRole("banner").getByRole("link", { name: "Analyzer" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByRole("complementary").getByRole("link", { name: "Budgets" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  test("AC-03.5 an unauthenticated app request goes to log in with returnTo, and login returns there", async ({
    page,
    context,
  }) => {
    const user = await signUpViaApi(page, "returnto");
    await setOnboardingStep(user.email, "done");
    await context.clearCookies();
    await page.goto("/budgets?view=active");
    await expect(page).toHaveURL(/\/login\?returnTo=%2Fbudgets%3Fview%3Dactive$/);
    await logInViaUi(page, user);
    await expect(page).toHaveURL(/\/budgets\?view=active$/);
  });

  test("the mobile menu lists every section", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "mobile layout");
    await signUpViaApi(page, "mobilenav");
    await page.getByRole("button", { name: "Open menu" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("link")).toHaveText([...TOP, ...SIDE]);
    await expect(dialog.getByRole("link").locator(ICON)).toHaveCount(TOP.length + SIDE.length);
    await expect(dialog.getByRole("button", { name: "Logout" })).toBeVisible();
  });
});
