import type { ReactNode } from "react";
import { BotIcon, PencilLineIcon, SparklesIcon, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { NO_HISTORY } from "@/lib/domain/assistedBudget";

type Mode = { value: string; label: string; description: string; icon: LucideIcon; available: boolean };

// AC-13.1: three ways to create a budget. Assisted (P6) needs some history (AC-14.3); Automatic (AG-01)
// arrives in P8 and shows as disabled with "Coming soon" until then.
const MODES: Mode[] = [
  {
    value: "manual",
    label: "Manual",
    description: "Start empty and add your own categories and items.",
    icon: PencilLineIcon,
    available: true,
  },
  {
    value: "assisted",
    label: "Assisted",
    description: "Pre-filled from your past transactions; you edit each line.",
    icon: SparklesIcon,
    available: true,
  },
  {
    value: "automatic",
    label: "Automatic",
    description: "The Budget Builder drafts the whole budget for you to approve.",
    icon: BotIcon,
    available: false,
  },
];

export { NO_HISTORY };

type ModePickerProps = {
  // False when the user has no transactions yet: Assisted is disabled with NO_HISTORY (AC-14.3).
  hasHistory: boolean;
  onChange: (mode: string) => void;
};

export function ModePicker({ hasHistory, onChange }: ModePickerProps): ReactNode {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-3 text-sm font-semibold">How do you want to start?</legend>
      <div className="grid gap-3 sm:grid-cols-3">
        {MODES.map((raw) => {
          const noHistory = raw.value === "assisted" && !hasHistory;
          const mode = noHistory ? { ...raw, available: false } : raw;
          return (
            <label
              key={mode.value}
              className={cn(
                "relative flex flex-col gap-2 rounded-xl border p-4 text-sm transition-colors",
                mode.available
                  ? "cursor-pointer has-[:checked]:border-primary has-[:checked]:ring-1 has-[:checked]:ring-primary has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50"
                  : "cursor-not-allowed text-muted-foreground",
              )}
            >
              <span className="flex items-center gap-2 font-medium text-foreground">
                <input
                  type="radio"
                  name="mode"
                  value={mode.value}
                  defaultChecked={mode.value === "manual"}
                  disabled={!mode.available}
                  onChange={() => onChange(mode.value)}
                  aria-describedby={noHistory ? "assisted-no-history" : undefined}
                  className="size-4 accent-primary"
                />
                <mode.icon aria-hidden className="size-4" />
                {mode.label}
                {!mode.available && !noHistory ? (
                  <span className="ml-auto rounded-full border px-2 py-0.5 text-xs font-normal text-muted-foreground">
                    Coming soon
                  </span>
                ) : null}
              </span>
              <span className="text-muted-foreground">{mode.description}</span>
              {noHistory ? (
                <span id="assisted-no-history" role="note" className="text-xs font-medium text-foreground">
                  {NO_HISTORY}
                </span>
              ) : null}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
