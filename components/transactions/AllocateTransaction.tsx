"use client";

import { useActionState, type ReactNode } from "react";
import { allocateTransactionAction } from "@/actions/transactions";
import { FormMessage } from "@/components/auth/FormMessage";
import { NativeSelect, type SelectOption } from "@/components/common/NativeSelect";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

// D-095: a Needs-review transaction is allocated by hand: pick an item of the budget covering its date; the
// bucket follows from the date. (P8 adds the AG-02 suggestion next to this.)
export function AllocateTransaction({
  id,
  budgetName,
  items,
}: {
  id: string;
  budgetName: string;
  items: SelectOption[];
}): ReactNode {
  const [state, formAction, pending] = useActionState(allocateTransactionAction, {});
  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={id} />
      <FormMessage message={state.error} tone="error" />
      <FormMessage message={state.message} tone="success" />
      <div className="flex flex-col gap-2">
        <Label htmlFor="itemId">Item in {budgetName}</Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <NativeSelect
            id="itemId"
            name="itemId"
            options={items}
            placeholder="Choose an item"
            defaultValue=""
          />
          <Button type="submit" disabled={pending} className="shrink-0">
            Allocate
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          The bucket is the one that contains the transaction&apos;s date.
        </p>
      </div>
    </form>
  );
}
