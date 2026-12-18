import type { ReactNode } from "react";
import { BotIcon, CircleAlertIcon, PauseCircleIcon } from "lucide-react";
import { AI_PAUSED_MESSAGE } from "@/lib/domain/aiBudget";

// AC-28.3: shown instead of (or above) results while AI is paused for the month.
export function AiPausedNotice({ stopped }: { stopped: boolean }): ReactNode {
  return (
    <div
      role="status"
      data-testid="ai-paused"
      className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm"
    >
      <PauseCircleIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
      <div className="flex flex-col gap-1">
        <p className="font-medium">{AI_PAUSED_MESSAGE}</p>
        <p className="text-muted-foreground">
          {stopped
            ? "This month's AI budget is used up, so Refresh is off too. The last result stays below."
            : "Weekly updates are paused to keep this month's AI budget for things you ask for. Refresh still works."}
        </p>
      </div>
    </div>
  );
}

export function AgentEmpty({ title, description }: { title: string; description: string }): ReactNode {
  return (
    <section className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-10 text-center">
      <BotIcon aria-hidden className="size-10 text-muted-foreground" />
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="max-w-md text-sm text-muted-foreground">{description}</p>
    </section>
  );
}

export function AgentFailedNotice(): ReactNode {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-lg border p-4 text-sm">
      <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
      <p>We couldn&apos;t refresh this just now. You&apos;re seeing the last result; try again later.</p>
    </div>
  );
}
