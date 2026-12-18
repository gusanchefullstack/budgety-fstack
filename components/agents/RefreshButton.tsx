"use client";

import { useState, type ReactNode } from "react";
import { RefreshCwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { REFRESH_LIMIT_MESSAGE, type RefreshState } from "@/lib/domain/agentViews";

// AC-23.2 / D-115: Refresh runs this page's agent and uses one of the day's 5 runs (shared by S-22 – S-24).
// Sample stage: the click only shows what the button will say.
export function RefreshButton({ state }: { state: RefreshState }): ReactNode {
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const left = Math.max(0, state.limit - state.used);
  const disabled = state.ai === "stopped" || pending;
  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <Button
        variant="outline"
        disabled={disabled}
        aria-busy={pending}
        onClick={() => {
          if (left === 0) {
            setMessage(REFRESH_LIMIT_MESSAGE);
            return;
          }
          setPending(true);
          setMessage(null);
          setTimeout(() => {
            setPending(false);
            setMessage("Sample data: Refresh runs the agent once wired.");
          }, 1200);
        }}
      >
        <RefreshCwIcon aria-hidden className={pending ? "animate-spin" : undefined} />
        {pending ? "Refreshing…" : "Refresh"}
      </Button>
      <span className="text-xs text-muted-foreground" data-testid="refresh-left">
        {left === 1 ? "1 refresh left today" : `${left} refreshes left today`}
      </span>
      <p role="status" className="text-xs font-medium" data-testid="refresh-message">
        {message}
      </p>
    </div>
  );
}
