import "server-only";

// Tests (local e2e and CI) run with INTEGRATIONS_MODE=fake: no paid API, no shared Blob store, no real email.
export function isFakeMode(): boolean {
  return process.env.INTEGRATIONS_MODE === "fake";
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`[integrations] ${name} is not set`);
  return value;
}

// P9 integrations ship dark until their flag is "true" (or "1") for the environment.
export function featureOn(name: "OFFERS" | "PLAID" | "VOICE"): boolean {
  const value = process.env[`FEATURE_${name}`]?.trim().toLowerCase();
  return value === "true" || value === "1";
}
