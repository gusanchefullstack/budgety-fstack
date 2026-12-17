"use client";

import { useActionState, type ReactNode } from "react";
import { deleteTransactionAction } from "@/actions/transactions";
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

// AC-16.3: Pending and Confirmed transactions can be deleted; the account balance is restored (AC-16.8).
export function DeleteTransaction({ id }: { id: string }): ReactNode {
  const [state, formAction, deleting] = useActionState(deleteTransactionAction, {});
  return (
    <div className="flex flex-col gap-3">
      <FormMessage message={state.error} tone="error" />
      <Dialog>
        <DialogTrigger render={<Button variant="destructive" className="self-start" />}>
          Delete transaction
        </DialogTrigger>
        <DialogContent>
          <form action={formAction} className="flex flex-col gap-4">
            <input type="hidden" name="id" value={id} />
            <DialogHeader>
              <DialogTitle>Delete this transaction?</DialogTitle>
              <DialogDescription>
                Its account balance goes back to what it was. This can&apos;t be undone.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
              <DialogClose render={<Button type="submit" variant="destructive" disabled={deleting} />}>
                Delete transaction
              </DialogClose>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
