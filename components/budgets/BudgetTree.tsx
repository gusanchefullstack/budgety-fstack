"use client";

import { startTransition, useActionState, useState, type ReactNode } from "react";
import { FormMessage } from "@/components/auth/FormMessage";
import { FieldErrors } from "@/components/common/FieldErrors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveTreeAction, type TreeState } from "@/actions/budgets";
import { fromCents, toCents, treeTotals } from "@/lib/domain/budgetTree";
import type { CategoryKind } from "@/lib/domain/budgets";
import { formatMoney } from "@/lib/domain/entities";
import { cn } from "@/lib/utils";

export type TreeRow = {
  id: string;
  name: string;
  kind: CategoryKind;
  // What the user typed, or "" when the category is just its details.
  monthly: string;
  // What its details plan per month (D-148: part of the amount).
  detailMonthly: string;
};

type BudgetTreeProps = {
  budgetId: string;
  currency: string;
  locale: string;
  rows: TreeRow[];
  // The savings goal spread over the budget's months.
  goalMonthly: string;
  editable: boolean;
};

const GROUPS: { kind: CategoryKind; title: string; add: string; example: string }[] = [
  { kind: "income", title: "Income", add: "New income category", example: "Freelance" },
  { kind: "expense", title: "Expenses", add: "New expense category", example: "Pets" },
];

