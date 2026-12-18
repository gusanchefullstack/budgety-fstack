"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { usePlaidLink, type PlaidLinkOnSuccessMetadata } from "react-plaid-link";
import {
  CheckIcon,
  CoinsIcon,
  CreditCardIcon,
  LandmarkIcon,
  PiggyBank,
  RefreshCwIcon,
  WalletIcon,
} from "lucide-react";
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

export type BankActions = {
  createLinkToken: () => Promise<{ token?: string; error?: string }>;
  connect: (publicToken: string) => Promise<{ view?: BankConnectionView; message?: string; error?: string }>;
  refresh: (connectionId: string) => Promise<{ message?: string; error?: string; syncedAt?: string }>;
  disconnect: (connectionId: string) => Promise<{ error?: string }>;
};

// S-20 (F-20): connect banks through Plaid Link (Sandbox, AC-20.1), up to `max` (D-126); each has its own card
// with Refresh (AC-20.3) and Disconnect (AC-20.4). While linking, a line with moving dots joins Budgety and the
// bank; once linked, its accounts appear as a star around Budgety, each spoke drawing out in turn. In fake mode
// (CI, D-079) Plaid Link isn't opened: a fake Sandbox bank is linked directly.
export function BankConnections({
  connections,
  locale,
  fake,
  max,
  actions,
}: {
  connections: BankConnectionView[];
  locale: string;
  fake: boolean;
  max: number;
  actions: BankActions;
}): ReactNode {
  const router = useRouter();
  const [banks, setBanks] = useState(connections);
  const [fresh, setFresh] = useState<{ id: string; message: string | null } | null>(null);
  return (
    <div className="flex flex-col gap-4">
      {banks.map((bank) => (
        <ConnectedBank
          key={bank.id}
          bank={bank}
          locale={locale}
          animate={fresh?.id === bank.id}
          message={fresh?.id === bank.id ? fresh.message : null}
          actions={actions}
          onRefreshed={(syncedAt) =>
            setBanks((list) => list.map((b) => (b.id === bank.id ? { ...b, lastSyncedAt: syncedAt } : b)))
          }
          onDisconnected={() => {
            setBanks((list) => list.filter((b) => b.id !== bank.id));
            router.refresh();
          }}
        />
      ))}
      {banks.length < max ? (
        <ConnectCard
          another={banks.length > 0}
          fakeToken={fake ? `fake-public-sandbox-${banks.length + 1}` : null}
          actions={actions}
          onConnected={(view, message) => {
            setBanks((list) => [...list, view]);
            setFresh({ id: view.id, message });
            router.refresh();
          }}
        />
      ) : (
        <p className="text-sm text-muted-foreground" data-testid="bank-limit">
          You&apos;ve connected {max} banks, the most Budgety links. Disconnect one to add another.
        </p>
      )}
    </div>
  );
}

function ConnectCard({
  another,
  fakeToken,
  actions,
  onConnected,
}: {
  another: boolean;
  fakeToken: string | null;
  actions: BankActions;
  onConnected: (view: BankConnectionView, message: string | null) => void;
}): ReactNode {
  const [phase, setPhase] = useState<Phase>("idle");
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [institution, setInstitution] = useState("your bank");
  const [error, setError] = useState<string | null>(null);

  const fail = (text: string) => {
    setError(text);
    setLinkToken(null);
    setPhase("idle");
  };

  const finish = async (publicToken: string) => {
    setPhase("importing");
    const result = await actions.connect(publicToken);
    if (!result.view) return fail(result.error ?? "We couldn't connect the bank.");
    setPhase("idle");
    setInstitution("your bank");
    onConnected(result.view, result.message ?? null);
  };

  const connect = async () => {
    setError(null);
    setPhase("connecting");
    if (fakeToken) {
      await finish(fakeToken);
      return;
    }
    const result = await actions.createLinkToken();
    if (!result.token) return fail(result.error ?? "We couldn't start the connection.");
    setLinkToken(result.token);
  };

  const busy = phase !== "idle";
  return (
    <section
      aria-labelledby="bank-connect-heading"
      className="flex flex-col gap-4 rounded-xl border p-4"
      data-testid="bank-connect"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-1 flex-col gap-1 text-sm">
          <h2 id="bank-connect-heading" className="font-medium">
            {another ? "Connect another bank" : "Connect a bank"}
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
      {error ? (
        <p role="alert" className="text-sm text-destructive" data-testid="bank-error">
          {error}
        </p>
      ) : null}
      {busy ? (
        <div className="flex flex-col gap-3 rounded-lg bg-muted/50 p-4">
          <LinkLine bankLabel={institution} />
          <p role="status" className="text-center text-sm text-muted-foreground" data-testid="bank-status">
            {phase === "connecting"
              ? `Connecting to ${institution}…`
              : "Importing accounts and transactions…"}
          </p>
        </div>
      ) : null}
      {linkToken && phase === "connecting" ? (
        <PlaidLauncher
          token={linkToken}
          onSuccess={(publicToken, metadata) => {
            if (metadata.institution?.name) setInstitution(metadata.institution.name);
            setLinkToken(null);
            void finish(publicToken);
          }}
          onExit={() => {
            setLinkToken(null);
            setPhase("idle");
          }}
        />
      ) : null}
    </section>
  );
}

