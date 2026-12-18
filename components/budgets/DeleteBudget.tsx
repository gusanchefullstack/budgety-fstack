"use client";

import { useActionState, type ReactNode } from "react";
import { deleteBudgetAction } from "@/actions/budgets";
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

// AC-13.15: deleting asks for confirmation; the budget's transactions stay, unallocated.
export function DeleteBudget({ id, name }: { id: string; name: string }): ReactNode {
  const [state, formAction, deleting] = useActionState(deleteBudgetAction, {});
  return (
    <div className="flex flex-col gap-3">
      <FormMessage message={state.error} tone="error" />
      <Dialog>
        <DialogTrigger render={<Button variant="destructive" className="self-start" />}>
          Delete budget
        </DialogTrigger>
        <DialogContent>
          <form action={formAction} className="flex flex-col gap-4">
            <input type="hidden" name="id" value={id} />
            <DialogHeader>
              <DialogTitle>Delete {name}?</DialogTitle>
              <DialogDescription>
                Its categories, items and buckets are deleted. Your transactions stay, but they are no longer
                allocated to a budget. This can&apos;t be undone.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
              <DialogClose render={<Button type="submit" variant="destructive" disabled={deleting} />}>
                Delete budget
              </DialogClose>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
