import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { Message, MessageParam, ToolUnion } from "@anthropic-ai/sdk/resources/messages";
import type { z } from "zod";
import { isFakeMode } from "@/lib/integrations/mode";
import {
  MAX_SCOUT_SEARCHES,
  offersPageJsonSchema,
  offersPagePrompt,
  offersPageSchema,
  scoutJsonSchema,
  scoutPrompt,
  scoutSchema,
  type RawOffer,
  type ScoutInput,
  type ScoutUsage,
} from "@/lib/domain/offerScout";

export const AGENT_CODE = "AG-06";
const MODEL = "claude-haiku-5-5";
const MAX_TOKENS = 4000;
const MAX_CONTINUATIONS = 3;

// AG-06 (D-122): direct Messages API calls with Anthropic's web search and web fetch tools.
export interface OfferScoutPort {
  findOffersPage(name: string, domain: string | null): Promise<{ url: string | null; usage: ScoutUsage }>;
  scout(input: ScoutInput): Promise<{ offers: RawOffer[]; usage: ScoutUsage }>;
}

function addUsage(total: ScoutUsage, message: Message): void {
  const u = message.usage;
  total.tokensIn += u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
  total.tokensOut += u.output_tokens;
  total.searches += u.server_tool_use?.web_search_requests ?? 0;
}

// One structured answer, continuing a paused server-tool turn a few times. Usage is counted even on failure.
async function ask<T>(
  prompt: string,
  tools: ToolUnion[],
  jsonSchema: Record<string, unknown>,
  schema: z.ZodType<T>,
  usage: ScoutUsage,
): Promise<T> {
  const client = new Anthropic();
  const messages: MessageParam[] = [{ role: "user", content: prompt }];
  for (let turn = 0; turn <= MAX_CONTINUATIONS; turn++) {
    const message = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      output_config: { effort: "low", format: { type: "json_schema", schema: jsonSchema } },
      tools,
      messages,
    });
    addUsage(usage, message);
    if (message.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: message.content });
      continue;
    }
    if (message.stop_reason !== "end_turn") throw new Error(`[offer-scout] stop: ${message.stop_reason}`);
    const text = message.content.filter((block) => block.type === "text").at(-1);
    if (!text || text.type !== "text") throw new Error("[offer-scout] no answer");
    return schema.parse(JSON.parse(text.text));
  }
  throw new Error("[offer-scout] too many continuations");
}

// Thrown errors carry the usage so far, so the meter still counts a failed call.
export class ScoutError extends Error {
  constructor(
    cause: unknown,
    readonly usage: ScoutUsage,
  ) {
    super(cause instanceof Error ? cause.message : String(cause));
  }
}

const anthropicScout: OfferScoutPort = {
  async findOffersPage(name, domain) {
    const usage = { tokensIn: 0, tokensOut: 0, searches: 0 };
    try {
      const tools: ToolUnion[] = [
        { type: "web_search_20260318", name: "web_search", max_uses: 1, allowed_callers: ["direct"] },
      ];
      const answer = await ask(
        offersPagePrompt(name, domain),
        tools,
        offersPageJsonSchema,
        offersPageSchema,
        usage,
      );
      return { url: answer.url, usage };
    } catch (error) {
      throw new ScoutError(error, usage);
    }
  },
  async scout(input) {
    const usage = { tokensIn: 0, tokensOut: 0, searches: 0 };
    try {
      const tools: ToolUnion[] = [
        {
          type: "web_fetch_20260318",
          name: "web_fetch",
          max_uses: input.favorites.length,
          max_content_tokens: 8000,
          allowed_callers: ["direct"],
        },
        {
          type: "web_search_20260318",
          name: "web_search",
          max_uses: MAX_SCOUT_SEARCHES,
          allowed_callers: ["direct"],
        },
      ];
      const answer = await ask(scoutPrompt(input), tools, scoutJsonSchema, scoutSchema, usage);
      return { offers: answer.offers, usage };
    } catch (error) {
      throw new ScoutError(error, usage);
    }
  },
};

// Fake (INTEGRATIONS_MODE=fake, D-079): a page under the provider's domain, and one offer per stored page plus
// one "for you" opportunity when the profile has hobbies. "Failing Co" fails, to test the error path.
const FAKE_USAGE = { tokensIn: 2000, tokensOut: 200, searches: 1 };
export const fakeScout: OfferScoutPort = {
  async findOffersPage(name, domain) {
    if (name === "Failing Co") throw new ScoutError(new Error("[agents/fake] simulated failure"), FAKE_USAGE);
    return { url: domain ? `https://www.${domain}/deals` : null, usage: { ...FAKE_USAGE } };
  },
  async scout(input) {
    const offers: RawOffer[] = input.favorites.map((f) => ({
      provider: f.name,
      title: `${f.name} member savings`,
      summary: `Save 10% on your next visit to ${f.name} with the free member card.`,
      url: f.pageUrl,
      validUntil: null,
    }));
    if (input.hobbies.length > 0)
      offers.push({
        provider: null,
        title: `Free ${input.hobbies[0]} class`,
        summary: "A free intro class at a community center near you.",
        url: "https://example.org/free-class",
        validUntil: null,
      });
    return { offers, usage: { ...FAKE_USAGE, searches: input.hobbies.length > 0 ? 1 : 0 } };
  },
};

export function offerScoutPort(): OfferScoutPort {
  return isFakeMode() ? fakeScout : anthropicScout;
}