// Opens Plaid Link as soon as its script is ready; mounted only while linking.
function PlaidLauncher({
  token,
  onSuccess,
  onExit,
}: {
  token: string;
  onSuccess: (publicToken: string, metadata: PlaidLinkOnSuccessMetadata) => void;
  onExit: () => void;
}): ReactNode {
  const opened = useRef(false);
  const { open, ready } = usePlaidLink({
    token,
    onSuccess: (publicToken, metadata) => {
      if (publicToken) onSuccess(publicToken, metadata);
      else onExit();
    },
    onExit: () => onExit(),
  });
  useEffect(() => {
    if (ready && !opened.current) {
      opened.current = true;
      open();
    }
  }, [ready, open]);
  return null;
}

// Budgety ── • • • ── bank: dots travel along the line while Plaid links and imports.
function LinkLine({ bankLabel }: { bankLabel: string }): ReactNode {
  return (
    <div className="flex items-center gap-3" aria-hidden>
      <Badge label="Budgety" className="bg-primary text-primary-foreground">
        <PiggyBank className="size-5" />
      </Badge>
      <div className="relative h-0.5 flex-1">
        <div className="absolute inset-0 rounded-full bg-border" />
        {[0, 0.4, 0.8].map((delay) => (
          <span
            key={delay}
            className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 animate-link-dot rounded-full bg-primary motion-reduce:left-1/2 motion-reduce:animate-none"
            style={{ animationDelay: `${delay}s` }}
          />
        ))}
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
  message,
  actions,
  onRefreshed,
  onDisconnected,
}: {
  bank: BankConnectionView;
  locale: string;
  animate: boolean;
  message: string | null;
  actions: BankActions;
  onRefreshed: (syncedAt: Date) => void;
  onDisconnected: () => void;
}): ReactNode {
  const router = useRouter();
  const [note, setNote] = useState<string | null>(message);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const [disconnecting, startDisconnect] = useTransition();
  const refresh = () =>
    startRefresh(async () => {
      setError(null);
      const result = await actions.refresh(bank.id);
      if (result.error) return setError(result.error);
      setNote(result.message ?? null);
      if (result.syncedAt) onRefreshed(new Date(result.syncedAt));
      router.refresh();
    });
  const disconnect = () =>
    startDisconnect(async () => {
      setError(null);
      const result = await actions.disconnect(bank.id);
      if (result.error) return setError(result.error);
      onDisconnected();
    });
  const synced = bank.lastSyncedAt
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(bank.lastSyncedAt)
    : "never";
  return (
    <section
      aria-labelledby={`bank-${bank.id}`}
      className="flex flex-col gap-4 rounded-xl border p-4"
      data-testid="bank-connection"
    >
      <div className="flex items-start gap-3">
        <div className="flex flex-1 flex-col gap-1 text-sm">
          <h2 id={`bank-${bank.id}`} className="font-medium">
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
      {note ? (
        <p role="status" className="text-sm text-muted-foreground" data-testid="bank-sync-message">
          {note}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive" data-testid="bank-error">
          {error}
        </p>
      ) : null}
      <AccountStar accounts={bank.accounts} institution={bank.institution} animate={animate} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" data-testid="refresh-bank" onClick={refresh} disabled={refreshing}>
          <RefreshCwIcon
            aria-hidden
            className={cn(refreshing && "animate-spin motion-reduce:animate-none")}
          />
          {refreshing ? "Refreshing…" : "Refresh"}
        </Button>
        <Dialog>
          <DialogTrigger render={<Button type="button" variant="outline" disabled={disconnecting} />}>
            Disconnect
          </DialogTrigger>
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
              <DialogClose
                render={<Button type="button" variant="destructive" data-testid="confirm-disconnect" />}
                onClick={disconnect}
              >
                Disconnect
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </section>
  );
}

const KIND_ICON = {
  checking: WalletIcon,
  savings: CoinsIcon,
  credit: CreditCardIcon,
  other: LandmarkIcon,
} as const;
const STEP = 0.35;

