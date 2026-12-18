"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CheckIcon, LandmarkIcon, PiggyBank, RefreshCwIcon } from "lucide-react";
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
import { cn } from "@/lib/utils";

type Phase = "idle" | "connecting" | "importing" | "connected";

// S-20 (F-20): connect a bank through Plaid Link (Sandbox, AC-20.1), Refresh (AC-20.3), Disconnect (AC-20.4).
// While linking, a line with moving dots joins Budgety and the bank; once linked, each account joins in turn.
// Sample screens: `sample` plays the connection instead of opening Plaid Link.
export function BankConnection({
  connection,
  locale,
  sample,
}: {
  connection: BankConnectionView | null;
  locale: string;
  sample: BankConnectionView;
}): ReactNode {
  const [phase, setPhase] = useState<Phase>(connection ? "connected" : "idle");
  const [bank, setBank] = useState<BankConnectionView | null>(connection);
  const [justConnected, setJustConnected] = useState(false);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);

  const connect = () => {
    setPhase("connecting");
    timers.current.push(
      window.setTimeout(() => setPhase("importing"), 2200),
      window.setTimeout(() => {
        setBank({ ...sample, lastSyncedAt: new Date() });
        setJustConnected(true);
        setPhase("connected");
      }, 4400),
    );
  };

  if (phase === "connected" && bank)
    return <ConnectedBank bank={bank} locale={locale} animate={justConnected} />;

  const busy = phase !== "idle";
  const institution = sample.institution;
  return (
    <section
      aria-labelledby="bank-heading"
      className="flex flex-col gap-4 rounded-xl border p-4"
      data-testid="bank-connect"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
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
        {busy ? null : (
          <Button type="button" className="shrink-0" onClick={connect} data-testid="connect-bank">
            Connect bank
          </Button>
        )}
      </div>
      {busy ? (
        <div className="flex flex-col gap-3 rounded-lg bg-muted/50 p-4">
          <LinkLine bankLabel={institution} state="active" />
          <p role="status" className="text-center text-sm text-muted-foreground" data-testid="bank-status">
            {phase === "connecting" ? `Connecting to ${institution}…` : "Importing accounts…"}
          </p>
        </div>
      ) : null}
    </section>
  );
}

// Budgety ── • • • ── bank. "active": dots travel along the line; "done": a solid line with a check.
function LinkLine({ bankLabel, state }: { bankLabel: string; state: "active" | "done" }): ReactNode {
  return (
    <div className="flex items-center gap-3" aria-hidden>
      <Badge label="Budgety" className="bg-primary text-primary-foreground">
        <PiggyBank className="size-5" />
      </Badge>
      <div className="relative h-0.5 flex-1">
        <div className={cn("absolute inset-0 rounded-full", state === "done" ? "bg-success" : "bg-border")} />
        {state === "active" ? (
          [0, 0.4, 0.8].map((delay) => (
            <span
              key={delay}
              className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 animate-link-dot rounded-full bg-primary motion-reduce:left-1/2 motion-reduce:animate-none"
              style={{ animationDelay: `${delay}s` }}
            />
          ))
        ) : (
          <span className="absolute top-1/2 left-1/2 flex size-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-success text-primary-foreground">
            <CheckIcon className="size-3" />
          </span>
        )}
      </div>
      <Badge label={bankLabel} className="bg-secondary text-secondary-foreground">
        <LandmarkIcon className="size-5" />
      </Badge>
    </div>
  );
}

function Badge({
  label,
  className,
  children,
}: {
  label: string;
  className: string;
  children: ReactNode;
}): ReactNode {
  return (
    <div className="flex w-20 shrink-0 flex-col items-center gap-1 text-center">
      <span className={cn("flex size-10 items-center justify-center rounded-xl", className)}>{children}</span>
      <span className="line-clamp-2 text-xs text-muted-foreground">{label}</span>
    </div>
  );
}

function ConnectedBank({
  bank,
  locale,
  animate,
}: {
  bank: BankConnectionView;
  locale: string;
  animate: boolean;
}): ReactNode {
  const synced = bank.lastSyncedAt
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(bank.lastSyncedAt)
    : "never";
  const step = 0.35;
  return (
    <section
      aria-labelledby="bank-heading"
      className="flex flex-col gap-4 rounded-xl border p-4"
      data-testid="bank-connection"
    >
      <div className="flex items-start gap-3">
        <div className="flex flex-1 flex-col gap-1 text-sm">
          <h2 id="bank-heading" className="font-medium">
            {bank.institution}
          </h2>
          <p className="text-muted-foreground">Last refreshed {synced}</p>
        </div>
        <span className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">Sandbox</span>
      </div>
      {animate ? (
        <p role="status" className="text-sm font-medium text-success" data-testid="bank-status">
          Connected: {bank.accounts.length} account{bank.accounts.length === 1 ? "" : "s"} linked to Budgety
        </p>
      ) : null}
      <div className="flex flex-col gap-1 rounded-lg bg-muted/50 p-4">
        <LinkLine bankLabel={bank.institution} state="done" />
        {/* Each account hangs off Budgety: a rail down from the Budgety badge, a connector drawing in, a check. */}
        <ul aria-label="Connected accounts" className="ml-10 flex flex-col">
          {bank.accounts.map((account, index) => (
            <li
              key={account.name}
              className={cn(
                "relative flex items-center py-1.5 text-sm",
                animate &&
                  "animate-in fade-in slide-in-from-left-2 fill-mode-both duration-500 motion-reduce:animate-none",
              )}
              style={animate ? { animationDelay: `${(index + 1) * step}s` } : undefined}
            >
              {/* This account's piece of the rail: down to its connector, and on to the next account. */}
              <span
                aria-hidden
                className={cn(
                  "absolute top-0 left-0 w-0.5 bg-success/60",
                  index === bank.accounts.length - 1 ? "h-1/2" : "h-full",
                )}
              />
              <span
                aria-hidden
                className={cn(
                  "h-0.5 w-5 origin-left bg-success/60",
                  animate && "animate-draw-line motion-reduce:animate-none",
                )}
                style={animate ? { animationDelay: `${(index + 1) * step}s` } : undefined}
              />
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-success text-primary-foreground">
                <CheckIcon aria-hidden className="size-3" />
              </span>
              <span className="ml-2 flex-1">{account.name}</span>
              {account.mask ? (
                <span className="text-muted-foreground tabular-nums">
                  <span className="sr-only">ending in </span>
                  <span aria-hidden>•••• </span>
                  {account.mask}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" data-testid="refresh-bank">
          <RefreshCwIcon aria-hidden />
          Refresh
        </Button>
        <Dialog>
          <DialogTrigger render={<Button type="button" variant="outline" />}>Disconnect</DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Disconnect {bank.institution}?</DialogTitle>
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
