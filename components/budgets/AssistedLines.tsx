"use client";

import { useState, type ReactNode } from "react";
import { NativeSelect } from "@/components/common/NativeSelect";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { assistedFrequencies, type AssistedDraft, type AssistedLine } from "@/lib/domain/assistedBudget";
import { frequencyLabels } from "@/lib/domain/buckets";
import { formatDate } from "@/lib/domain/dates";
import { cn } from "@/lib/utils";

const FREQUENCY_OPTIONS = assistedFrequencies.map((value) => ({ value, label: frequencyLabels[value] }));

// S-10 Assisted (AC-14.1, AC-14.2): the suggested items, grouped by category. Each line can be edited or
// left out; nothing is saved until "Create budget". Payments seen once are listed apart, unticked (D-103).
export function AssistedLines({ draft, locale }: { draft: AssistedDraft; locale: string }): ReactNode {
  const [included, setIncluded] = useState(() => new Set(draft.recurring.map((line) => line.id)));
  const toggle = (id: string, on: boolean) =>
    setIncluded((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const row = (line: AssistedLine) => {
    const on = included.has(line.id);
    return (
      <li key={line.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
        <label className="flex min-w-0 flex-1 items-start gap-2 text-sm">
          <input
            type="checkbox"
            name="line"
            value={line.id}
            checked={on}
            onChange={(event) => toggle(line.id, event.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-primary"
          />
          <span className="flex min-w-0 flex-col">
            <span className={cn("truncate font-medium", !on && "text-muted-foreground")}>
              {line.entity.name}
            </span>
            <span className="text-xs text-muted-foreground">
              Seen {line.occurrences} {line.occurrences === 1 ? "time" : "times"} · last{" "}
              {formatDate(line.lastDate, locale)}
            </span>
          </span>
        </label>
        <div className="flex gap-2 pl-6 sm:pl-0">
          <div className="flex w-36 flex-col">
            <Label htmlFor={`line-frequency-${line.id}`} className="sr-only">
              How often for {line.entity.name}
            </Label>
            <NativeSelect
              id={`line-frequency-${line.id}`}
              name={`line-frequency-${line.id}`}
              defaultValue={line.frequency}
              options={FREQUENCY_OPTIONS}
              disabled={!on}
            />
          </div>
          <div className="flex w-28 flex-col">
            <Label htmlFor={`line-amount-${line.id}`} className="sr-only">
              Expected amount for {line.entity.name}
            </Label>
            <Input
              id={`line-amount-${line.id}`}
              name={`line-amount-${line.id}`}
              inputMode="decimal"
              defaultValue={line.amount}
              disabled={!on}
              className="text-right tabular-nums"
            />
          </div>
        </div>
      </li>
    );
  };

  const groups = (lines: AssistedLine[]) => {
    const byCategory = new Map<string, AssistedLine[]>();
    for (const line of lines) {
      const key = `${line.kind}:${line.category}`;
      byCategory.set(key, [...(byCategory.get(key) ?? []), line]);
    }
    return [...byCategory.entries()].sort(([a], [b]) => a.localeCompare(b));
  };

  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="mb-1 text-sm font-semibold">
        Suggested from your last {draft.months === 1 ? "month" : `${draft.months} months`}, in{" "}
        {draft.currency}
      </legend>
      <p className="text-xs text-muted-foreground">
        One item per payor and provider, at its usual amount (the median). Change how often or how much, or
        untick a line to leave it out.
      </p>
      {(["income", "expense"] as const).map((kind) => {
        const lines = draft.recurring.filter((line) => line.kind === kind);
        if (lines.length === 0) return null;
        return (
          <section
            key={kind}
            aria-label={kind === "income" ? "Income" : "Expenses"}
            className="flex flex-col gap-3"
          >
            <h2 className="text-sm font-medium">{kind === "income" ? "Income" : "Expenses"}</h2>
            {groups(lines).map(([key, categoryLines]) => (
              <div key={key} className="rounded-lg border px-3">
                <p className="border-b py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {categoryLines[0]!.category}
                </p>
                <ul className="divide-y">{categoryLines.map(row)}</ul>
              </div>
            ))}
          </section>
        );
      })}
      {draft.onceOnly.length > 0 ? (
        <section aria-label="Paid once" className="flex flex-col gap-2">
          <h2 className="text-sm font-medium">Paid once</h2>
          <p className="text-xs text-muted-foreground">
            Seen a single time, so probably not part of a regular budget. Tick one to add it (a yearly bill,
            say).
          </p>
          <ul className="divide-y rounded-lg border px-3">{draft.onceOnly.map(row)}</ul>
        </section>
      ) : null}
    </fieldset>
  );
}
