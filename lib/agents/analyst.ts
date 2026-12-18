import "server-only";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/messages";
import { isFakeMode } from "@/lib/integrations/mode";
import { assertUnderTokenTier } from "@/lib/domain/aiBudget";
import type { AgentKind } from "@/lib/domain/agentViews";
import type { AdviceFigures, AnalysisFigures, AnalysisText, ForecastFigures } from "@/lib/domain/analysis";
import { askAgent, type AgentUsage } from "./eveAsk";
import { ANALYST_INSTRUCTIONS } from "./prompts/analyst";

export const ANALYST_AGENT = "analyst";
export const ANALYST_MODEL = "claude-haiku-5-5";
export const AGENT_CODES: Record<AgentKind, "AG-03" | "AG-04" | "AG-05"> = {
  analyzer: "AG-03",
  forecast: "AG-04",
  advisor: "AG-05",
};

const text = (max: number) => z.string().max(max);
export const analysisTextSchema = z.object({
  summary: text(800),
  findings: z.array(z.object({ id: text(80), text: text(400) })).max(12),
  insights: z.array(z.object({ text: text(400) })).max(6),
});
export const forecastTextSchema = z.object({ method: text(1200) });
export const adviceTextSchema = z.object({
  actions: z.array(z.object({ id: text(80), title: text(120), detail: text(500) })).max(8),
});

export type AnalystFigures = {
  analyzer: AnalysisFigures;
  forecast: ForecastFigures;
  advisor: AdviceFigures;
};
export type AnalystText = {
  analyzer: AnalysisText;
  forecast: z.infer<typeof forecastTextSchema>;
  advisor: z.infer<typeof adviceTextSchema>;
};

const schemas = { analyzer: analysisTextSchema, forecast: forecastTextSchema, advisor: adviceTextSchema };
const tasks: Record<AgentKind, string> = { analyzer: "analysis", forecast: "forecast", advisor: "advice" };

// What the model sees: the task line and the figures, trimmed to what it needs to write (no ids it can't use).
// The model quotes amounts as given, so "5000.0000" becomes "5000" and "62.50" stays "62.50".
function plainDecimals(_key: string, value: unknown): unknown {
  if (typeof value !== "string" || !/^-?\d+\.\d+$/.test(value)) return value;
  const [whole, fraction] = value.split(".") as [string, string];
  const trimmed = fraction.replace(/0+$/, "");
  return trimmed.length === 0 ? whole : `${whole}.${trimmed.padEnd(2, "0")}`;
}

export function analystPrompt<K extends AgentKind>(kind: K, figures: AnalystFigures[K]): string {
  const prompt = `[Task: ${tasks[kind]}]\n${JSON.stringify(figures, plainDecimals)}`;
  assertUnderTokenTier(prompt);
  return prompt;
}

// Weekly runs: the same instructions and schema, as one Message Batch request (architecture § 5.2, R-01).
export function analystBatchParams<K extends AgentKind>(
  kind: K,
  figures: AnalystFigures[K],
): MessageCreateParamsNonStreaming {
  const { type, schema } = zodOutputFormat(schemas[kind]) as {
    type: "json_schema";
    schema: Record<string, unknown>;
  };
  return {
    model: ANALYST_MODEL,
    max_tokens: 4000,
    system: ANALYST_INSTRUCTIONS,
    messages: [{ role: "user", content: analystPrompt(kind, figures) }],
    output_config: { effort: "low", format: { type, schema } },
  };
}

export function parseAnalystText<K extends AgentKind>(kind: K, raw: string): AnalystText[K] {
  const parsed = schemas[kind].safeParse(JSON.parse(raw));
  if (!parsed.success) throw new Error(`[agents/${ANALYST_AGENT}] invalid ${kind} output`);
  return parsed.data as AnalystText[K];
}

export interface AnalystPort {
  write<K extends AgentKind>(
    kind: K,
    figures: AnalystFigures[K],
  ): Promise<{ text: AnalystText[K]; usage: AgentUsage }>;
}

const eveAnalyst: AnalystPort = {
  async write(kind, figures) {
    const schema = schemas[kind] as unknown as z.ZodType<AnalystText[typeof kind]>;
    const { data, usage } = await askAgent(ANALYST_AGENT, analystPrompt(kind, figures), schema);
    return { text: data as AnalystText[typeof kind], usage };
  },
};

// Fixed wording built from the figures, for tests and local e2e (INTEGRATIONS_MODE=fake). FAKE_ANALYST_FAIL
// makes it throw, to test the failure path.
export function fakeAnalystText<K extends AgentKind>(kind: K, figures: AnalystFigures[K]): AnalystText[K] {
  if (kind === "analyzer") {
    const f = figures as AnalysisFigures;
    return {
      summary: `Test summary: ${f.warnings.length} warnings, ${Math.round(f.elapsedShare * 100)}% of the period gone.`,
      findings: f.warnings.map((w) => ({ id: w.id, text: `Test note for ${w.item ?? w.category}.` })),
      insights: [{ text: "Test insight." }],
    } as AnalystText[K];
  }
  if (kind === "forecast")
    return { method: "Test method: past periods real, future periods planned × pace." } as AnalystText[K];
  const a = figures as AdviceFigures;
  return {
    actions: a.candidates.map((c) => ({
      id: c.id,
      title: `Test action for ${c.item ?? c.category}`,
      detail: "Test detail.",
    })),
  } as AnalystText[K];
}

const fakeAnalyst: AnalystPort = {
  async write(kind, figures) {
    if (process.env.FAKE_ANALYST_FAIL === "1") throw new Error("[agents/analyst] fake failure");
    return { text: fakeAnalystText(kind, figures), usage: { tokensIn: 1200, tokensOut: 200 } };
  },
};

export function analystAgent(): AnalystPort {
  return isFakeMode() ? fakeAnalyst : eveAnalyst;
}
