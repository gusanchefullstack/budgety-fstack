"use client";

import { useActionState, type ReactNode } from "react";
import { changePasswordAction, type PasswordState } from "@/actions/profile";
import { FormField } from "@/components/auth/FormField";
import { FormMessage } from "@/components/auth/FormMessage";
import { SubmitButton } from "@/components/auth/SubmitButton";
import { PASSWORD_MIN_LENGTH } from "@/lib/domain/password";

export function ChangePasswordForm(): ReactNode {
  const [state, formAction] = useActionState<PasswordState, FormData>(changePasswordAction, {});
  return (
    <form
      action={formAction}
      noValidate
      className="flex flex-col gap-4"
      key={state.success ? "done" : "editing"}
    >
      <FormMessage message={state.message} tone={state.success ? "success" : "error"} />
      <FormField
        name="currentPassword"
        label="Current password"
        type="password"
        autoComplete="current-password"
        errors={state.fieldErrors?.currentPassword}
      />
      <FormField
        name="password"
        label="New password"
        type="password"
        autoComplete="new-password"
        hint={`At least ${PASSWORD_MIN_LENGTH} characters with an uppercase letter, a lowercase letter, a digit and a symbol.`}
        errors={state.fieldErrors?.password}
      />
      <SubmitButton pendingLabel="Changing…">Change password</SubmitButton>
    </form>
  );
}
