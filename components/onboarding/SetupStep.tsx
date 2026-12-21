import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeftIcon } from "lucide-react";
import { continueSetupAction } from "@/actions/setup";
import { SubmitButton } from "@/components/auth/SubmitButton";
import { StepIndicator } from "@/components/onboarding/StepIndicator";
import { buttonVariants } from "@/components/ui/button";
import { setupPath, setupSteps, type SetupStep as Step } from "@/lib/domain/onboarding";

type SetupStepProps = {
  step: Step;
  title: string;
  description: ReactNode;
  children: ReactNode;
  // The main button's text; "Continue" by default.
  continueLabel?: string;
  // True when the main button moves on without doing the step: it is then an outline button, so the step's
  // own action (upload, create a budget) stays the one that stands out.
  skips?: boolean;
};

// D-147: the frame of each setup step after Contact info: progress, title, the step's content, then Back
// and Continue (and Skip where the step is optional).
export function SetupStep({
  step,
  title,
  description,
  children,
  continueLabel = "Continue",
  skips = false,
}: SetupStepProps): ReactNode {
  const previous = setupSteps[setupSteps.indexOf(step) - 1];
  return (
    <>
      <StepIndicator current={step} />
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <div className="text-sm text-muted-foreground">{description}</div>
      </div>
      {children}
      <div className="flex flex-col-reverse gap-2 border-t pt-6 sm:flex-row sm:items-center">
        {previous ? (
          <Link
            href={setupPath(previous)}
            className={buttonVariants({ variant: "ghost", size: "lg", className: "sm:mr-auto" })}
          >
            <ArrowLeftIcon aria-hidden />
            Back
          </Link>
        ) : null}
        <form action={continueSetupAction} className="sm:min-w-40">
          <input type="hidden" name="step" value={step} />
          {skips ? <input type="hidden" name="skipped" value="1" /> : null}
          <SubmitButton pendingLabel="Saving…" variant={skips ? "outline" : "default"}>
            {continueLabel}
          </SubmitButton>
        </form>
      </div>
    </>
  );
}