// Budgety in the middle, one spoke per account, on a fixed stage so spokes are true lengths. Each account's icon
// sits exactly on the ring; its label goes above it on the upper half and below it on the lower half, so spokes
// never cross a label. Up to six accounts start at the top; seven or eight (D-127) turn the ring by half a step,
// widen it a little and narrow the labels, so no label sits beside a neighbour's icon. The stage is 288 px
// wide, so it fits a 320 px screen.
const STAGE_W = 288;
const ICON_HALF = 20;
const LABEL_ROOM = 48; // three short lines and the gap

const MAX_NODES = 8;
const RING = { regular: { radius: 100, turn: 0 }, dense: { radius: 108, turn: Math.PI / 8 } };

function AccountStar({
  accounts,
  institution,
  animate,
}: {
  accounts: BankConnectionView["accounts"];
  institution: string;
  animate: boolean;
}): ReactNode {
  const cx = STAGE_W / 2;
  // More than eight: seven, then one "+N more" node (every account still gets its own review).
  const shown: BankConnectionView["accounts"] =
    accounts.length > MAX_NODES
      ? [
          ...accounts.slice(0, MAX_NODES - 1),
          { name: `+${accounts.length - MAX_NODES + 1} more`, mask: null, kind: "other" },
        ]
      : accounts;
  const dense = shown.length > 6;
  const ring = dense ? RING.dense : RING.regular;
  const placed = shown.map((account, index) => {
    const angle = -Math.PI / 2 + ring.turn + (index * 2 * Math.PI) / shown.length;
    return {
      account,
      x: cx + ring.radius * Math.cos(angle),
      dy: ring.radius * Math.sin(angle),
      upper: Math.sin(angle) < -0.2,
    };
  });
  // The stage is as tall as what's on it: the highest label to the lowest one (and Budgety's own label).
  const top = Math.min(-36, ...placed.map((n) => n.dy - ICON_HALF - (n.upper ? LABEL_ROOM : 0)));
  const bottom = Math.max(48, ...placed.map((n) => n.dy + ICON_HALF + (n.upper ? 0 : LABEL_ROOM)));
  const cy = -top;
  const STAGE_H = Math.ceil(bottom - top);
  const nodes = placed.map((n) => ({ ...n, y: cy + n.dy }));
  const delay = (index: number) => (animate ? { animationDelay: `${(index + 1) * STEP}s` } : undefined);
  return (
    <div className="flex justify-center rounded-lg bg-muted/50 py-3" data-testid="account-star">
      <div className="relative shrink-0" style={{ width: STAGE_W, height: STAGE_H }}>
        <svg
          aria-hidden
          className="absolute inset-0"
          width={STAGE_W}
          height={STAGE_H}
          viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
        >
          {nodes.map((node, index) => (
            <line
              key={node.account.name}
              x1={cx}
              y1={cy}
              x2={node.x}
              y2={node.y}
              pathLength={1}
              strokeDasharray="1"
              strokeWidth={2}
              strokeLinecap="round"
              className={cn("stroke-success/60", animate && "animate-draw-spoke motion-reduce:animate-none")}
              style={delay(index)}
            />
          ))}
        </svg>
        <div
          className="absolute flex -translate-x-1/2 flex-col items-center gap-1"
          style={{ left: cx, top: cy - 28 }}
        >
          <span className="flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
            <PiggyBank aria-hidden className="size-7" />
          </span>
          <span className="rounded bg-background/80 px-1 text-xs font-medium">Budgety</span>
        </div>
        <ul aria-label={`Connected accounts at ${institution}`}>
          {nodes.map((node, index) => {
            const Icon = KIND_ICON[node.account.kind];
            return (
              <li
                key={node.account.name}
                className={cn(
                  "absolute size-10 -translate-x-1/2 -translate-y-1/2",
                  animate &&
                    "animate-in fade-in zoom-in-50 fill-mode-both duration-500 motion-reduce:animate-none",
                )}
                style={{ left: node.x, top: node.y, ...delay(index) }}
              >
                <span className="relative flex size-10 items-center justify-center rounded-full border-2 border-success bg-background">
                  <Icon aria-hidden className="size-5 text-foreground" />
                  <span className="absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full bg-success text-primary-foreground">
                    <CheckIcon aria-hidden className="size-2.5" />
                  </span>
                </span>
                <span
                  className={cn(
                    "absolute left-1/2 flex -translate-x-1/2 flex-col text-center leading-tight",
                    node.upper ? "bottom-full mb-1" : "top-full mt-1",
                    dense ? "w-[72px] text-[11px]" : "w-28 text-xs",
                  )}
                >
                  <span className="font-medium">{node.account.name}</span>
                  {node.account.mask ? (
                    <span className="text-muted-foreground tabular-nums">
                      <span className="sr-only">ending in </span>
                      <span aria-hidden>•••• </span>
                      {node.account.mask}
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
