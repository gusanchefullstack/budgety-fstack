"use client";

import Link from "next/link";
import { startTransition, useActionState, useState, type ReactNode } from "react";
import type { TransactionFormState } from "@/actions/transactions";
import { FormMessage } from "@/components/auth/FormMessage";
import { FieldErrors } from "@/components/common/FieldErrors";
import { NativeSelect, type SelectOption } from "@/components/common/NativeSelect";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ReceiptScan, type ReceiptUploadTarget } from "@/components/transactions/ReceiptScan";
import type { ReceiptScanResult } from "@/lib/domain/receipts";
import { transactionTypeLabels, transactionTypes, type TransactionType } from "@/lib/domain/transactions";
import { cn } from "@/lib/utils";

export type AccountOption = SelectOption & { currency: string };

type TransactionFormProps = {
  action: (state: TransactionFormState, formData: FormData) => Promise<TransactionFormState>;
  createProvider: (
    name: string,
    currency: string,
  ) => Promise<{ id: string; name: string } | { error: string }>;
  accounts: AccountOption[];
  payors: SelectOption[];
  providers: SelectOption[];
  currencies: SelectOption[];
  defaults: Record<string, string>;
  id?: string;
  // Receipt scanning is offered on new transactions only (S-13).
  scan?: { read: (pathname: string) => Promise<ReceiptScanResult>; upload: ReceiptUploadTarget };
  cancelHref: string;
  submitLabel: string;
};

