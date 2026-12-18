import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/messages";
import { isFakeMode } from "@/lib/integrations/mode";
import type { AgentKind } from "@/lib/domain/agentViews";
import type { AgentUsage } from "./eveAsk";
import { fakeAnalystText, type AnalystFigures } from "./analyst";

export type BatchRequest = { customId: string; params: MessageCreateParamsNonStreaming };
export type BatchResult = { customId: string } & (
  { ok: true; text: string; usage: AgentUsage } | { ok: false; error: string; usage: AgentUsage }
);

// The weekly runs (architecture § 5.2, R-01): one Message Batch a day, collected by the next daily run.
export interface BatchPort {
  submit(requests: BatchRequest[]): Promise<string>;
  ended(id: string): Promise<boolean>;
  results(id: string): Promise<BatchResult[]>;
}

const anthropicBatch: BatchPort = {
  async submit(requests) {
    const batch = await new Anthropic().messages.batches.create({
      requests: requests.map((r) => ({ custom_id: r.customId, params: r.params })),
    });
    return batch.id;
  },
  async ended(id) {
    return (await new Anthropic().messages.batches.retrieve(id)).processing_status === "ended";
  },
  async results(id) {
    const out: BatchResult[] = [];
    for await (const entry of await new Anthropic().messages.batches.results(id)) {
      const result = entry.result;
      if (result.type !== "succeeded") {
        out.push({
          customId: entry.custom_id,
          ok: false,
          error: result.type,
          usage: { tokensIn: 0, tokensOut: 0 },
        });
        continue;
      }
      const message = result.message;
      const usage = { tokensIn: message.usage.input_tokens, tokensOut: message.usage.output_tokens };
      const text = message.content.find((block) => block.type === "text");
      // Haiku 5.5 has no server-side refusal fallback: a refusal or a cut-off answer is a failed item.
      if (message.stop_reason !== "end_turn" || !text || text.type !== "text")
        out.push({ customId: entry.custom_id, ok: false, error: `stop: ${message.stop_reason}`, usage });
      else out.push({ customId: entry.custom_id, ok: true, text: text.text, usage });
    }
    return out;
  },
};

// Fake (INTEGRATIONS_MODE=fake): keeps the requests in memory and answers with the fake analyst's wording.
const fakeBatches = new Map<string, BatchRequest[]>();
const taskKinds: Record<string, AgentKind> = {
  analysis: "analyzer",
  forecast: "forecast",
  advice: "advisor",
};

const fakeBatch: BatchPort = {
  async submit(requests) {
    const id = `msgbatch_fake_${fakeBatches.size + 1}_${Date.now()}`;
    fakeBatches.set(id, requests);
    return id;
  },
  async ended(id) {
    return process.env.FAKE_BATCH_PENDING !== "1" && fakeBatches.has(id);
  },
  async results(id) {
    return (fakeBatches.get(id) ?? []).map((r) => {
      const content = r.params.messages[0]!.content as string;
      const [, task, json] = content.match(/^\[Task: (\w+)\]\n([\s\S]*)$/) ?? [];
      const kind = taskKinds[task ?? ""]!;
      const text = fakeAnalystText(kind, JSON.parse(json!) as AnalystFigures[typeof kind]);
      return {
        customId: r.customId,
        ok: true,
        text: JSON.stringify(text),
        usage: { tokensIn: 1200, tokensOut: 200 },
      };
    });
  },
};

export function batchPort(): BatchPort {
  return isFakeMode() ? fakeBatch : anthropicBatch;
}
