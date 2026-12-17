"use client";

import { useActionState, useState, type ReactNode } from "react";
import { confirmTransactionsAction } from "@/actions/transactions";
import { FormMessage } from "@/components/auth/FormMessage";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/domain/dates";
import { transactionTitle, type TransactionView } from "@/lib/domain/transactions";
import { TransactionAmount } from "@/components/transactions/TransactionAmount";

// S-12 Pending tab (spec §5.4, AC-18.5): imported transactions wait here; confirming them (one or in bulk)
// moves the balances and runs the allocation rule.
export function ConfirmPending({ rows, locale }: { rows: TransactionView[]; locale: string }): ReactNode {
  const [state, formAction, pending] = useActionState(confirmTransactionsAction, {});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const all = rows.length > 0 && selected.size === rows.length;
  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="from" value="list" />
      <FormMessage message={state.error} tone="error" />
      <FormMessage message={state.message} tone="success" />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={all}
            onChange={() => setSelected(all ? new Set() : new Set(rows.map((r) => r.id)))}
          />
          Select all
        </label>
        <Button type="submit" size="sm" disabled={pending || selected.size === 0} className="ml-auto">
          Confirm {selected.size > 0 ? selected.size : ""} selected
        </Button>
      </div>
      <ul className="flex flex-col gap-2" aria-label="Pending transactions">
        {rows.map((tx) => (
          <li key={tx.id}>
            <label className="flex cursor-pointer items-center gap-3 rounded-lg border p-3 hover:bg-accent has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50">
              <input
                type="checkbox"
                name="ids"
                value={tx.id}
                className="size-4 accent-primary"
                checked={selected.has(tx.id)}
                onChange={() => toggle(tx.id)}
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{transactionTitle(tx)}</span>
                <span className="truncate text-sm text-muted-foreground">
                  {formatDate(tx.date, locale)} · {tx.account.name} · imported
                </span>
              </span>
              <TransactionAmount tx={tx} locale={locale} />
            </label>
          </li>
        ))}
      </ul>
    </form>
  );
}
