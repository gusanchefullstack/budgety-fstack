import type { ReactNode } from "react";
import { BotIcon, PencilLineIcon, SparklesIcon, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type Mode = { value: string; label: string; description: string; icon: LucideIcon; available: boolean };

// AC-13.1: three ways to create a budget. Assisted ships in P6 and Automatic (AG-01) in P8; until then
// they show as disabled with "Coming soon".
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
    available: false,
  },
  {
    value: "automatic",
    label: "Automatic",
    description: "The Budget Builder drafts the whole budget for you to approve.",
    icon: BotIcon,
    available: false,
  },
];

export function ModePicker(): ReactNode {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-3 text-sm font-semibold">How do you want to start?</legend>
      <div className="grid gap-3 sm:grid-cols-3">
        {MODES.map((mode) => (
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
                className="size-4 accent-primary"
              />
              <mode.icon aria-hidden className="size-4" />
              {mode.label}
              {!mode.available ? (
                <span className="ml-auto rounded-full border px-2 py-0.5 text-xs font-normal text-muted-foreground">
                  Coming soon
                </span>
              ) : null}
            </span>
            <span className="text-muted-foreground">{mode.description}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
