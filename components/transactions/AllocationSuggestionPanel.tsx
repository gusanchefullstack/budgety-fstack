"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { CheckIcon, Loader2Icon, SparklesIcon } from "lucide-react";
import type { AllocationSuggestion } from "@/lib/domain/agentViews";
import { formatDate } from "@/lib/domain/dates";
import { BrandIcon } from "@/components/entities/BrandIcon";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// AC-18.3 / AC-18.4: AG-02's suggestion under a Needs-review transaction. Approve allocates it, Change opens the
// manual picker (D-095), Skip hides the suggestion. Nothing is allocated without Approve.
// Sample stage: the buttons only change what this panel shows.
export function AllocationSuggestionPanel({
  transactionId,
  suggestion,
  locale,
}: {
  transactionId: string;
  suggestion: AllocationSuggestion;
  locale: string;
}): ReactNode {
  const [done, setDone] = useState<"approved" | "skipped" | null>(null);
  const changeHref = `/transactions/${transactionId}#allocate`;

  if (suggestion.state === "pending") {
    return (
      <p className="flex items-center gap-2 px-3 pb-3 text-sm text-muted-foreground" role="status">
        <Loader2Icon aria-hidden className="size-4 animate-spin" />
        Finding where this belongs…
      </p>
    );
  }
  if (suggestion.state === "none" || done === "skipped") {
    return (
      <p className="flex flex-wrap items-center gap-x-2 px-3 pb-3 text-sm text-muted-foreground">
        {done === "skipped" ? "Suggestion skipped." : "No suggestion for this one."}
        <Link href={changeHref} className="text-primary underline-offset-4 hover:underline">
          Allocate by hand
        </Link>
      </p>
    );
  }
  if (done === "approved") {
    return (
      <p className="flex items-center gap-2 px-3 pb-3 text-sm text-primary" role="status">
        <CheckIcon aria-hidden className="size-4" />
        Allocated to {suggestion.item}, {formatDate(suggestion.periodStart, locale)} –{" "}
        {formatDate(suggestion.periodEnd, locale)}.
      </p>
    );
  }
  return (
    <div
      className="mx-3 mb-3 flex flex-col gap-3 rounded-lg bg-muted/60 p-3 sm:flex-row sm:items-center"
      data-testid="allocation-suggestion"
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <SparklesIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
        <div className="flex min-w-0 flex-col gap-1 text-sm">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground">Suggested:</span>
            <BrandIcon
              name={suggestion.counterparty?.name ?? suggestion.item}
              domain={suggestion.counterparty?.domain ?? null}
              size="xs"
            />
            <span className="font-medium">
              {suggestion.category} · {suggestion.item}
            </span>
            <span className="text-muted-foreground">
              {formatDate(suggestion.periodStart, locale)} – {formatDate(suggestion.periodEnd, locale)}
            </span>
          </span>
          <span className="text-muted-foreground">{suggestion.reason}</span>
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button size="sm" onClick={() => setDone("approved")}>
          Approve
        </Button>
        <Link href={changeHref} className={cn(buttonVariants({ size: "sm", variant: "outline" }))}>
          Change
        </Link>
        <Button size="sm" variant="ghost" onClick={() => setDone("skipped")}>
          Skip
        </Button>
      </div>
    </div>
  );
}
