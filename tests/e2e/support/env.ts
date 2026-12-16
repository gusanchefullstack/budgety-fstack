export const appOrigin = new URL(
  process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${process.env.PORT ?? 3100}`,
).origin;
