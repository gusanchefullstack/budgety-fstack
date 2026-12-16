"use client";

import { useActionState, type ReactNode } from "react";
import { requestPasswordResetAction, type FormState } from "@/actions/auth";
import { FormField } from "@/components/auth/FormField";
import { FormMessage } from "@/components/auth/FormMessage";
import { SubmitButton } from "@/components/auth/SubmitButton";

export function ForgotPasswordForm(): ReactNode {
  const [state, formAction] = useActionState<FormState, FormData>(requestPasswordResetAction, {});
  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <FormMessage message={state.message} tone="success" />
      <FormField
        name="email"
        label="Email"
        type="email"
        autoComplete="email"
        errors={state.fieldErrors?.email}
        defaultValue={state.email}
      />
      <SubmitButton pendingLabel="Sending…">Send reset link</SubmitButton>
    </form>
  );
}
