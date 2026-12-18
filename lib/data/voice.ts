import "server-only";
import { sql } from "drizzle-orm";
import { usageCounter } from "@/db/schema";
import type { Database } from "@/lib/data/db";
import { addToAppCounter, getAppCounter } from "@/lib/data/usage";
import { VOICE_MINUTES_PER_MONTH, type VoiceState } from "@/lib/domain/offers";
import { featureOn, isFakeMode } from "@/lib/integrations/mode";
import { FAKE_TRANSCRIPT } from "@/lib/integrations/voice";

// AC-06.4 / D-124: one app-wide counter per calendar month (UTC), charged a minute per mic session.
export function voiceKey(now: Date): string {
  return `voice_minutes:${now.toISOString().slice(0, 7)}`;
}

export async function voiceState(db: Database, now: Date): Promise<VoiceState> {
  const used = Number(await getAppCounter(db, voiceKey(now)));
  const minutesLeft = Math.max(0, VOICE_MINUTES_PER_MONTH - used);
  return { available: minutesLeft > 0, minutesLeft };
}

// One statement both checks and takes the minute, so two quick clicks can't both take the 15th.
// Returns the minutes left after this one, or null when the month's minutes are used up.
export async function takeVoiceMinute(db: Database, now: Date): Promise<number | null> {
  const rows = await db
    .insert(usageCounter)
    .values({ userId: null, key: voiceKey(now), value: 1 })
    .onConflictDoUpdate({
      target: [usageCounter.userId, usageCounter.key],
      set: { value: sql`${usageCounter.value} + 1` },
      setWhere: sql`${usageCounter.value} < ${VOICE_MINUTES_PER_MONTH}`,
    })
    .returning({ value: usageCounter.value });
  const used = rows[0]?.value;
  return used === undefined ? null : VOICE_MINUTES_PER_MONTH - Number(used);
}

// The token request failed, so no session started: give the minute back.
export async function refundVoiceMinute(db: Database, now: Date): Promise<void> {
  await addToAppCounter(db, voiceKey(now), -1);
}

// What the assistant pages pass to the chat: nothing while voice is off.
export async function assistantVoice(
  db: Database,
): Promise<{ voice: VoiceState | null; fakeTranscript: string | null }> {
  if (!featureOn("VOICE")) return { voice: null, fakeTranscript: null };
  return { voice: await voiceState(db, new Date()), fakeTranscript: isFakeMode() ? FAKE_TRANSCRIPT : null };
}