// S-11 "Monthly plan" (PL-02, D-148): income and expense categories, each with one monthly amount, and the
// totals as you type. Details (items with a payor or provider) are part of a category's amount.
export function BudgetTree({
  budgetId,
  currency,
  locale,
  rows,
  goalMonthly,
  editable,
}: BudgetTreeProps): ReactNode {
  const [state, formAction, pending] = useActionState<TreeState, FormData>(saveTreeAction, {});
  // What the user typed since the page loaded; rows added by a save start from their saved amount.
  const [typed, setTyped] = useState<Record<string, string>>({});
  // The new-category fields empty themselves once a save added the category (the row count changes).
  const [added, setAdded] = useState({ rows: rows.length, income: "", expense: "" });
  const adding = added.rows === rows.length ? added : { rows: rows.length, income: "", expense: "" };
  const money = (amount: string) => formatMoney(amount, currency, locale);
  const typedOf = (row: TreeRow) => typed[row.id] ?? row.monthly;
  const valueOf = (row: TreeRow) => typedOf(row) || row.detailMonthly;
  const totals = treeTotals([
    ...rows.map((r) => ({ kind: r.kind, monthly: valueOf(r) })),
    { kind: "income", monthly: adding.income },
    { kind: "expense", monthly: adding.expense },
  ]);
  const left = toCents(totals.left);
  const short = toCents(goalMonthly) - left;
  const errors = state.errors ?? {};

  return (
    <section aria-labelledby="budget-plan" className="flex flex-col gap-4 rounded-xl border p-4 sm:p-5">
      <div className="flex flex-col gap-1">
        <h2 id="budget-plan" className="text-lg font-semibold">
          Monthly plan
        </h2>
        <p className="text-sm text-muted-foreground">
          Put money in each category. Details you add to a category are part of its amount.
        </p>
      </div>
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          startTransition(() => formAction(data));
        }}
      >
        <input type="hidden" name="budgetId" value={budgetId} />
        <FormMessage message={state.error} tone="error" />
        <FormMessage message={state.message} tone="success" />
        <div className="grid gap-5 lg:grid-cols-2">
          {GROUPS.map((group) => {
            const shown = rows.filter((r) => r.kind === group.kind);
            const groupTotal = group.kind === "income" ? totals.income : totals.expense;
            return (
              <fieldset key={group.kind} className="flex min-w-0 flex-col gap-2">
                <legend className="flex w-full items-baseline justify-between gap-2 pb-1">
                  <span className="font-medium">{group.title}</span>
                  <span
                    className="text-sm text-muted-foreground tabular-nums"
                    data-testid={`tree-total-${group.kind}`}
                  >
                    {money(groupTotal)} a month
                  </span>
                </legend>
                <ul
                  className="flex flex-col divide-y rounded-lg border"
                  aria-label={`${group.title} categories`}
                >
                  {shown.length === 0 ? (
                    <li className="px-3 py-2.5 text-sm text-muted-foreground">No categories yet.</li>
                  ) : null}
                  {shown.map((row) => {
                    const field = `amount.${row.id}`;
                    const detail = toCents(row.detailMonthly) > 0;
                    const over =
                      detail && typedOf(row) !== "" && toCents(typedOf(row)) < toCents(row.detailMonthly);
                    const hintId = `${field}-hint`;
                    return (
                      <li
                        key={row.id}
                        className="flex flex-col gap-1 px-3 py-2.5"
                        data-testid="tree-category"
                      >
                        <div className="flex items-center gap-3">
                          <Label htmlFor={field} className="min-w-0 flex-1 truncate font-normal">
                            {row.name}
                          </Label>
                          <Input
                            id={field}
                            name={field}
                            inputMode="decimal"
                            disabled={!editable}
                            defaultValue={row.monthly}
                            placeholder={detail ? row.detailMonthly : "0.00"}
                            onChange={(e) => setTyped((t) => ({ ...t, [row.id]: e.target.value }))}
                            aria-describedby={
                              [detail ? hintId : null, errors[field] ? `${field}-errors` : null]
                                .filter(Boolean)
                                .join(" ") || undefined
                            }
                            aria-invalid={errors[field] ? true : undefined}
                            className="w-32 text-right tabular-nums"
                          />
                        </div>
                        {detail ? (
                          <p
                            id={hintId}
                            className={cn("text-xs", over ? "text-destructive" : "text-muted-foreground")}
                          >
                            {over
                              ? `Its details already plan ${money(row.detailMonthly)} a month.`
                              : `Includes ${money(row.detailMonthly)} a month in details.`}
                          </p>
                        ) : null}
                        <FieldErrors id={`${field}-errors`} errors={errors[field]} />
                      </li>
                    );
                  })}
                </ul>
                {editable ? (
                  <div className="flex items-start gap-2">
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <Label htmlFor={`newName.${group.kind}`} className="text-xs text-muted-foreground">
                        {group.add}
                      </Label>
                      <Input
                        key={`newName.${group.kind}:${rows.length}`}
                        id={`newName.${group.kind}`}
                        name={`newName.${group.kind}`}
                        placeholder={group.example}
                        aria-invalid={errors[`newName.${group.kind}`] ? true : undefined}
                        aria-describedby={
                          errors[`newName.${group.kind}`] ? `newName.${group.kind}-errors` : undefined
                        }
                      />
                      <FieldErrors
                        id={`newName.${group.kind}-errors`}
                        errors={errors[`newName.${group.kind}`]}
                      />
                    </div>
                    <div className="flex w-32 flex-col gap-1">
                      <Label htmlFor={`newAmount.${group.kind}`} className="text-xs text-muted-foreground">
                        Monthly amount
                      </Label>
                      <Input
                        key={`newAmount.${group.kind}:${rows.length}`}
                        id={`newAmount.${group.kind}`}
                        name={`newAmount.${group.kind}`}
                        inputMode="decimal"
                        placeholder="0.00"
                        className="text-right tabular-nums"
                        onChange={(e) => setAdded({ ...adding, [group.kind]: e.target.value })}
                        aria-invalid={errors[`newAmount.${group.kind}`] ? true : undefined}
                        aria-describedby={
                          errors[`newAmount.${group.kind}`] ? `newAmount.${group.kind}-errors` : undefined
                        }
                      />
                      <FieldErrors
                        id={`newAmount.${group.kind}-errors`}
                        errors={errors[`newAmount.${group.kind}`]}
                      />
                    </div>
                  </div>
                ) : null}
              </fieldset>
            );
          })}
        </div>
        <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm" aria-live="polite" data-testid="tree-left">
            <span className="font-medium tabular-nums">{money(totals.left)}</span>{" "}
            <span className="text-muted-foreground">left each month</span>
            <span className={cn("block text-xs", short > 0 ? "text-destructive" : "text-primary")}>
              {short > 0
                ? `${money(fromCents(short))} a month short of your savings goal`
                : "Enough for your savings goal"}
            </span>
          </p>
          {editable ? (
            <Button type="submit" disabled={pending} aria-busy={pending}>
              {pending ? "Saving…" : "Save plan"}
            </Button>
          ) : null}
        </div>
      </form>
    </section>
  );
}
