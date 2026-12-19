export const appOrigin = new URL(
  process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${process.env.PORT ?? 3100}`,
).origin;

// Tests that seed or read the test database (Neon ci branch) can't run against production, which uses its own
// database; locally, in CI and on previews they can.
export const usesTestDatabase = !/^https:\/\/budgety\.gustavosanchez\.dev$/.test(appOrigin);
