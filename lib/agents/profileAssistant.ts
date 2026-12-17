import "server-only";
import { randomUUID } from "node:crypto";
import { Client } from "eve/client";
import { z } from "zod";
import { isFakeMode, requireEnv } from "@/lib/integrations/mode";
import type { AssistantTopic } from "@/lib/domain/assistant";

export const AGENT_NAME = "profile-assistant";

export type AgentUsage = { tokensIn: number; tokensOut: number };
export type ExtractedInsight = z.infer<typeof insightSchema>;

const followUpSchema = z.object({
  followUp: z
    .string()
    .max(300)
    .nullable()
    .describe("One short question, or null when the answer is complete"),
});

export const insightSchema = z.object({
  family: z.array(z.string().max(120)).max(20).describe("People in the household or who depend on the user"),
  hobbies: z.array(z.string().max(120)).max(20),
  routines: z.object({
    weekday: z.array(z.string().max(120)).max(20),
    weekend: z.array(z.string().max(120)).max(20),
  }),
});

export type FollowUpResult = { sessionId: string; question: string | null; usage: AgentUsage };
export type ExtractResult = { sessionId: string; insight: ExtractedInsight; usage: AgentUsage };

export interface ProfileAssistantPort {
  followUp(input: {
    sessionId: string | null;
    topic: AssistantTopic;
    answer: string;
  }): Promise<FollowUpResult>;
  extract(input: { sessionId: string | null; transcript: string }): Promise<ExtractResult>;
}

// The agent and the app share a domain: requests stay on this server, signed with the service token.
function eveClient(): Client {
  const origin = requireEnv("APP_URL");
  return new Client({
    baseUrl: `${origin}/eve/${AGENT_NAME}`,
    auth: { bearer: requireEnv("EVE_SERVICE_TOKEN") },
    redirect: "error",
  });
}

type SendResult<T> = { sessionId: string; data: T; usage: AgentUsage };

async function send<T>(
  sessionId: string | null,
  message: string,
  schema: z.ZodType<T>,
): Promise<SendResult<T>> {
  const client = eveClient();
  const session = sessionId ? client.sessions.attach(sessionId) : (await client.sessions.create()).session;
  const response = await session.send<T>(message, { outputSchema: schema });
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
  if (result.status === "failed") throw new Error(`[agents/${AGENT_NAME}] ${result.error.message}`);
  const parsed = schema.safeParse(data ?? result.data);
  if (!parsed.success) throw new Error(`[agents/${AGENT_NAME}] invalid structured output`);
  return { sessionId: result.sessionId, data: parsed.data, usage };
}

const eveAssistant: ProfileAssistantPort = {
  async followUp({ sessionId, topic, answer }) {
    const message = `[Topic: ${topic}. Decide whether one follow-up question is needed about this topic. Return followUp: null if not.]\n${answer}`;
    const { sessionId: id, data, usage } = await send(sessionId, message, followUpSchema);
    const question = data.followUp?.trim() ? data.followUp.trim() : null;
    return { sessionId: id, question, usage };
  },
  async extract({ sessionId, transcript }) {
    const message = `[Extract the household, hobbies and weekday/weekend routines from this conversation.]\n${transcript}`;
    const { sessionId: id, data, usage } = await send(sessionId, message, insightSchema);
    return { sessionId: id, insight: data, usage };
  },
};

// Deterministic stand-in for tests (no model, no cost). "[simulate-failure]" exercises AC-06.5.
export const FAKE_FAILURE_TRIGGER = "[simulate-failure]";

function fakeLines(text: string): string[] {
  return text
    .split(/[.;\n]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !/^(no|nope|that's all|thats all|none)\b/i.test(part));
}

const fakeAssistant: ProfileAssistantPort = {
  async followUp({ sessionId, topic, answer }) {
    if (answer.includes(FAKE_FAILURE_TRIGGER)) throw new Error("[agents/fake] simulated failure");
    const question = topic === "family" ? "Anyone else who depends on you, like parents or pets?" : null;
    return { sessionId: sessionId ?? `fake_${randomUUID()}`, question, usage: { tokensIn: 0, tokensOut: 0 } };
  },
  async extract({ sessionId, transcript }) {
    const answers = (topic: string): string[] =>
      transcript
        .split("\n")
        .filter((line) => line.startsWith(`User[${topic}]: `))
        .flatMap((line) => fakeLines(line.slice(`User[${topic}]: `.length)));
    const routines = answers("routines");
    return {
      sessionId: sessionId ?? `fake_${randomUUID()}`,
      insight: {
        family: answers("family"),
        hobbies: answers("hobbies"),
        routines: {
          weekday: routines.filter((line) => !/weekend/i.test(line)),
          weekend: routines.filter((line) => /weekend/i.test(line)),
        },
      },
      usage: { tokensIn: 0, tokensOut: 0 },
    };
  },
};

export function profileAssistant(): ProfileAssistantPort {
  return isFakeMode() ? fakeAssistant : eveAssistant;
}