// S-13 (F-16, AC-16.2): the type decides the fields: Income → payor, Expense → provider, Transfer → a second
// account. The currency follows the account until the user picks another one.
export function TransactionForm(props: TransactionFormProps): ReactNode {
  const { action, accounts, currencies, defaults, id, scan, cancelHref, submitLabel } = props;
  const [state, formAction, pending] = useActionState(action, {});
  const [prefill, setPrefill] = useState<Record<string, string>>({});
  const values = { ...defaults, ...state.values, ...prefill };
  const errors = (state.errors ?? {}) as Record<string, string[] | undefined>;
  const v = (key: string) => values[key] ?? "";
  const [type, setType] = useState<TransactionType>((v("type") as TransactionType) || "expense");
  const [currencyTouched, setCurrencyTouched] = useState(Boolean(id));
  const [providers, setProviders] = useState(props.providers);
  const [offer, setOffer] = useState<{ name: string; currency: string } | null>(null);
  const [offerError, setOfferError] = useState<string | null>(null);

  const field = (
    name: string,
    label: string,
    control: (common: Record<string, unknown>) => ReactNode,
    opts: { required?: boolean; wide?: boolean } = {},
  ) => {
    const errs = errors[name];
    return (
      <div className={cn("flex flex-col gap-2", opts.wide && "sm:col-span-2")}>
        <Label htmlFor={name}>
          {label}
          {opts.required ? " *" : ""}
        </Label>
        {control({
          id: name,
          name,
          "aria-invalid": errs?.length ? true : undefined,
          "aria-describedby": errs?.length ? `${name}-errors` : undefined,
          "aria-required": opts.required || undefined,
        })}
        <FieldErrors id={`${name}-errors`} errors={errs} />
      </div>
    );
  };

  const onAccount = (accountId: string) => {
    if (currencyTouched) return;
    const currency = accounts.find((a) => a.value === accountId)?.currency;
    if (currency) setPrefill((p) => ({ ...p, accountId, currency }));
  };

  const onScanned = (result: Extract<ReceiptScanResult, { ok: true }>) => {
    const { fields } = result;
    setType("expense");
    setPrefill((p) => ({
      ...p,
      type: "expense",
      source: "receipt",
      ...(fields.date ? { date: fields.date } : {}),
      ...(fields.total ? { amount: fields.total } : {}),
      ...(fields.currency ? { currency: fields.currency } : {}),
      ...(fields.merchant ? { description: fields.merchant } : {}),
      ...(result.provider ? { providerId: result.provider.id } : {}),
    }));
    if (fields.currency) setCurrencyTouched(true);
    setOfferError(null);
    setOffer(
      result.createProviderName
        ? { name: result.createProviderName, currency: fields.currency ?? v("currency") }
        : null,
    );
  };

  const acceptOffer = async () => {
    if (!offer) return;
    const created = await props.createProvider(offer.name, offer.currency || "USD");
    if ("error" in created) {
      setOfferError(created.error);
      return;
    }
    setProviders((list) => [...list, { value: created.id, label: created.name }]);
    setPrefill((p) => ({ ...p, providerId: created.id }));
    setOffer(null);
  };

  return (
    <div className="flex flex-col gap-5">
      {scan ? <ReceiptScan scan={scan.read} upload={scan.upload} onScanned={onScanned} /> : null}
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          startTransition(() => formAction(data));
        }}
      >
        {id ? <input type="hidden" name="id" value={id} /> : null}
        <input type="hidden" name="source" value={v("source") || "manual"} />
        <FormMessage message={state.error} tone="error" />
        <FormMessage message={state.message} tone="success" />

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">Type *</legend>
          <div className="grid grid-cols-3 gap-2">
            {transactionTypes.map((option) => (
              <label
                key={option}
                className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border p-2 text-sm font-medium has-[:checked]:ring-1 has-[:checked]:ring-primary has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50"
              >
                <input
                  type="radio"
                  name="type"
                  value={option}
                  checked={type === option}
                  onChange={() => setType(option)}
                  className="sr-only"
                />
                {transactionTypeLabels[option]}
              </label>
            ))}
          </div>
          <FieldErrors id="type-errors" errors={errors.type} />
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          {field(
            "date",
            "Date",
            (common) => (
              <Input key={`d:${v("date")}`} {...common} type="date" defaultValue={v("date")} />
            ),
            { required: true },
          )}
          {field(
            "amount",
            "Amount",
            (common) => (
              <Input
                key={`a:${v("amount")}`}
                {...common}
                inputMode="decimal"
                autoComplete="off"
                defaultValue={v("amount")}
                placeholder="0.00"
              />
            ),
            { required: true },
          )}
          {field(
            "accountId",
            type === "transfer" ? "From account" : "Account",
            (common) => (
              <NativeSelect
                key={`acc:${v("accountId")}`}
                {...common}
                options={accounts}
                placeholder="Choose an account"
                defaultValue={v("accountId")}
                onChange={(event) => onAccount(event.target.value)}
              />
            ),
            { required: true },
          )}
          {field(
            "currency",
            "Currency",
            (common) => (
              <NativeSelect
                key={`cur:${v("currency")}`}
                {...common}
                options={currencies}
                placeholder="Choose a currency"
                defaultValue={v("currency")}
                onChange={() => setCurrencyTouched(true)}
              />
            ),
            { required: true },
          )}
          {type === "income"
            ? field(
                "payorId",
                "Payor",
                (common) => (
                  <NativeSelect
                    key={`p:${v("payorId")}`}
                    {...common}
                    options={props.payors}
                    placeholder="Choose a payor"
                    defaultValue={v("payorId")}
                  />
                ),
                { required: true, wide: true },
              )
            : null}
          {type === "expense" ? (
            <div className="flex flex-col gap-2 sm:col-span-2">
              {field(
                "providerId",
                "Provider",
                (common) => (
                  <NativeSelect
                    key={`pr:${v("providerId")}`}
                    {...common}
                    options={providers}
                    placeholder="Choose a provider"
                    defaultValue={v("providerId")}
                  />
                ),
                { required: true },
              )}
              {offer ? (
                <div
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-3 text-sm"
                  data-testid="create-provider-offer"
                >
                  <span className="flex-1">
                    <strong>{offer.name}</strong> isn&apos;t one of your providers.
                  </span>
                  <Button type="button" size="sm" variant="outline" onClick={acceptOffer}>
                    Create provider {offer.name}
                  </Button>
                </div>
              ) : null}
              <FormMessage message={offerError ?? undefined} tone="error" />
            </div>
          ) : null}
          {type === "transfer"
            ? field(
                "toAccountId",
                "To account",
                (common) => (
                  <NativeSelect
                    key={`to:${v("toAccountId")}`}
                    {...common}
                    options={accounts}
                    placeholder="Choose an account"
                    defaultValue={v("toAccountId")}
                  />
                ),
                { required: true, wide: true },
              )
            : null}
          {field(
            "description",
            "Description",
            (common) => (
              <Input
                key={`desc:${v("description")}`}
                {...common}
                autoComplete="off"
                defaultValue={v("description")}
                placeholder="What was it for?"
              />
            ),
            { wide: true },
          )}
        </div>

        <div className="flex gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : submitLabel}
          </Button>
          <Link href={cancelHref} className={buttonVariants({ variant: "outline" })}>
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
