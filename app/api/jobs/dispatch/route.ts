import { handleSchedule } from "@vercel/schedules";
import { getDb } from "@/lib/data/db";
import { runDispatch } from "@/lib/jobs/dispatch";

// C-08 daily dispatcher (D-119): a private Vercel Schedules function. handleSchedule answers 400 to anything
// that isn't a scheduler run, so the route does nothing for a browser or a guessed URL.
export const maxDuration = 300;

export const POST = handleSchedule(async (metadata) => {
  const summary = await runDispatch(getDb(), metadata.scheduledAt);
  console.info("[jobs/dispatch]", metadata.executionId, JSON.stringify(summary));
});
