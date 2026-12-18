import type { ReactNode } from "react";
import { CheckIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const STEPS = ["Upload", "Extracting", "Review", "Done"] as const;
export type ImportStep = (typeof STEPS)[number];

// S-20 stepper: Upload → Extracting → Review → Done.
export function ImportStepper({ current }: { current: ImportStep }): ReactNode {
  const currentIndex = STEPS.indexOf(current);
  return (
    <ol aria-label="Import progress" className="flex flex-wrap items-center gap-2 text-sm">
      {STEPS.map((step, index) => (
        <li
          key={step}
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
            {index < currentIndex ? <CheckIcon aria-hidden className="size-3.5" /> : index + 1}
          </span>
          <span className={index === currentIndex ? "font-medium" : "hidden text-muted-foreground sm:inline"}>
            {step}
            {index < currentIndex ? <span className="sr-only"> (done)</span> : null}
          </span>
          {index < STEPS.length - 1 ? <span aria-hidden className="h-px w-5 bg-border" /> : null}
        </li>
      ))}
    </ol>
  );
}
