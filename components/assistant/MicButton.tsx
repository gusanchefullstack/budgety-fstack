"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CommitStrategy, useScribe } from "@elevenlabs/react";
import { MicIcon, SquareIcon } from "lucide-react";
import { startVoiceAction } from "@/actions/voice";
import { Button } from "@/components/ui/button";
import { VOICE_SESSION_SECONDS, type VoiceState } from "@/lib/domain/offers";

// AC-06.4 / D-120 / D-124: speak instead of typing. ElevenLabs transcribes the microphone in the browser with a
// single-use token; the words go into the answer box and no audio is kept. Each session stops itself after
// 60 s (ElevenLabs closes it then too). With the fake token (tests, D-079) it plays `fakeTranscript` back.
export function MicButton({
  voice,
  onText,
  fakeTranscript,
  disabled,
}: {
  voice: VoiceState;
  onText: (text: string) => void;
  fakeTranscript: string | null;
  disabled?: boolean;
}): ReactNode {
  const [state, setState] = useState<VoiceState>(voice);
  const [phase, setPhase] = useState<"idle" | "starting" | "listening">("idle");
  const [secondsLeft, setSecondsLeft] = useState(VOICE_SESSION_SECONDS);
  const [fakePartial, setFakePartial] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [committed, setCommitted] = useState<string[]>([]);
  const [fake, setFake] = useState(false);
  const timers = useRef<number[]>([]);

  const scribe = useScribe({
    modelId: "scribe_v2_realtime",
    commitStrategy: CommitStrategy.VAD,
    onCommittedTranscript: ({ text }) => {
      if (text.trim()) setCommitted((all) => [...all, text.trim()]);
    },
    onError: () => {
      setError("Voice input stopped. Type your answer instead, or try again.");
    },
  });

  const clearTimers = () => {
    timers.current.forEach((id) => window.clearInterval(id));
    timers.current = [];
  };
  useEffect(() => clearTimers, []);

  const finish = (spoken: string) => {
    clearTimers();
    setPhase("idle");
    setFakePartial("");
    if (spoken.trim()) onText(spoken.trim());
  };

  const stop = () => {
    if (fake) return finish(fakePartial);
    const text = [...committed, scribe.partialTranscript].join(" ");
    scribe.disconnect();
    finish(text);
  };
  // `stop` reads the latest transcript; the 60 s timer needs to see it too.
  const stopRef = useRef(stop);
  useEffect(() => {
    stopRef.current = stop;
  });

  // ElevenLabs closed the session (time limit or an error): keep what was heard.
  useEffect(() => {
    if (phase === "listening" && !fake && (scribe.status === "disconnected" || scribe.status === "error"))
      stopRef.current();
  }, [phase, fake, scribe.status]);

  const startCountdown = () => {
    setSecondsLeft(VOICE_SESSION_SECONDS);
    timers.current.push(
      window.setInterval(() => {
        setSecondsLeft((s) => {
          if (s <= 1) {
            window.setTimeout(() => stopRef.current(), 0);
            return 0;
          }
          return s - 1;
        });
      }, 1000),
    );
  };

  const playFake = (transcript: string) => {
    const words = transcript.split(" ");
    let shown = 0;
    timers.current.push(
      window.setInterval(() => {
        shown += 1;
        const text = words.slice(0, shown).join(" ");
        setFakePartial(text);
        if (shown >= words.length) finish(text);
      }, 180),
    );
  };

  const start = async () => {
    setError(null);
    setPhase("starting");
    const result = await startVoiceAction();
    if (result.kind === "used_up") {
      setState({ available: false, minutesLeft: 0 });
      setPhase("idle");
      return;
    }
    if (result.kind === "error") {
      setError(result.message);
      setPhase("idle");
      return;
    }
    setState({ available: result.minutesLeft > 0, minutesLeft: result.minutesLeft });
    setCommitted([]);
    setFake(fakeTranscript !== null);
    setPhase("listening");
    startCountdown();
    if (fakeTranscript !== null) return playFake(fakeTranscript);
    try {
      await scribe.connect({
        token: result.token,
        microphone: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      clearTimers();
      setPhase("idle");
      setError("Couldn't use the microphone. Check the browser's permission, or type your answer instead.");
    }
  };

  const listening = phase === "listening";
  // The session that just took the last minute still runs to the end.
  if (!state.available && phase === "idle") {
    return (
      <p className="text-xs text-muted-foreground" data-testid="voice-used-up">
        Voice input is used up for this month. Type your answer instead.
      </p>
    );
  }
  const heard = fake ? fakePartial : [...committed, scribe.partialTranscript].filter(Boolean).join(" ");
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant={listening ? "destructive" : "outline"}
          aria-pressed={listening}
          disabled={disabled || phase === "starting"}
          onClick={() => (listening ? stop() : void start())}
          data-testid="mic-button"
        >
          {listening ? <SquareIcon aria-hidden /> : <MicIcon aria-hidden />}
          {listening ? "Stop" : phase === "starting" ? "Starting…" : "Speak instead"}
        </Button>
        <span className="text-xs text-muted-foreground tabular-nums" aria-live="off">
          {listening
            ? `Listening · ${secondsLeft} s left`
            : `${state.minutesLeft} voice minute${state.minutesLeft === 1 ? "" : "s"} left this month`}
        </span>
      </div>
      {listening ? (
        <p
          className="rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground"
          aria-live="polite"
          data-testid="live-transcript"
        >
          {heard || "Listening…"}
        </p>
      ) : null}
      {error ? (
        <p className="text-xs text-destructive" role="alert" data-testid="voice-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
