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
  refresh: () => Promise<{ message?: string; error?: string; syncedAt?: string }>;
  disconnect: () => Promise<{ error?: string }>;
};

// S-20 (F-20): connect a bank through Plaid Link (Sandbox, AC-20.1), Refresh (AC-20.3), Disconnect (AC-20.4).
// While linking, a line with moving dots joins Budgety and the bank; once linked, the accounts appear as a star
// around Budgety, each spoke drawing out in turn. In fake mode (CI, D-079) Plaid Link isn't opened: the fake
// Sandbox item is linked directly.
export function BankConnection({
  connection,
  locale,
  fake,
  actions,
}: {
  connection: BankConnectionView | null;
  locale: string;
  fake: boolean;
  actions: BankActions;
}): ReactNode {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>(connection ? "connected" : "idle");
  const [bank, setBank] = useState<BankConnectionView | null>(connection);
  const [justConnected, setJustConnected] = useState(false);
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [institution, setInstitution] = useState("your bank");
  const [message, setMessage] = useState<string | null>(null);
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
    setBank(result.view);
    setMessage(result.message ?? null);
    setJustConnected(true);
    setPhase("connected");
    router.refresh();
  };

  const connect = async () => {
    setError(null);
    setPhase("connecting");
    if (fake) {
      setInstitution("First Platypus Bank");
      await finish("fake-public-sandbox");
      return;
    }
    const result = await actions.createLinkToken();
    if (!result.token) return fail(result.error ?? "We couldn't start the connection.");
    setLinkToken(result.token);
  };

  if (phase === "connected" && bank)
    return (
      <ConnectedBank
        bank={bank}
        locale={locale}
        animate={justConnected}
        message={message}
        actions={actions}
        onRefreshed={(syncedAt) => setBank({ ...bank, lastSyncedAt: syncedAt })}
        onDisconnected={() => {
          setBank(null);
          setJustConnected(false);
          setMessage(null);
          setPhase("idle");
          router.refresh();
        }}
      />
    );

  const busy = phase !== "idle";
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
      const result = await actions.refresh();
      if (result.error) return setError(result.error);
      setNote(result.message ?? null);
      if (result.syncedAt) onRefreshed(new Date(result.syncedAt));
      router.refresh();
    });
  const disconnect = () =>
    startDisconnect(async () => {
      setError(null);
      const result = await actions.disconnect();
      if (result.error) return setError(result.error);
      onDisconnected();
    });
  const synced = bank.lastSyncedAt
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(bank.lastSyncedAt)
    : "never";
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
      <AccountStar accounts={bank.accounts} animate={animate} />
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

// Budgety in the middle, one spoke per account, on a fixed square so spokes are true lengths. Nodes start at the
// top and go clockwise; labels sit on the outer side of each node so spokes never cross them.
const STAGE = 288;
const RADIUS = 100;
const MAX_NODES = 6;

function AccountStar({
  accounts,
  animate,
}: {
  accounts: BankConnectionView["accounts"];
  animate: boolean;
}): ReactNode {
  const c = STAGE / 2;
  // More than six crowd the star: five, then one "+N more" node (every account still gets its own review).
  const shown: BankConnectionView["accounts"] =
    accounts.length > MAX_NODES
      ? [
          ...accounts.slice(0, MAX_NODES - 1),
          { name: `+${accounts.length - MAX_NODES + 1} more`, mask: null, kind: "other" },
        ]
      : accounts;
  const nodes = shown.map((account, index) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / shown.length;
    return {
      account,
      x: c + RADIUS * Math.cos(angle),
      y: c + RADIUS * Math.sin(angle),
      upper: Math.sin(angle) < -0.2,
    };
  });
  const delay = (index: number) => (animate ? { animationDelay: `${(index + 1) * STEP}s` } : undefined);
  return (
    <div className="flex justify-center rounded-lg bg-muted/50 py-2" data-testid="account-star">
      <div className="relative shrink-0" style={{ width: STAGE, height: STAGE }}>
        <svg
          aria-hidden
          className="absolute inset-0"
          width={STAGE}
          height={STAGE}
          viewBox={`0 0 ${STAGE} ${STAGE}`}
        >
          {nodes.map((node, index) => (
            <line
              key={node.account.name}
              x1={c}
              y1={c}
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
        <div className="absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
            <PiggyBank aria-hidden className="size-7" />
          </span>
          <span className="rounded bg-background/80 px-1 text-xs font-medium">Budgety</span>
        </div>
        <ul aria-label="Connected accounts">
          {nodes.map((node, index) => {
            const Icon = KIND_ICON[node.account.kind];
            return (
              <li
                key={node.account.name}
                className={cn(
                  "absolute flex w-28 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 text-center",
                  node.upper && "flex-col-reverse",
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
                <span className="flex flex-col text-xs leading-tight">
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
