"use client";

import { useActionState, type ReactNode } from "react";
import { RefreshCwIcon } from "lucide-react";
import { refreshAnalystAction, type RefreshActionState } from "@/actions/analysts";
import { Button } from "@/components/ui/button";
import type { AgentKind, RefreshState } from "@/lib/domain/agentViews";

// AC-23.2 / D-115: Refresh runs this page's agent and uses one of the day's 5 runs (shared by S-22 – S-24).
// The server decides whether a run is left; the count here is what it said when the page loaded.
export function RefreshButton({ kind, state }: { kind: AgentKind; state: RefreshState }): ReactNode {
  const [result, formAction, pending] = useActionState<RefreshActionState, FormData>(
    refreshAnalystAction,
    {},
  );
  const left = Math.max(0, state.limit - state.used);
  return (
    <form action={formAction} className="flex flex-col items-start gap-1 sm:items-end">
      <input type="hidden" name="kind" value={kind} />
      <Button
        type="submit"
        variant="outline"
        disabled={state.ai === "stopped" || pending}
        aria-busy={pending}
      >
        <RefreshCwIcon aria-hidden className={pending ? "animate-spin" : undefined} />
        {pending ? "Refreshing…" : "Refresh"}
      </Button>
      <span className="text-xs text-muted-foreground" data-testid="refresh-left">
        {left === 1 ? "1 refresh left today" : `${left} refreshes left today`}
      </span>
      <p role="status" className="max-w-xs text-xs font-medium sm:text-right" data-testid="refresh-message">
        {result.error ?? null}
      </p>
    </form>
  );
}
