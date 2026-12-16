import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { setOnboardingStep } from "./db";
import { appOrigin } from "./env";

export const TEST_PASSWORD = "Budgety#2027ok";

export type TestUser = { email: string; password: string };

// Resend test inbox: auth emails (password reset) go through real SMTP, and resend.dev addresses never bounce.
export function uniqueEmail(label: string): string {
  return `delivered+e2e-${label}-${randomUUID().slice(0, 8)}@resend.dev`;
}

// Creates the user through the app's auth route (same path as the UI) and leaves the page signed in.
export async function signUpViaApi(page: Page, label: string): Promise<TestUser> {
  const user = { email: uniqueEmail(label), password: TEST_PASSWORD };
  // The ci auth instance rate-limits per IP (~16 sign-ups per window); wait out 429s instead of failing.
  for (let attempt = 0; ; attempt += 1) {
    const response = await page.request.post("/api/auth/sign-up/email", {
      data: { email: user.email, password: user.password, name: label },
      headers: { origin: appOrigin },
    });
    if (response.status() !== 429 || attempt >= 8) {
      expect(response.ok(), `sign-up failed: ${response.status()}`).toBe(true);
      break;
    }
    const retryAfter = Number(response.headers()["x-retry-after"] ?? "2");
    await page.waitForTimeout((retryAfter + 1) * 1000 + Math.random() * 1000);
  }
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/dashboard$/);
  return user;
}

export async function onboardedUser(page: Page, label: string): Promise<TestUser> {
  const user = await signUpViaApi(page, label);
  await setOnboardingStep(user.email, "done");
  return user;
}

export async function logInViaUi(page: Page, user: TestUser): Promise<void> {
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill(user.password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
}
