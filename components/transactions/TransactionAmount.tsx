import type { ReactNode } from "react";
import { formatMoney } from "@/lib/domain/entities";
import type { TransactionView } from "@/lib/domain/transactions";
import { cn } from "@/lib/utils";

// Income shows "+", expenses "−", transfers no sign; a reversal flips the sign (AC-16.4). A foreign amount
// that is allocated also shows its base-currency amount (AC-16.5).
export function TransactionAmount({
  tx,
  locale,
}: {
  tx: Pick<TransactionView, "type" | "amount" | "currency" | "reversalOfId" | "baseAmount" | "allocation">;
  locale: string;
}): ReactNode {
  const inflow =
    tx.type === "income" ? !tx.reversalOfId : tx.type === "expense" ? Boolean(tx.reversalOfId) : null;
  const sign = inflow === null ? "" : inflow ? "+" : "−";
  const foreign = tx.allocation && tx.baseAmount && tx.allocation.baseCurrency !== tx.currency;
  return (
    <span className="flex flex-col items-end">
      <span className={cn("font-medium tabular-nums", inflow === true && "text-success")}>
        {sign}
        {formatMoney(tx.amount, tx.currency, locale)}
      </span>
      {foreign ? (
        <span className="text-xs tabular-nums text-muted-foreground">
          ≈ {formatMoney(tx.baseAmount ?? "0", tx.allocation?.baseCurrency ?? tx.currency, locale)}
        </span>
      ) : null}
    </span>
  );
}
