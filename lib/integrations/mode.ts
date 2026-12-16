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
