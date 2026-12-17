import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const STEPS = [
  { key: "contact", label: "Contact info" },
  { key: "assistant", label: "About you" },
  { key: "providers", label: "Providers" },
] as const;

type StepIndicatorProps = { current: (typeof STEPS)[number]["key"] };

export function StepIndicator({ current }: StepIndicatorProps): ReactNode {
  const currentIndex = STEPS.findIndex((step) => step.key === current);
  return (
    <ol aria-label="Onboarding progress" className="flex items-center gap-2 text-sm">
      {STEPS.map((step, index) => (
        <li
          key={step.key}
          aria-current={index === currentIndex ? "step" : undefined}
          className="flex items-center gap-2"
        >
          <span
            className={cn(
              "flex size-6 items-center justify-center rounded-full border text-xs font-medium",
              index < currentIndex && "border-primary bg-primary text-primary-foreground",
              index === currentIndex && "border-primary text-primary",
              index > currentIndex && "border-border text-muted-foreground",
            )}
          >
            {index + 1}
          </span>
          <span
            className={cn(
              index === currentIndex ? "font-medium" : "text-muted-foreground",
              "hidden sm:inline",
            )}
          >
            {step.label}
          </span>
          {index < STEPS.length - 1 ? <span aria-hidden className="h-px w-6 bg-border" /> : null}
        </li>
      ))}
    </ol>
  );
}
