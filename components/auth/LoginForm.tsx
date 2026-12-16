"use client";

import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { signInAction, type FormState } from "@/actions/auth";
import { FormField } from "@/components/auth/FormField";
import { FormMessage } from "@/components/auth/FormMessage";
import { SubmitButton } from "@/components/auth/SubmitButton";

type LoginFormProps = { returnTo: string | null };

export function LoginForm({ returnTo }: LoginFormProps): ReactNode {
  const [state, formAction] = useActionState<FormState, FormData>(signInAction, {});
  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <FormMessage message={state.message} tone="error" />
      <input type="hidden" name="returnTo" value={returnTo ?? ""} />
      <FormField name="email" label="Email" type="email" autoComplete="email" defaultValue={state.email} />
      <FormField name="password" label="Password" type="password" autoComplete="current-password" />
      <Link
        href="/forgot-password"
        className="self-end text-sm text-primary underline-offset-4 hover:underline"
      >
        Forgot password?
      </Link>
      <SubmitButton pendingLabel="Logging in…">Log in</SubmitButton>
    </form>
  );
}
