"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { BotIcon, CheckIcon, CircleAlertIcon, Loader2Icon } from "lucide-react";
import { AUTOMATIC_FAILED_MESSAGE } from "@/lib/domain/agentViews";
import { Button } from "@/components/ui/button";

const STEPS = [
  "Reading up to 12 months of your transactions",
  "Finding your regular income and payments",
  "Grouping them into categories",
  "Setting a savings goal and writing the draft",
];

// AC-15.1 / AC-15.3: Automatic runs the Budget Builder (AG-01) with a progress state; failure offers the other
// two ways. Sample stage: the steps are timed and the draft is a sample (?sample=failed shows the failure).
export function AutomaticBuilder({ fail }: { fail: boolean }): ReactNode {
  const router = useRouter();
  const [step, setStep] = useState<number | null>(null);
  const failed = fail && step !== null && step >= STEPS.length;

  useEffect(() => {
    if (step === null) return;
    if (step >= STEPS.length) {
      if (!fail) router.push("/budgets/new/automatic");
      return;
    }
    const timer = setTimeout(() => setStep(step + 1), 900);
    return () => clearTimeout(timer);
  }, [step, fail, router]);

  if (failed) {
    return (
      <div
        role="alert"
        className="flex items-start gap-3 rounded-lg border border-destructive/40 p-4 text-sm"
      >
        <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
        <div className="flex flex-col gap-2">
          <p className="font-medium">{AUTOMATIC_FAILED_MESSAGE}</p>
          <p className="text-muted-foreground">Choose Assisted or Manual above to carry on.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 rounded-xl border p-4">
      <div className="flex items-start gap-3 text-sm">
        <BotIcon aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
        <p className="text-muted-foreground">
          The Budget Builder drafts categories, items, amounts and a savings goal from your history, with a
          reason for each category. You review the draft and nothing is active until you approve it.
        </p>
      </div>
      {step === null ? (
        <Button type="button" className="self-end" onClick={() => setStep(0)}>
          Build my budget
        </Button>
      ) : (
        <ol className="flex flex-col gap-2 text-sm" aria-label="Building your budget" aria-live="polite">
          {STEPS.map((label, index) => (
            <li
              key={label}
              className={
                index > step ? "flex items-center gap-2 text-muted-foreground" : "flex items-center gap-2"
              }
            >
              {index < step ? (
                <CheckIcon aria-hidden className="size-4 text-primary" />
              ) : index === step ? (
                <Loader2Icon aria-hidden className="size-4 animate-spin text-primary" />
              ) : (
                <span aria-hidden className="size-4" />
              )}
              {label}
              {index < step ? <span className="sr-only"> (done)</span> : null}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
