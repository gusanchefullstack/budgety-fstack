import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";
import { config as loadEnv } from "dotenv";

// e2e always runs against the Neon "ci" branch: never the dev or prod database or auth instance.
loadEnv({ path: ".env.test.local", quiet: true });

const externalBaseUrl = process.env.PLAYWRIGHT_BASE_URL;
const port = Number(process.env.PORT ?? 3100);
const baseURL = externalBaseUrl ?? `http://localhost:${port}`;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`[playwright.config] ${name} is required for local e2e (see .env.example)`);
  return value;
}

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  // Auth rate limits are per IP, so a small worker count keeps the suite under the ci instance limit.
  workers: 2,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
    // D-131: deployed previews sit behind Vercel Authentication; the automation bypass secret lets the suite in.
    // Only for *.vercel.app previews: these headers go on every request, and Vercel Blob's CORS refuses them,
    // so sending them to production (public) would break statement uploads in the test only.
    extraHTTPHeaders:
      externalBaseUrl &&
      /\.vercel\.app$/.test(new URL(baseURL).hostname) &&
      process.env.VERCEL_AUTOMATION_BYPASS_SECRET
        ? {
            "x-vercel-protection-bypass": process.env.VERCEL_AUTOMATION_BYPASS_SECRET,
            "x-vercel-set-bypass-cookie": "true",
          }
        : undefined,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: externalBaseUrl
    ? undefined
    : {
        // eve agents need their own production build before `next start` can run them (eve/next).
        command: `pnpm build:agents && pnpm build && pnpm start --port ${port}`,
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 300000,
        env: {
          DATABASE_URL: requireEnv("DATABASE_URL_TEST"),
          NEON_AUTH_BASE_URL: requireEnv("NEON_AUTH_BASE_URL_TEST"),
          NEON_AUTH_COOKIE_SECRET: process.env.E2E_COOKIE_SECRET ?? randomBytes(32).toString("base64"),
          APP_URL: baseURL,
          NEXT_PUBLIC_POSTHOG_KEY: "",
          NEXT_PUBLIC_POSTHOG_HOST: "",
          // Every paid or shared service runs as a deterministic fake (D-079): no Claude, Maps, Blob or email.
          INTEGRATIONS_MODE: "fake",
          ANTHROPIC_API_KEY: "",
          AI_MONTHLY_CAP_USD: "10",
          GOOGLE_MAPS_SERVER_KEY: "",
          NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY: "",
          BLOB_READ_WRITE_TOKEN: "",
          RESEND_API_KEY: "",
          POSTHOG_PERSONAL_API_KEY: "",
          // A dummy publishable token: logo URLs are built, and the tests intercept img.logo.dev.
          NEXT_PUBLIC_LOGO_DEV_TOKEN: "pk_e2e_fake",
          EVE_SERVICE_TOKEN: randomBytes(32).toString("base64"),
          // P9 (D-079): the fake Plaid bank; a throwaway key seals its tokens.
          FEATURE_PLAID: "1",
          FEATURE_VOICE: "1",
          PLAID_CLIENT_ID: "",
          PLAID_SECRET: "",
          ENCRYPTION_KEY: randomBytes(32).toString("base64"),
        },
      },
});
