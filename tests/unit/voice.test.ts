import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("Voice token (F-06 AC-06.4, D-120, D-124)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("D-124 asks ElevenLabs for a single-use realtime token that closes the session after 60 s", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "test-key");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ token: "sutkn_1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { realVoice } = await import("@/lib/integrations/voice");
    expect(await realVoice.createToken(60)).toBe("sutkn_1");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.elevenlabs.io/v1/single-use-token/realtime_scribe");
    expect((init.headers as Record<string, string>)["xi-api-key"]).toBe("test-key");
    expect(JSON.parse(String(init.body))).toEqual({ max_session_duration_seconds: 60 });
  });

  it("AC-06.4 a refused token request is an error, never a token", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 401 })),
    );
    const { realVoice, VoiceCallError } = await import("@/lib/integrations/voice");
    await expect(realVoice.createToken(60)).rejects.toBeInstanceOf(VoiceCallError);
  });

  it("D-124 the month key is the UTC calendar month", async () => {
    const { voiceKey } = await import("@/lib/data/voice");
    expect(voiceKey(new Date("2026-12-31T23:59:59Z"))).toBe("voice_minutes:2026-12");
    expect(voiceKey(new Date("2027-01-01T00:00:00Z"))).toBe("voice_minutes:2027-01");
  });
});
