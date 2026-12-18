"use server";

import { requireAppUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { writeAgentLog } from "@/lib/data/usage";
import { refundVoiceMinute, takeVoiceMinute } from "@/lib/data/voice";
import { VOICE_SESSION_SECONDS } from "@/lib/domain/offers";
import { featureOn } from "@/lib/integrations/mode";
import { VoiceCallError, voicePort } from "@/lib/integrations/voice";

export type StartVoiceResult =
  | { kind: "ok"; token: string; minutesLeft: number }
  | { kind: "used_up" }
  | { kind: "error"; message: string };

// AC-06.4 / D-124: a mic session costs one of the month's 15 minutes, charged before the token is issued.
export async function startVoiceAction(): Promise<StartVoiceResult> {
  const { user } = await requireAppUser();
  if (!featureOn("VOICE")) return { kind: "error", message: "Voice input is turned off." };
  const db = getDb();
  const now = new Date();
  const minutesLeft = await takeVoiceMinute(db, now);
  if (minutesLeft === null) return { kind: "used_up" };
  try {
    const token = await voicePort().createToken(VOICE_SESSION_SECONDS);
    return { kind: "ok", token, minutesLeft };
  } catch (error) {
    await refundVoiceMinute(db, now);
    await writeAgentLog(db, {
      userId: user.id,
      agent: "voice",
      runId: crypto.randomUUID(),
      level: "error",
      message:
        error instanceof VoiceCallError ? `token request failed (${error.status})` : "token request failed",
    }).catch(() => undefined);
    return { kind: "error", message: "Voice input isn't available right now. Type your answer instead." };
  }
}
