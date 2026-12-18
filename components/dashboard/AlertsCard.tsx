"use client";

import Link from "next/link";
import { useOptimistic, useTransition, type ReactNode } from "react";
import { dismissAlertAction } from "@/actions/analysts";
import { InboxIcon, TagIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import type { AlertView } from "@/lib/domain/agentViews";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const icons = { warning: TriangleAlertIcon, needs_review: InboxIcon, offer: TagIcon } as const;

// S-08 Alerts (AC-28.1, AC-28.2): Analyzer warnings, the Needs-review count (and offers in P9) while "In-app
// alerts" is on. Dismiss hides an alert for good (D-117); the Needs-review one returns when the count grows.
export function AlertsCard({
  alerts,
  enabled,
  needsReviewCount,
}: {
  alerts: AlertView[];
  enabled: boolean;
  needsReviewCount: number;
}): ReactNode {
  const [shown, hide] = useOptimistic(alerts, (current, id: string) => current.filter((a) => a.id !== id));
  const [, startTransition] = useTransition();
  const dismiss = (id: string) =>
    startTransition(async () => {
      hide(id);
      const form = new FormData();
      form.set("id", id);
      form.set("count", String(needsReviewCount));
      await dismissAlertAction(form);
    });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Alerts</CardTitle>
      </CardHeader>
      <CardContent>
        {!enabled ? (
          <p className="text-sm text-muted-foreground">
            In-app alerts are off.{" "}
            <Link href="/settings" className="text-primary underline-offset-4 hover:underline">
              Turn them on in Settings
            </Link>
          </p>
        ) : shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">No alerts. You&apos;re all caught up.</p>
        ) : (
          <ul className="flex flex-col gap-2" aria-label="Alerts">
            {shown.map((alert) => {
              const Icon = icons[alert.kind];
              return (
                <li
                  key={alert.id}
                  className="flex items-start gap-3 rounded-lg border p-3 text-sm"
                  data-testid={`alert-${alert.kind}`}
                >
                  <Icon
                    aria-hidden
                    className={cn(
                      "mt-0.5 size-4 shrink-0",
                      alert.level === "warning" ? "text-warning" : "text-muted-foreground",
                    )}
                  />
                  <Link href={alert.href} className="flex min-w-0 flex-1 flex-col hover:underline">
                    <span className="font-medium">{alert.title}</span>
                    {alert.body ? <span className="text-muted-foreground">{alert.body}</span> : null}
                  </Link>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Dismiss: ${alert.title}`}
                    onClick={() => dismiss(alert.id)}
                  >
                    <XIcon aria-hidden />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
