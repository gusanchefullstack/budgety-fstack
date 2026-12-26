import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { onboardedUser } from "./support/users";

test.describe("F-01 Public homepage", () => {
  test("AC-01.1 renders hero, How it works, Features and footer with the Logo.dev credit, without auth", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1, name: "Budgety" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "How it works" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Features" })).toBeVisible();
    await expect(page.getByTestId("site-footer")).toContainText("Logos by Logo.dev");
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });

  test("AC-01.2 Get started opens sign up and Log in opens log in", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("main").getByRole("link", { name: "Get started" }).click();
    await expect(page).toHaveURL(/\/signup$/);
    await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
    await page.goto("/");
    await page.getByRole("main").getByRole("link", { name: "Log in" }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
  });

  test("AC-01.1 the demo thumbnail plays the captioned video in place, without auth", async ({
    page,
    request,
  }) => {
    for (const [path, type] of [
      ["/demo/budgety-demo.mp4", "video/mp4"],
      ["/demo/budgety-demo.vtt", "text/vtt"],
    ] as const) {
      const response = await request.head(path, { maxRedirects: 0 });
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toContain(type);
    }
    await page.goto("/");
    await expect(page.locator("video")).toHaveCount(0);
    await page.getByRole("button", { name: /Watch the demo/ }).click();
    const video = page.locator("video");
    await expect(video).toBeFocused();
    await expect(video.locator('track[kind="captions"]')).toHaveAttribute("src", "/demo/budgety-demo.vtt");
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });

  test("AC-01.3 an authenticated user who opens / is redirected to /dashboard", async ({ page }) => {
    await onboardedUser(page, "home");
    await page.goto("/");
    await expect(page).toHaveURL(/\/dashboard$/);
  });
});
