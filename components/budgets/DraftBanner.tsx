"use client";

import { useActionState, type ReactNode } from "react";
import { BotIcon } from "lucide-react";
import { approveDraftAction, deleteBudgetAction } from "@/actions/budgets";
import { Button } from "@/components/ui/button";

// AC-15.2 / D-116: a Draft from the Budget Builder. Only "Approve budget" makes it active (after the overlap
// check); Discard deletes it. Everything in it can be edited first.
export function DraftBanner({ budgetId, summary }: { budgetId: string; summary: string | null }): ReactNode {
  const [approveState, approve, approving] = useActionState(approveDraftAction, {});
  const [discardState, discard, discarding] = useActionState(deleteBudgetAction, {});
  const error = approveState.error ?? discardState.error;
  return (
    <div
      className="flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning/10 p-4 sm:flex-row sm:items-center"
      data-testid="draft-banner"
    >
      <BotIcon aria-hidden className="size-5 shrink-0 text-warning" />
      <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
        <p className="font-medium">Drafted by the Budget Builder. Review it, edit anything, then approve.</p>
        {summary ? <p className="text-muted-foreground">{summary}</p> : null}
        {error ? (
          <p role="alert" className="text-xs font-medium text-destructive">
            {error}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 gap-2">
        <form action={discard}>
          <input type="hidden" name="id" value={budgetId} />
          <Button type="submit" variant="outline" disabled={approving || discarding}>
            Discard
          </Button>
        </form>
        <form action={approve}>
          <input type="hidden" name="id" value={budgetId} />
          <Button type="submit" disabled={approving || discarding} aria-busy={approving}>
            {approving ? "Approving…" : "Approve budget"}
          </Button>
        </form>
      </div>
    </div>
  );
}
