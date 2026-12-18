"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { MicIcon, SquareIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VOICE_SESSION_SECONDS, type VoiceState } from "@/lib/domain/offers";

// AC-06.4 / D-120 / D-124: speak instead of typing. The words go into the answer box; no audio is kept.
// Sample screens: plays back `sample` word by word instead of opening the microphone.
export function MicButton({
  voice,
  onText,
  sample,
  disabled,
}: {
  voice: VoiceState;
  onText: (text: string) => void;
  sample: string;
  disabled?: boolean;
}): ReactNode {
  const [listening, setListening] = useState(false);
  const [partial, setPartial] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(VOICE_SESSION_SECONDS);
  const timers = useRef<number[]>([]);

  const clear = () => {
    timers.current.forEach((id) => window.clearInterval(id));
    timers.current = [];
  };
  useEffect(() => clear, []);

  const stop = (text: string) => {
    clear();
    setListening(false);
    setPartial("");
    if (text) onText(text);
  };

  const start = () => {
    setListening(true);
    setSecondsLeft(VOICE_SESSION_SECONDS);
    const words = sample.split(" ");
    let shown = 0;
    timers.current.push(
      window.setInterval(() => {
        shown += 1;
        const text = words.slice(0, shown).join(" ");
        setPartial(text);
        if (shown >= words.length) stop(text);
      }, 180),
      window.setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000),
    );
  };

  if (!voice.available) {
    return (
      <p className="text-xs text-muted-foreground" data-testid="voice-used-up">
        Voice input is used up for this month. Type your answer instead.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant={listening ? "destructive" : "outline"}
          aria-pressed={listening}
          disabled={disabled}
          onClick={() => (listening ? stop(partial) : start())}
          data-testid="mic-button"
        >
          {listening ? <SquareIcon aria-hidden /> : <MicIcon aria-hidden />}
          {listening ? "Stop" : "Speak instead"}
        </Button>
        <span className="text-xs text-muted-foreground tabular-nums" aria-live="off">
          {listening
            ? `Listening · ${secondsLeft} s left`
            : `${voice.minutesLeft} voice minute${voice.minutesLeft === 1 ? "" : "s"} left this month`}
        </span>
      </div>
      {listening ? (
        <p
          className="rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground"
          aria-live="polite"
          data-testid="live-transcript"
        >
          {partial || "Listening…"}
        </p>
      ) : null}
    </div>
  );
}
