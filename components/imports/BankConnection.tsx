"use client";

import type { ReactNode } from "react";
import { LandmarkIcon, RefreshCwIcon } from "lucide-react";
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
import type { BankConnectionView } from "@/lib/domain/offers";

// S-20 (F-20): connect a bank through Plaid Link (Sandbox, AC-20.1), Refresh (AC-20.3), Disconnect (AC-20.4).
// Sample screens: the buttons don't call Plaid yet.
export function BankConnection({
  connection,
  locale,
}: {
  connection: BankConnectionView | null;
  locale: string;
}): ReactNode {
  if (!connection) {
    return (
      <section
        aria-labelledby="bank-heading"
        className="flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center"
      >
        <LandmarkIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
        <div className="flex flex-1 flex-col gap-1 text-sm">
          <h2 id="bank-heading" className="font-medium">
            Connect a bank
          </h2>
          <p className="text-muted-foreground">
            Import accounts and up to 12 months of transactions. You review them before anything is added.
          </p>
          <p className="text-xs text-muted-foreground">
            Test mode: Plaid Sandbox banks only, no real accounts.
          </p>
        </div>
        <Button type="button" className="shrink-0" data-testid="connect-bank">
          Connect bank
        </Button>
      </section>
    );
  }
  const synced = connection.lastSyncedAt
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(
        connection.lastSyncedAt,
      )
    : "never";
  return (
    <section
      aria-labelledby="bank-heading"
      className="flex flex-col gap-4 rounded-xl border p-4"
      data-testid="bank-connection"
    >
      <div className="flex items-start gap-3">
        <LandmarkIcon aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        <div className="flex flex-1 flex-col gap-1 text-sm">
          <h2 id="bank-heading" className="font-medium">
            {connection.institution}
          </h2>
          <p className="text-muted-foreground">Last refreshed {synced}</p>
        </div>
        <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">Sandbox</span>
      </div>
      <ul aria-label="Connected accounts" className="flex flex-col divide-y rounded-lg border text-sm">
        {connection.accounts.map((account) => (
          <li key={account.name} className="flex justify-between px-3 py-2">
            <span>{account.name}</span>
            {account.mask ? (
              <span className="text-muted-foreground tabular-nums">•••• {account.mask}</span>
            ) : null}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" data-testid="refresh-bank">
          <RefreshCwIcon aria-hidden />
          Refresh
        </Button>
        <Dialog>
          <DialogTrigger render={<Button type="button" variant="outline" />}>Disconnect</DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Disconnect {connection.institution}?</DialogTitle>
              <DialogDescription>
                Budgety stops reading this bank and revokes its access. Accounts and transactions already
                imported stay.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
              <DialogClose render={<Button type="button" variant="destructive" />}>Disconnect</DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </section>
  );
}
