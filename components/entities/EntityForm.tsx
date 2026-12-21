"use client";

import Link from "next/link";
import { startTransition, useActionState, type ReactNode } from "react";
import { FormMessage } from "@/components/auth/FormMessage";
import { FieldErrors } from "@/components/common/FieldErrors";
import { NativeSelect, type SelectOption } from "@/components/common/NativeSelect";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { EntityFormState } from "@/lib/forms/formData";
import { cn } from "@/lib/utils";

export type EntityFieldSpec = {
  name: string;
  label: string;
  kind: "text" | "select" | "amount";
  required?: boolean;
  options?: SelectOption[];
  placeholder?: string;
  hint?: string;
  autoComplete?: string;
  wide?: boolean;
};

type EntityFormProps = {
  action: (state: EntityFormState<string>, formData: FormData) => Promise<EntityFormState<string>>;
  fields: EntityFieldSpec[];
  defaults: Record<string, string>;
  id?: string;
  submitLabel: string;
  cancelHref: string;
  // D-147: set inside a setup step, so the save returns to it.
  returnTo?: string;
};

// S-15 / S-17 / S-19 forms (F-09 – F-11). Submitting through a transition keeps React from resetting the
// fields after a rejected save, so the user only fixes what's flagged.
export function EntityForm({
  action,
  fields,
  defaults,
  id,
  submitLabel,
  cancelHref,
  returnTo,
}: EntityFormProps): ReactNode {
  const [state, formAction, pending] = useActionState(action, {});
  const values = { ...defaults, ...state.values };
  const errors = state.errors ?? {};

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
      {id ? <input type="hidden" name="id" value={id} /> : null}
      {returnTo ? <input type="hidden" name="returnTo" value={returnTo} /> : null}
      <FormMessage message={state.error} tone="error" />
      <FormMessage message={state.message} tone="success" />
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((field) => {
          const fieldErrors = (errors as Record<string, string[] | undefined>)[field.name];
          const errorId = `${field.name}-errors`;
          const hintId = `${field.name}-hint`;
          const describedBy =
            [field.hint ? hintId : null, fieldErrors?.length ? errorId : null].filter(Boolean).join(" ") ||
            undefined;
          const common = {
            id: field.name,
            name: field.name,
            "aria-invalid": fieldErrors?.length ? true : undefined,
            "aria-describedby": describedBy,
            "aria-required": field.required || undefined,
          };
          // key = value: a saved or rejected submit re-renders the field with what the user sent.
          const value = values[field.name] ?? "";
          return (
            <div key={field.name} className={cn("flex flex-col gap-2", field.wide && "sm:col-span-2")}>
              <Label htmlFor={field.name}>
                {field.label}
                {field.required ? " *" : ""}
              </Label>
              {field.kind === "select" ? (
                <NativeSelect
                  {...common}
                  key={`${field.name}:${value}`}
                  defaultValue={value}
                  options={field.options ?? []}
                  placeholder={field.placeholder ?? "Choose…"}
                />
              ) : (
                <Input
                  {...common}
                  key={`${field.name}:${value}`}
                  type="text"
                  inputMode={field.kind === "amount" ? "decimal" : undefined}
                  autoComplete={field.autoComplete ?? "off"}
                  placeholder={field.placeholder}
                  defaultValue={value}
                />
              )}
              {field.hint ? (
                <p id={hintId} className="text-xs text-muted-foreground">
                  {field.hint}
                </p>
              ) : null}
              <FieldErrors id={errorId} errors={fieldErrors} />
            </div>
          );
        })}
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href={cancelHref} className={buttonVariants({ variant: "outline" })}>
          Cancel
        </Link>
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
