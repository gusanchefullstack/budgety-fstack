"use client";

import { useActionState, type ReactNode } from "react";
import { signUpAction, type FormState } from "@/actions/auth";
import { FormField } from "@/components/auth/FormField";
import { FormMessage } from "@/components/auth/FormMessage";
import { SubmitButton } from "@/components/auth/SubmitButton";
import { PASSWORD_MIN_LENGTH } from "@/lib/domain/password";

export function SignUpForm(): ReactNode {
  const [state, formAction] = useActionState<FormState, FormData>(signUpAction, {});
  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <FormMessage message={state.message} tone="error" />
      <FormField
        name="email"
        label="Email"
        type="email"
        autoComplete="email"
        errors={state.fieldErrors?.email}
        defaultValue={state.email}
      />
      <FormField
        name="password"
        label="Password"
        type="password"
        autoComplete="new-password"
        errors={state.fieldErrors?.password}
        hint={`At least ${PASSWORD_MIN_LENGTH} characters with an uppercase letter, a lowercase letter, a digit and a symbol.`}
      />
      <SubmitButton pendingLabel="Creating account…">Create account</SubmitButton>
    </form>
  );
}
