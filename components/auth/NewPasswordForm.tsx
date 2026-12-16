"use client";

import { useActionState, type ReactNode } from "react";
import { changeExpiredPasswordAction, type FormState } from "@/actions/auth";
import { FormField } from "@/components/auth/FormField";
import { FormMessage } from "@/components/auth/FormMessage";
import { SubmitButton } from "@/components/auth/SubmitButton";

export function NewPasswordForm(): ReactNode {
  const [state, formAction] = useActionState<FormState, FormData>(changeExpiredPasswordAction, {});
  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <FormMessage message={state.message} tone="error" />
      <FormField
        name="currentPassword"
        label="Current password"
        type="password"
        autoComplete="current-password"
      />
      <FormField
        name="password"
        label="New password"
        type="password"
        autoComplete="new-password"
        errors={state.fieldErrors?.password}
      />
      <SubmitButton pendingLabel="Saving…">Set new password</SubmitButton>
    </form>
  );
}
