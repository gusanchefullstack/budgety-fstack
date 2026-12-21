import { z } from "zod";

// Whitelist of every product event and its allowed properties (AC-27.1). `.strict()` rejects any other key,
// so amounts, names and free text can't reach PostHog by accident (AC-27.2).
const authMethod = z.enum(["email", "google"]);

export const eventSchemas = {
  signed_up: z.object({ method: authMethod }).strict(),
  logged_in: z.object({ method: authMethod }).strict(),
  onboarding_step_completed: z
    .object({
      step: z.enum(["contact", "assistant", "import", "accounts", "payors", "providers", "budget"]),
      skipped: z.boolean().optional(),
    })
    .strict(),
  entity_created: z.object({ type: z.enum(["account", "payor", "provider"]) }).strict(),
  budget_created: z.object({ mode: z.enum(["manual", "assisted", "automatic"]) }).strict(),
  transaction_created: z.object({ source: z.enum(["manual", "receipt", "statement", "plaid"]) }).strict(),
  import_completed: z
    .object({ source: z.enum(["statement", "plaid"]), format: z.enum(["csv", "xlsx", "pdf", "plaid"]) })
    .strict(),
  report_exported: z.object({ report: z.enum(["R1", "R2", "R3", "R4", "R5", "R6", "R7"]) }).strict(),
  agent_run: z
    .object({
      agent: z.enum(["AG-01", "AG-02", "AG-03", "AG-04", "AG-05", "AG-06", "AG-07", "AG-08"]),
      trigger: z.enum(["on_demand", "scheduled"]),
    })
    .strict(),
  account_deleted: z.object({}).strict(),
  // P9: counts only, never offer, bank or spoken text.
  offers_found: z.object({ count: z.number().int().min(0).max(100) }).strict(),
  digest_sent: z.object({}).strict(),
  bank_connected: z.object({}).strict(),
  voice_used: z.object({}).strict(),
} as const;

export type EventName = keyof typeof eventSchemas;
export type EventProperties<Name extends EventName> = z.infer<(typeof eventSchemas)[Name]>;

export function validateEventProperties<Name extends EventName>(
  name: Name,
  properties: EventProperties<Name>,
): EventProperties<Name> | null {
  const result = eventSchemas[name].safeParse(properties);
  if (!result.success) {
    console.error(`[analytics/validateEventProperties] dropped ${name}: properties outside the whitelist`);
    return null;
  }
  return properties;
}

export function analyticsEnvironment(): string {
  return (
    process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "development"
  );
}
