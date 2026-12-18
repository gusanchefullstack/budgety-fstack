"use client";

import { useActionState, useTransition, type ReactNode } from "react";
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
import type { DeleteState } from "@/lib/forms/formData";

type EntityDangerZoneProps = {
  id: string;
  noun: string;
  archived: boolean;
  archiveAction: (id: string, archived: boolean) => Promise<void>;
  deleteAction: (state: DeleteState, formData: FormData) => Promise<DeleteState>;
};

// Archive / restore (AC-09.4, AC-10.4, AC-11.4) and delete, which the server refuses when transactions
// use the entity (AC-09.3, AC-10.3, AC-11.3). The refusal shows next to the buttons, not in the dialog.
export function EntityDangerZone({
  id,
  noun,
  archived,
  archiveAction,
  deleteAction,
}: EntityDangerZoneProps): ReactNode {
  const [archiving, startArchive] = useTransition();
  const [state, formAction, deleting] = useActionState(deleteAction, {});

  return (
    <div className="flex flex-col gap-3">
      <FormMessage message={state.error} tone="error" />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={archiving}
          onClick={() => startArchive(() => archiveAction(id, !archived))}
        >
          {archived ? `Restore ${noun}` : `Archive ${noun}`}
        </Button>
        <Dialog>
          <DialogTrigger render={<Button variant="destructive" />}>Delete {noun}</DialogTrigger>
          <DialogContent>
            <form action={formAction} className="flex flex-col gap-4">
              <input type="hidden" name="id" value={id} />
              <DialogHeader>
                <DialogTitle>Delete this {noun}?</DialogTitle>
                <DialogDescription>
                  This can&apos;t be undone. A {noun} that has transactions can only be archived.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
                <DialogClose render={<Button type="submit" variant="destructive" disabled={deleting} />}>
                  Delete
                </DialogClose>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
