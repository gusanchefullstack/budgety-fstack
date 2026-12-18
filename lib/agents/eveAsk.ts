import "server-only";
import { Client } from "eve/client";
import type { z } from "zod";
import { requireEnv } from "@/lib/integrations/mode";
import { assertUnderTokenTier } from "@/lib/domain/aiBudget";

export type AgentUsage = { tokensIn: number; tokensOut: number };

// One structured request to an eve agent on the same domain, signed with the service token (as AG-07/08).
// The prompt is text the app built; the reply is validated against `schema` before anything uses it.
export async function askAgent<T>(
  agent: string,
  text: string,
  schema: z.ZodType<T>,
): Promise<{ data: T; usage: AgentUsage }> {
  assertUnderTokenTier(text);
  const client = new Client({
    baseUrl: `${requireEnv("APP_URL")}/eve/${agent}`,
    auth: { bearer: requireEnv("EVE_SERVICE_TOKEN") },
    redirect: "error",
  });
  const { session } = await client.sessions.create();
  const response = await session.send<T>([{ type: "text", text }], { outputSchema: schema });
  const usage: AgentUsage = { tokensIn: 0, tokensOut: 0 };
  let data: T | undefined;
  for await (const event of response.stream()) {
    if (event.type === "usage.recorded") {
      usage.tokensIn += event.data.usage.inputTokens;
      usage.tokensOut += event.data.usage.outputTokens;
    }
    if (event.type === "content.completed" && event.data.kind === "result") data = event.data.value as T;
  }
  const result = await response.result();
  if (result.status === "failed") throw new Error(`[agents/${agent}] ${result.error.message}`);
  const parsed = schema.safeParse(data ?? result.data);
  if (!parsed.success) throw new Error(`[agents/${agent}] invalid structured output`);
  return { data: parsed.data, usage };
}
