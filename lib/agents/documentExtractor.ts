import "server-only";
import { Client } from "eve/client";
import { z } from "zod";
import { isFakeMode, requireEnv } from "@/lib/integrations/mode";

export const AGENT_NAME = "document-extractor";

export type AgentUsage = { tokensIn: number; tokensOut: number };

// What the model returns for a receipt (AC-17.1); lib/domain/receipts.ts cleans it before use.
export const receiptSchema = z.object({
  merchant: z.string().max(200).nullable(),
  date: z.string().max(20).nullable().describe("YYYY-MM-DD"),
  total: z.string().max(30).nullable().describe("Plain decimal with a dot, e.g. 23.75"),
  currency: z.string().max(3).nullable().describe("ISO 4217 code"),
});
export type RawReceipt = z.infer<typeof receiptSchema>;

export interface DocumentExtractorPort {
  readReceipt(input: {
    image: Uint8Array;
    mediaType: string;
  }): Promise<{ receipt: RawReceipt; usage: AgentUsage }>;
}

// Same-domain service call, signed with the service token (as AG-08).
function eveClient(): Client {
  return new Client({
    baseUrl: `${requireEnv("APP_URL")}/eve/${AGENT_NAME}`,
    auth: { bearer: requireEnv("EVE_SERVICE_TOKEN") },
    redirect: "error",
  });
}

const eveExtractor: DocumentExtractorPort = {
  async readReceipt({ image, mediaType }) {
    const { session } = await eveClient().sessions.create();
    const response = await session.send<RawReceipt>(
      [
        { type: "text", text: "[Read this receipt: merchant, date, total paid and currency.]" },
        { type: "file", mediaType, filename: "receipt", data: image },
      ],
      { outputSchema: receiptSchema },
    );
    const usage: AgentUsage = { tokensIn: 0, tokensOut: 0 };
    let data: RawReceipt | undefined;
    for await (const event of response.stream()) {
      if (event.type === "usage.recorded") {
        usage.tokensIn += event.data.usage.inputTokens;
        usage.tokensOut += event.data.usage.outputTokens;
      }
      if (event.type === "content.completed" && event.data.kind === "result")
        data = event.data.value as RawReceipt;
    }
    const result = await response.result();
    if (result.status === "failed") throw new Error(`[agents/${AGENT_NAME}] ${result.error.message}`);
    const parsed = receiptSchema.safeParse(data ?? result.data);
    if (!parsed.success) throw new Error(`[agents/${AGENT_NAME}] invalid structured output`);
    return { receipt: parsed.data, usage };
  },
};

// Tests (D-079): no model. A test image may carry "RECEIPT:{json}" after its image data to choose the
// fields; "[unreadable]" returns nothing readable; "[simulate-failure]" throws. Otherwise a sample.
export const FAKE_RECEIPT: RawReceipt = {
  merchant: "Corner Bakery",
  date: "2027-03-14",
  total: "23.75",
  currency: "USD",
};
const EMPTY: RawReceipt = { merchant: null, date: null, total: null, currency: null };

const fakeExtractor: DocumentExtractorPort = {
  async readReceipt({ image }) {
    const text = Buffer.from(image).toString("latin1");
    if (text.includes("[simulate-failure]")) throw new Error("[agents/fake] simulated failure");
    const usage = { tokensIn: 0, tokensOut: 0 };
    if (text.includes("[unreadable]")) return { receipt: EMPTY, usage };
    const marker = text.indexOf("RECEIPT:");
    if (marker >= 0) {
      const json = text.slice(marker + "RECEIPT:".length).split("\n")[0] ?? "";
      const parsed = receiptSchema.safeParse(JSON.parse(json));
      if (parsed.success) return { receipt: parsed.data, usage };
    }
    return { receipt: FAKE_RECEIPT, usage };
  },
};

export function documentExtractor(): DocumentExtractorPort {
  return isFakeMode() ? fakeExtractor : eveExtractor;
}
