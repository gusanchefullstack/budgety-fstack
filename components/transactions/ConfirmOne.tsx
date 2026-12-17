"use client";

import { useActionState, type ReactNode } from "react";
import { confirmTransactionsAction } from "@/actions/transactions";
import { FormMessage } from "@/components/auth/FormMessage";
import { Button } from "@/components/ui/button";

// AC-18.5: an imported transaction counts (balances, allocation rule) only once the user confirms it.
export function ConfirmOne({ id }: { id: string }): ReactNode {
  const [state, formAction, pending] = useActionState(confirmTransactionsAction, {});
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="ids" value={id} />
      <FormMessage message={state.error} tone="error" />
      <FormMessage message={state.message} tone="success" />
      <Button type="submit" disabled={pending} className="self-start">
        Confirm transaction
      </Button>
    </form>
  );
}
