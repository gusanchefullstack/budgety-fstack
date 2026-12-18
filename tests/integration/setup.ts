import { config } from "dotenv";

config({ path: ".env.test.local" });
config({ path: ".env.local" });

if (!process.env.DATABASE_URL_TEST) {
  throw new Error("[integration/setup] DATABASE_URL_TEST is required: a Neon branch reserved for tests");
}

// Integration tests never call paid or shared services (D-079).
process.env.INTEGRATIONS_MODE = "fake";
// A throwaway key for sealing the fake Plaid tokens.
process.env.ENCRYPTION_KEY = Buffer.from(Array.from({ length: 32 }, (_, i) => i)).toString("base64");
