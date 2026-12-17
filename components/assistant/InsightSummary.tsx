import type { ReactNode } from "react";
import { confirmInsight, restartAssistant } from "@/actions/assistant";
import { SubmitButton } from "@/components/auth/SubmitButton";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { PendingInsight } from "@/db/schema";

type InsightSummaryProps = { flow: "onboarding" | "profile"; summary: PendingInsight };

const SECTIONS = [
  { name: "family", label: "Family and household" },
  { name: "hobbies", label: "Hobbies" },
  { name: "weekday", label: "Weekday routine" },
  { name: "weekend", label: "Weekend routine" },
] as const;

// AC-06.2: the user confirms or edits the extracted insights before anything is saved.
export function InsightSummary({ flow, summary }: InsightSummaryProps): ReactNode {
  const values: Record<(typeof SECTIONS)[number]["name"], string[]> = {
    family: summary.family,
    hobbies: summary.hobbies,
    weekday: summary.routines.weekday,
    weekend: summary.routines.weekend,
  };
  return (
    <section
      aria-labelledby="summary-title"
      className="flex flex-col gap-4 rounded-lg border border-border p-4"
    >
      <div>
        <h2 id="summary-title" className="text-lg font-semibold">
          Here&apos;s what I understood
        </h2>
        <p className="text-sm text-muted-foreground">
          Edit anything that&apos;s off, one item per line, then confirm.
        </p>
      </div>
      <form action={confirmInsight} className="flex flex-col gap-4">
        <input type="hidden" name="flow" value={flow} />
        {SECTIONS.map((section) => (
          <div key={section.name} className="flex flex-col gap-2">
            <Label htmlFor={`summary-${section.name}`}>{section.label}</Label>
            <Textarea
              id={`summary-${section.name}`}
              name={section.name}
              rows={Math.max(2, values[section.name].length)}
              defaultValue={values[section.name].join("\n")}
            />
          </div>
        ))}
        <SubmitButton pendingLabel="Saving…">Confirm and save</SubmitButton>
      </form>
      <form action={restartAssistant}>
        <input type="hidden" name="flow" value={flow} />
        <Button type="submit" variant="ghost" className="w-full">
          Start over
        </Button>
      </form>
    </section>
  );
}
