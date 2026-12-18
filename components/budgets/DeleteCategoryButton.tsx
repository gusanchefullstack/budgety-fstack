"use client";

import type { ReactNode } from "react";
import { Trash2Icon } from "lucide-react";
import { deleteCategoryAction } from "@/actions/budgets";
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

// Deleting a category removes its items and their buckets; allocated transactions become unallocated.
export function DeleteCategoryButton({
  budgetId,
  id,
  name,
}: {
  budgetId: string;
  id: string;
  name: string;
}): ReactNode {
  return (
    <Dialog>
      <DialogTrigger
        render={<Button variant="ghost" size="icon-sm" aria-label={`Delete category ${name}`} />}
      >
        <Trash2Icon aria-hidden />
      </DialogTrigger>
      <DialogContent>
        <form action={deleteCategoryAction} className="flex flex-col gap-4">
          <input type="hidden" name="budgetId" value={budgetId} />
          <input type="hidden" name="id" value={id} />
          <DialogHeader>
            <DialogTitle>Delete {name}?</DialogTitle>
            <DialogDescription>
              Its items and their buckets are deleted too. Transactions in them stay, unallocated.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <DialogClose render={<Button type="submit" variant="destructive" />}>Delete category</DialogClose>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
