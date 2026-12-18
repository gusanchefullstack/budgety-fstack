"use client";

import { useState, type ReactNode } from "react";
import { BotIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

// AC-15.2 / D-116: a Draft from the Budget Builder. Only "Approve budget" makes it active; Discard deletes it.
// Sample stage: the buttons only say what they will do.
export function DraftBanner({ summary }: { summary: string }): ReactNode {
  const [note, setNote] = useState<string | null>(null);
  return (
    <div
      className="flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning/10 p-4 sm:flex-row sm:items-center"
      data-testid="draft-banner"
    >
      <BotIcon aria-hidden className="size-5 shrink-0 text-warning" />
      <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
        <p className="font-medium">Drafted by the Budget Builder. Review it, edit anything, then approve.</p>
        <p className="text-muted-foreground">{summary}</p>
        <p role="status" className="text-xs font-medium">
          {note}
        </p>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button
          variant="outline"
          onClick={() => setNote("Sample data: Discard deletes the draft once wired.")}
        >
          Discard
        </Button>
        <Button onClick={() => setNote("Sample data: Approve makes the budget active once wired.")}>
          Approve budget
        </Button>
      </div>
    </div>
  );
}
