"use client";

import Link from "next/link";
import { startTransition, useActionState, useState, type ReactNode } from "react";
import { FormMessage } from "@/components/auth/FormMessage";
import { FieldErrors } from "@/components/common/FieldErrors";
import { NativeSelect, selectClass, type SelectOption } from "@/components/common/NativeSelect";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { frequencies, frequencyLabels, type Frequency } from "@/lib/domain/buckets";
import { WEEKDAYS } from "@/lib/domain/budgetModel";
import type { CategoryKind } from "@/lib/domain/budgets";
import type { EntityFormState } from "@/lib/forms/formData";
import { cn } from "@/lib/utils";

type ItemFormProps = {
  action: (state: EntityFormState<string>, formData: FormData) => Promise<EntityFormState<string>>;
  budget: { id: string; startDate: string; endDate: string; baseCurrency: string };
  categories: { id: string; name: string; kind: CategoryKind }[];
  payors: SelectOption[];
  providers: SelectOption[];
  defaults: Record<string, string>;
  id?: string;
  submitLabel: string;
};

const MONTHS = Array.from({ length: 12 }, (_, i) => ({
  value: String(i + 1),
  label: new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2000, i, 1)),
  ),
}));

// S-11 item editor (AC-13.7, AC-13.16): category, frequency and the schedule fields that frequency needs,
// the expected amount, the item's own dates (inside the budget) and a linked payor or provider.
export function ItemForm({
  action,
  budget,
  categories,
  payors,
  providers,
  defaults,
  id,
  submitLabel,
}: ItemFormProps): ReactNode {
  const [state, formAction, pending] = useActionState(action, {});
  const values = { ...defaults, ...state.values };
  const errors = (state.errors ?? {}) as Record<string, string[] | undefined>;
  const v = (key: string) => values[key] ?? "";
  const [frequency, setFrequency] = useState<Frequency | "">((v("frequency") as Frequency) || "");
  const [categoryId, setCategoryId] = useState(v("categoryId"));
  const kind = categories.find((category) => category.id === categoryId)?.kind;

  const field = (
    name: string,
    label: string,
    control: (common: Record<string, unknown>) => ReactNode,
    opts: { required?: boolean; hint?: string; wide?: boolean } = {},
  ) => {
    const errs = errors[name];
    const describedBy =
      [opts.hint ? `${name}-hint` : null, errs?.length ? `${name}-errors` : null].filter(Boolean).join(" ") ||
      undefined;
    return (
      <div className={cn("flex flex-col gap-2", opts.wide && "sm:col-span-2")}>
        <Label htmlFor={name}>
          {label}
          {opts.required ? " *" : ""}
        </Label>
        {control({
          id: name,
          name,
          "aria-invalid": errs?.length ? true : undefined,
          "aria-describedby": describedBy,
          "aria-required": opts.required || undefined,
        })}
        {opts.hint ? (
          <p id={`${name}-hint`} className="text-xs text-muted-foreground">
            {opts.hint}
          </p>
        ) : null}
        <FieldErrors id={`${name}-errors`} errors={errs} />
      </div>
    );
  };
  const dateInput = (name: string, label: string, hint?: string) =>
    field(
      name,
      label,
      (common) => (
        <Input
          key={`${name}:${v(name)}`}
          {...common}
          type="date"
          min={budget.startDate}
          max={budget.endDate}
          defaultValue={v(name)}
        />
      ),
      { required: true, hint },
    );

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <input type="hidden" name="budgetId" value={budget.id} />
      {id ? <input type="hidden" name="id" value={id} /> : null}
      <FormMessage message={state.error} tone="error" />
      <div className="grid gap-4 sm:grid-cols-2">
        {field(
          "name",
          "Item name",
          (common) => (
            <Input
              key={`n:${v("name")}`}
              {...common}
              autoComplete="off"
              defaultValue={v("name")}
              placeholder="Rent"
            />
          ),
          { required: true, wide: true },
        )}
        {field(
          "categoryId",
          "Category",
          (common) => (
            <select
              key={`c:${v("categoryId")}`}
              {...common}
              defaultValue={v("categoryId")}
              onChange={(event) => setCategoryId(event.target.value)}
              className={selectClass}
            >
              <option value="">Choose a category</option>
              {(["income", "expense"] as const).map((group) => (
                <optgroup key={group} label={group === "income" ? "Incomes" : "Expenses"}>
                  {categories
                    .filter((category) => category.kind === group)
                    .map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          ),
          { required: true },
        )}
        {field(
          "amount",
          `Expected amount (${budget.baseCurrency})`,
          (common) => (
            <Input
              key={`a:${v("amount")}`}
              {...common}
              inputMode="decimal"
              placeholder="0.00"
              defaultValue={v("amount")}
            />
          ),
          { required: true, hint: "Each time it's due." },
        )}
        {field(
          "frequency",
          "How often",
          (common) => (
            <NativeSelect
              key={`f:${v("frequency")}`}
              {...common}
              defaultValue={v("frequency")}
              onChange={(event) => setFrequency(event.target.value as Frequency)}
              options={frequencies.map((value) => ({ value, label: frequencyLabels[value] }))}
              placeholder="Choose how often"
            />
          ),
          { required: true },
        )}
        {frequency === "one_time" ? dateInput("expectedDate", "Date") : null}
        {frequency === "biweekly" ? dateInput("expectedDate", "First due on", "Then every 2 weeks.") : null}
        {frequency === "weekly"
          ? field(
              "weekday",
              "Day of the week",
              (common) => (
                <NativeSelect
                  key={`w:${v("weekday")}`}
                  {...common}
                  defaultValue={v("weekday")}
                  placeholder="Choose a day"
                  options={WEEKDAYS.map((label, i) => ({ value: String(i + 1), label }))}
                />
              ),
              { required: true },
            )
          : null}
        {frequency === "monthly"
          ? field(
              "dayOfMonth",
              "Day of the month",
              (common) => (
                <Input
                  key={`d:${v("dayOfMonth")}`}
                  {...common}
                  inputMode="numeric"
                  placeholder="1"
                  defaultValue={v("dayOfMonth")}
                />
              ),
              { required: true, hint: "29–31 fall on the last day in shorter months." },
            )
          : null}
        {frequency === "yearly" ? (
          <>
            {field(
              "month",
              "Month",
              (common) => (
                <NativeSelect
                  key={`m:${v("month")}`}
                  {...common}
                  defaultValue={v("month")}
                  placeholder="Choose a month"
                  options={MONTHS}
                />
              ),
              { required: true },
            )}
            {field(
              "dayOfMonth",
              "Day",
              (common) => (
                <Input
                  key={`d:${v("dayOfMonth")}`}
                  {...common}
                  inputMode="numeric"
                  placeholder="1"
                  defaultValue={v("dayOfMonth")}
                />
              ),
              { required: true },
            )}
          </>
        ) : null}
        {frequency === "custom" ? (
          <>
            {field(
              "intervalN",
              "Every",
              (common) => (
                <Input
                  key={`n:${v("intervalN")}`}
                  {...common}
                  inputMode="numeric"
                  placeholder="3"
                  defaultValue={v("intervalN")}
                />
              ),
              { required: true },
            )}
            {field(
              "intervalUnit",
              "Unit",
              (common) => (
                <NativeSelect
                  key={`u:${v("intervalUnit")}`}
                  {...common}
                  defaultValue={v("intervalUnit")}
                  placeholder="Choose a unit"
                  options={[
                    { value: "day", label: "Days" },
                    { value: "week", label: "Weeks" },
                    { value: "month", label: "Months" },
                  ]}
                />
              ),
              { required: true },
            )}
            {dateInput("expectedDate", "First due on")}
          </>
        ) : null}
        {dateInput("startDate", "Starts", "Inside the budget's dates.")}
        {dateInput("endDate", "Ends")}
        {kind
          ? field(
              "counterpartyId",
              kind === "income" ? "Payor" : "Provider",
              (common) => (
                <NativeSelect
                  key={`p:${kind}:${v("counterpartyId")}`}
                  {...common}
                  defaultValue={v("counterpartyId")}
                  placeholder="None"
                  options={kind === "income" ? payors : providers}
                />
              ),
              { hint: kind === "income" ? "Who pays it. Optional." : "Whom you pay. Optional.", wide: true },
            )
          : null}
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href={`/budgets/${budget.id}`} className={buttonVariants({ variant: "outline" })}>
          Cancel
        </Link>
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
