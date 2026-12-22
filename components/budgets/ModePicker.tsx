import type { ReactNode } from "react";
import { HistoryIcon, LayoutListIcon, type LucideIcon } from "lucide-react";

// D-149: two ways to start a budget. "From my history" fills the categories and monthly amounts from the
// user's transactions; with little history, the Budget Builder (AG-01) drafts it for approval instead.
export type HistoryLevel = "enough" | "little";

type Way = { value: "history" | "empty"; label: string; description: string; icon: LucideIcon };

function ways(history: HistoryLevel, months: number): Way[] {
  return [
    {
      value: "history",
      label: "From my history",
      description:
        history === "enough"
          ? `Categories and monthly amounts from your last ${months} months of transactions. You adjust them next.`
          : "There isn't much history yet, so the Budget Builder drafts a plan for you to approve.",
      icon: HistoryIcon,
    },
    {
      value: "empty",
      label: "Start empty",
      description: "The usual categories with no amounts yet. You put money in each one.",
      icon: LayoutListIcon,
    },
  ];
}

type ModePickerProps = {
  history: HistoryLevel;
  // Months of history the suggestion looks at (when there is enough).
  months: number;
  defaultValue: "history" | "empty";
  onChange: (start: "history" | "empty") => void;
};

export function ModePicker({ history, months, defaultValue, onChange }: ModePickerProps): ReactNode {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-3 text-sm font-semibold">How do you want to start?</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {ways(history, months).map((way) => (
          <label
            key={way.value}
            className="relative flex cursor-pointer flex-col gap-2 rounded-xl border p-4 text-sm transition-colors has-[:checked]:border-primary has-[:checked]:ring-1 has-[:checked]:ring-primary has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50"
          >
            <span className="flex items-center gap-2 font-medium text-foreground">
              <input
                type="radio"
                name="start"
                value={way.value}
                defaultChecked={way.value === defaultValue}
                onChange={() => onChange(way.value)}
                className="size-4 accent-primary"
              />
              <way.icon aria-hidden className="size-4" />
              {way.label}
            </span>
            <span className="text-muted-foreground">{way.description}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
