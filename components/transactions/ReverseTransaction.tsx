"use client";

import { useActionState, type ReactNode } from "react";
import { reverseTransactionAction } from "@/actions/transactions";
import { FormMessage } from "@/components/auth/FormMessage";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

// AC-16.4 (flow 6): Reverse asks for confirmation, then creates the linked opposite transaction in the same
// bucket, so the pair nets to 0.
export function ReverseTransaction({ id, summary }: { id: string; summary: string }): ReactNode {
  const [state, formAction, pending] = useActionState(reverseTransactionAction, {});
  return (
    <div className="flex flex-col gap-3">
      <FormMessage message={state.error} tone="error" />
      <FormMessage message={state.message} tone="success" />
      <Dialog>
        <DialogTrigger render={<Button variant="outline" className="self-start" />}>Reverse</DialogTrigger>
        <DialogContent>
          <form action={formAction} className="flex flex-col gap-4">
            <input type="hidden" name="id" value={id} />
            <DialogHeader>
              <DialogTitle>Reverse this transaction?</DialogTitle>
              <DialogDescription>
                A reversal of {summary} is recorded today in the same bucket, so the two cancel out. Allocated
                transactions can&apos;t be edited or deleted; this is how you correct one.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
              <DialogClose render={<Button type="submit" disabled={pending} />}>Reverse</DialogClose>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
