import type { ReactNode } from "react";
import { CheckIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { setupLabels, setupSteps, type SetupStep } from "@/lib/domain/onboarding";

type StepIndicatorProps = { current: SetupStep };

// AC-05.1 (D-147): the six setup steps. On small screens only the numbers show, with the current label below.
export function StepIndicator({ current }: StepIndicatorProps): ReactNode {
  const currentIndex = setupSteps.indexOf(current);
  return (
    <nav aria-label="Setup progress" className="flex flex-col gap-2">
      <ol className="flex items-center gap-1.5 text-sm sm:gap-2">
        {setupSteps.map((step, index) => (
          <li
            key={step}
            aria-current={index === currentIndex ? "step" : undefined}
            className="flex items-center gap-1.5 sm:gap-2"
          >
            <span
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium",
                index < currentIndex && "border-primary bg-primary text-primary-foreground",
                index === currentIndex && "border-primary text-primary",
                index > currentIndex && "border-border text-muted-foreground",
              )}
            >
              {index < currentIndex ? <CheckIcon aria-hidden className="size-3.5" /> : index + 1}
            </span>
            <span
              className={cn(
                index === currentIndex ? "font-medium" : "text-muted-foreground",
                "sr-only lg:not-sr-only",
              )}
            >
              {setupLabels[step]}
              {index < currentIndex ? <span className="sr-only"> (done)</span> : null}
            </span>
            {index < setupSteps.length - 1 ? (
              <span aria-hidden className="h-px w-3 bg-border sm:w-5" />
            ) : null}
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground lg:hidden">
        Step {currentIndex + 1} of {setupSteps.length}: {setupLabels[current]}
      </p>
    </nav>
  );
}
