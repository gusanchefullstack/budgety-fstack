"use client";

import Link from "next/link";
import { startTransition, useActionState, useState, type ReactNode } from "react";
import { FormMessage } from "@/components/auth/FormMessage";
import { FieldErrors } from "@/components/common/FieldErrors";
import { NativeSelect, type SelectOption } from "@/components/common/NativeSelect";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { EntityFormState } from "@/lib/forms/formData";
import { cn } from "@/lib/utils";
import type { AssistedDraft } from "@/lib/domain/assistedBudget";
import { AssistedLines } from "./AssistedLines";
import { ModePicker } from "./ModePicker";
import { AutomaticBuilder } from "./AutomaticBuilder";
import { AUTOMATIC_FAILED_MESSAGE } from "@/lib/domain/agentViews";

type BudgetFormProps = {
  action: (state: EntityFormState<string>, formData: FormData) => Promise<EntityFormState<string>>;
  defaults: Record<string, string>;
  currencies: SelectOption[];
  id?: string;
  withModes?: boolean;
  // S-10 Assisted: the suggestion from the user's history, or null when there is none (AC-14.3).
  assisted?: AssistedDraft | null;
  locale?: string;
  submitLabel: string;
  cancelHref: string;
};

type FieldProps = {
  name: string;
  label: string;
  required?: boolean;
  hint?: string;
  errors?: string[];
  children: (common: Record<string, unknown>) => ReactNode;
  className?: string;
};

function Field({ name, label, required, hint, errors, children, className }: FieldProps): ReactNode {
  const describedBy =
    [hint ? `${name}-hint` : null, errors?.length ? `${name}-errors` : null].filter(Boolean).join(" ") ||
    undefined;
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <Label htmlFor={name}>
        {label}
        {required ? " *" : ""}
      </Label>
      {children({
        id: name,
        name,
        "aria-invalid": errors?.length ? true : undefined,
        "aria-describedby": describedBy,
        "aria-required": required || undefined,
      })}
      {hint ? (
        <p id={`${name}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      <FieldErrors id={`${name}-errors`} errors={errors} />
    </div>
  );
}

// S-10 (with the three ways, AC-13.1) and S-11 "Details and goal": name, period, base currency and the
// goal (AC-13.2 – AC-13.6). A rejected save keeps what the user typed.
export function BudgetForm({
  action,
  defaults,
  currencies,
  id,
  withModes,
  assisted,
  locale = "en-US",
  submitLabel,
  cancelHref,
}: BudgetFormProps): ReactNode {
  const [state, formAction, pending] = useActionState(action, {});
  const [mode, setMode] = useState("manual");
  const values = { ...defaults, ...state.values };
  const errors = (state.errors ?? {}) as Record<string, string[] | undefined>;
  const v = (key: string) => values[key] ?? "";
  const automatic = mode === "automatic";

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      {id ? <input type="hidden" name="id" value={id} /> : null}
      <FormMessage
        message={automatic && state.error === AUTOMATIC_FAILED_MESSAGE ? undefined : state.error}
        tone="error"
      />
      <FormMessage message={state.message} tone="success" />
      {withModes ? <ModePicker hasHistory={Boolean(assisted)} onChange={setMode} /> : null}
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold">Details</legend>
        <Field name="name" label="Budget name" required errors={errors.name} className="sm:col-span-2">
          {(common) => (
            <Input
              key={`name:${v("name")}`}
              {...common}
              defaultValue={v("name")}
              placeholder="Household 2027"
            />
          )}
        </Field>
        <Field name="startDate" label="Start date" required errors={errors.startDate}>
          {(common) => (
            <Input key={`s:${v("startDate")}`} {...common} type="date" defaultValue={v("startDate")} />
          )}
        </Field>
        <Field
          name="endDate"
          label="End date"
          required
          errors={errors.endDate}
          hint="Up to one year after the start."
        >
          {(common) => (
            <Input key={`e:${v("endDate")}`} {...common} type="date" defaultValue={v("endDate")} />
          )}
        </Field>
        <Field
          name="baseCurrency"
          label="Base currency"
          required
          errors={errors.baseCurrency}
          hint="Every amount in this budget uses it."
          className="sm:col-span-2"
        >
          {(common) => (
            <NativeSelect
              key={`c:${v("baseCurrency")}`}
              {...common}
              defaultValue={v("baseCurrency")}
              options={currencies}
              placeholder="Choose a currency"
            />
          )}
        </Field>
      </fieldset>
      <fieldset className={cn("grid gap-4 sm:grid-cols-3", automatic && "hidden")}>
        <legend className="mb-1 text-sm font-semibold">Goal</legend>
        <p className="text-xs text-muted-foreground sm:col-span-3">
          How much you want to save (income − expenses) by the end date.
        </p>
        <Field name="savingsTarget" label="Savings target" required errors={errors.savingsTarget}>
          {(common) => (
            <Input
              key={`t:${v("savingsTarget")}`}
              {...common}
              inputMode="decimal"
              placeholder="0.00"
              defaultValue={v("savingsTarget")}
            />
          )}
        </Field>
        <Field name="minIncome" label="Minimum income" errors={errors.minIncome} hint="Optional.">
          {(common) => (
            <Input
              key={`i:${v("minIncome")}`}
              {...common}
              inputMode="decimal"
              placeholder="0.00"
              defaultValue={v("minIncome")}
            />
          )}
        </Field>
        <Field name="maxExpense" label="Maximum expenses" errors={errors.maxExpense} hint="Optional.">
          {(common) => (
            <Input
              key={`x:${v("maxExpense")}`}
              {...common}
              inputMode="decimal"
              placeholder="0.00"
              defaultValue={v("maxExpense")}
            />
          )}
        </Field>
      </fieldset>
      {mode === "assisted" && assisted ? <AssistedLines draft={assisted} locale={locale} /> : null}
      {automatic ? (
        <AutomaticBuilder pending={pending} error={state.error} />
      ) : (
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Link href={cancelHref} className={buttonVariants({ variant: "outline" })}>
            Cancel
          </Link>
          <Button type="submit" disabled={pending} aria-busy={pending}>
            {pending ? "Saving…" : submitLabel}
          </Button>
        </div>
      )}
    </form>
  );
}
