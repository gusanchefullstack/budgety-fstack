import "server-only";
import { isFakeMode, requireEnv } from "@/lib/integrations/mode";

// AC-06.4 / D-120: ElevenLabs realtime speech-to-text. The server mints a single-use token (it expires in 15
// minutes and works once); the browser streams the microphone with it. No audio passes through or is stored here.
export interface VoicePort {
  createToken(maxSeconds: number): Promise<string>;
}

export class VoiceCallError extends Error {
  constructor(readonly status: number) {
    super(`[voice] token request failed (${status})`);
  }
}

const TOKEN_URL = "https://api.elevenlabs.io/v1/single-use-token/realtime_scribe";

export const realVoice: VoicePort = {
  async createToken(maxSeconds) {
    const response = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "xi-api-key": requireEnv("ELEVENLABS_API_KEY"), "content-type": "application/json" },
      // D-124: asked for, but a live check (2026-12-18) saw idle sessions stay open past it, so the mic button's
      // own 60 s stop is what limits a session.
      body: JSON.stringify({ max_session_duration_seconds: maxSeconds }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new VoiceCallError(response.status);
    const body = (await response.json()) as { token?: unknown };
    if (typeof body.token !== "string" || !body.token) throw new VoiceCallError(502);
    return body.token;
  },
};

// D-079: tests never open a microphone or call ElevenLabs. The fake token tells the mic button to play this
// transcript back word by word instead.
export const FAKE_VOICE_TOKEN = "fake-scribe-token";
export const FAKE_TRANSCRIPT =
  "We have two kids, nine and twelve, and I swim three mornings a week before work.";

export const fakeVoice: VoicePort = {
  async createToken() {
    return FAKE_VOICE_TOKEN;
  },
};

export function voicePort(): VoicePort {
  return isFakeMode() ? fakeVoice : realVoice;
}
