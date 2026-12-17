"use client";

import { useActionState, useState, type ReactNode } from "react";
import { deleteAccountAction, type DeleteState } from "@/actions/account";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DELETE_CONFIRMATION, canConfirmDeletion } from "@/lib/domain/account";

// AC-08.3: the delete button stays disabled until the user types DELETE.
export function DeleteAccountDialog(): ReactNode {
  const [typed, setTyped] = useState("");
  const [state, formAction, pending] = useActionState<DeleteState, FormData>(deleteAccountAction, {});

  return (
    <Dialog onOpenChange={(open) => (open ? undefined : setTyped(""))}>
      <DialogTrigger render={<Button variant="destructive" />}>Delete account</DialogTrigger>
      <DialogContent>
        <form action={formAction} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Delete your account?</DialogTitle>
            <DialogDescription>
              This permanently deletes your profile, budgets, transactions, files and everything else. It
              can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          <FormMessage message={state.error} tone="error" />
          <div className="flex flex-col gap-2">
            <Label htmlFor="confirmation">Type {DELETE_CONFIRMATION} to confirm</Label>
            <Input
              id="confirmation"
              name="confirmation"
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </div>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" variant="destructive" disabled={!canConfirmDeletion(typed) || pending}>
              {pending ? "Deleting…" : "Delete my account"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
