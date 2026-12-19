import "server-only";
import { randomUUID } from "node:crypto";
import type { Database } from "@/lib/data/db";
import { currentAiState, recordAiFailure, recordAiUsage } from "@/lib/ai/meter";
import { cleanDetails, DETAILS_BATCH, type BrandDetails, type BrandItem } from "@/lib/domain/brandDetails";
import { AGENT_NAME, documentExtractor } from "./documentExtractor";

// D-134: AG-07 suggests details for a list of names, in batches read in parallel. Used by statement imports
// and by "Complete details". null = not answered (the batch failed, or AI is paused), as opposed to blank details.
export async function findBrandDetails(
  db: Database,
  userId: string,
  items: BrandItem[],
  runId: string = randomUUID(),
): Promise<{ details: (BrandDetails | null)[]; stopped: boolean }> {
  if (items.length === 0) return { details: [], stopped: false };
  if ((await currentAiState(db)) === "stopped") return { details: items.map(() => null), stopped: true };
  const batches: BrandItem[][] = [];
  for (let i = 0; i < items.length; i += DETAILS_BATCH) batches.push(items.slice(i, i + DETAILS_BATCH));
  const results = await Promise.all(
    batches.map(async (batch) => {
      try {
        const { details, usage } = await documentExtractor().brandDetails({ items: batch });
        await recordAiUsage(db, {
          userId,
          agent: AGENT_NAME,
          runId,
          message: "brand details",
          usage,
          inputSummary: { kind: "brand_details", names: batch.length },
        });
        return batch.map((item, i) => cleanDetails(details[i]!, item.descriptions));
      } catch (error) {
        console.error("[agents/brandDetails]", error instanceof Error ? error.message : "unknown error");
        await recordAiFailure(db, {
          userId,
          agent: AGENT_NAME,
          runId,
          message: "brand details failed",
          error,
        }).catch(() => undefined);
        return null;
      }
    }),
  );
  return {
    details: results.flatMap((r, b) => r ?? batches[b]!.map(() => null)),
    stopped: false,
  };
}
