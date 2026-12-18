import type { ReactNode } from "react";
import type { AgentKind, RefreshState } from "@/lib/domain/agentViews";
import { RefreshButton } from "./RefreshButton";

export function generatedLabel(
  at: Date,
  trigger: "weekly" | "on_demand",
  locale: string,
  timeZone: string | null,
): string {
  const when = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: timeZone ?? undefined,
  }).format(at);
  return `Generated ${when} · ${trigger === "weekly" ? "weekly update" : "refreshed by you"}`;
}

// S-22 – S-24 header: title, what the page is, when the result was generated (AC-23.1) and Refresh.
export function AgentPageHeader({
  title,
  description,
  generated,
  kind,
  refresh,
}: {
  kind: AgentKind;
  title: string;
  description: string;
  generated: string | null;
  refresh: RefreshState | null;
}): ReactNode {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
        {generated ? (
          <p className="text-xs text-muted-foreground" data-testid="generated-at">
            {generated}
          </p>
        ) : null}
      </div>
      {refresh ? <RefreshButton kind={kind} state={refresh} /> : null}
    </div>
  );
}
