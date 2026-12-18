"use client";

import { startTransition, useActionState, useRef, type ReactNode } from "react";
import { PlusIcon } from "lucide-react";
import { addCategoryAction } from "@/actions/budgets";
import { FormMessage } from "@/components/auth/FormMessage";
import { FieldErrors } from "@/components/common/FieldErrors";
import { NativeSelect } from "@/components/common/NativeSelect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { needsWantsSavings, needsWantsSavingsLabels, type CategoryKind } from "@/lib/domain/budgets";

type AddCategoryFormProps = { budgetId: string; kind: CategoryKind; noun: string };

// S-11: add an income or expense category; expenses can carry a 50/30/20 class (spec § 6.1).
export function AddCategoryForm({ budgetId, kind, noun }: AddCategoryFormProps): ReactNode {
  const [state, formAction, pending] = useActionState(addCategoryAction, {});
  const form = useRef<HTMLFormElement>(null);
  const nameId = `new-${kind}-category`;
  const errors = state.errors as Record<string, string[] | undefined> | undefined;

  return (
    <form
      ref={form}
      noValidate
      className="flex flex-col gap-2 rounded-xl border border-dashed p-3"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      <input type="hidden" name="budgetId" value={budgetId} />
      <input type="hidden" name="kind" value={kind} />
      <FormMessage message={state.error} tone="error" />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex flex-1 flex-col gap-2">
          <Label htmlFor={nameId}>New {noun} category</Label>
          <Input
            id={nameId}
            name="name"
            autoComplete="off"
            placeholder={kind === "income" ? "Salary" : "Housing"}
            aria-invalid={errors?.name?.length ? true : undefined}
            aria-describedby={errors?.name?.length ? `${nameId}-errors` : undefined}
          />
        </div>
        {kind === "expense" ? (
          <div className="flex flex-col gap-2 sm:w-36">
            <Label htmlFor={`${nameId}-class`}>50/30/20</Label>
            <NativeSelect
              id={`${nameId}-class`}
              name="needsWantsSavings"
              placeholder="None"
              options={needsWantsSavings.map((value) => ({ value, label: needsWantsSavingsLabels[value] }))}
            />
          </div>
        ) : null}
        <Button type="submit" variant="outline" disabled={pending}>
          <PlusIcon aria-hidden />
          Add category
        </Button>
      </div>
      <FieldErrors id={`${nameId}-errors`} errors={errors?.name} />
      <FormMessage message={state.message} tone="success" />
    </form>
  );
}
