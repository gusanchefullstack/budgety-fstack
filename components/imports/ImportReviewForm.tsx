"use client";

import { startTransition, useActionState, useMemo, useState, type ReactNode } from "react";
import { FormMessage } from "@/components/auth/FormMessage";
import { NativeSelect, type SelectOption } from "@/components/common/NativeSelect";
import { WebsiteField } from "@/components/entities/WebsiteField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { placeLabel } from "@/lib/domain/brandDetails";
import { formatDate } from "@/lib/domain/dates";
import { formatMoney } from "@/lib/domain/entities";
import {
  accountKindLabels,
  type ImportActionState,
  type ImportEntity,
  type ImportReview,
} from "@/lib/domain/imports";
import { cn } from "@/lib/utils";

type ImportReviewFormProps = {
  review: ImportReview;
  locale: string;
  payorCategories: SelectOption[];
  providerCategories: SelectOption[];
  confirm: (state: ImportActionState, formData: FormData) => Promise<ImportActionState>;
  discard: (state: ImportActionState, formData: FormData) => Promise<ImportActionState>;
};

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const countryName = (code: string) => regionNames.of(code);
const panel = "flex flex-col gap-4 rounded-xl border p-4 sm:p-5";
const rows = (count: number) => `${count} ${count === 1 ? "row" : "rows"}`;

// S-20 review (AC-19.1): the account, the transactions (duplicates flagged and left out, AC-19.3) and the
// new payors and providers, each with a checkbox. Nothing is created until "Import" (AC-19.2).
export function ImportReviewForm({
  review,
  locale,
  payorCategories,
  providerCategories,
  confirm,
  discard,
}: ImportReviewFormProps): ReactNode {
  const [state, confirmAction, confirming] = useActionState(confirm, {});
  const [, discardAction, discarding] = useActionState(discard, {});
  const account = review.account;
  const [accountChoice, setAccountChoice] = useState<string>(account?.match?.id ?? "new");
  const [included, setIncluded] = useState(
    () => new Set(review.transactions.filter((tx) => !tx.duplicate).map((tx) => tx.id)),
  );
  const newEntities = review.entities.filter((entity) => !entity.match);
  const [createEntity, setCreateEntity] = useState(() => new Set(newEntities.map((entity) => entity.id)));
  const entityById = useMemo(
    () => new Map(review.entities.map((entity) => [entity.id, entity])),
    [review.entities],
  );
  const currency = account?.currency ?? "USD";
  const money = (amount: string) => formatMoney(amount, currency, locale);

  const selectable = review.transactions.filter((tx) => !tx.duplicate);
  const duplicates = review.transactions.length - selectable.length;
  const allSelected = selectable.length > 0 && selectable.every((tx) => included.has(tx.id));
  const toggle = (set: Set<string>, id: string, on: boolean) => {
    const next = new Set(set);
    if (on) next.add(id);
    else next.delete(id);
    return next;
  };
  const createdCount = newEntities.filter((entity) => createEntity.has(entity.id)).length;
  const busy = confirming || discarding;

  const entityRow = (entity: ImportEntity) => {
    const categories = entity.kind === "payor" ? payorCategories : providerCategories;
    if (entity.match)
      return (
        <li key={entity.id} className="flex items-center gap-3 rounded-lg bg-muted/50 px-3 py-2 text-sm">
          <span className="flex-1 font-medium">{entity.name}</span>
          <span className="text-xs text-muted-foreground">
            Already in Budgety · {rows(entity.transactionCount)}
          </span>
        </li>
      );
    const on = createEntity.has(entity.id);
    return (
      <li
        key={entity.id}
        className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:flex-wrap sm:items-center"
      >
        <label className="flex items-center gap-2 text-sm sm:w-28">
          <input
            type="checkbox"
            name="entity"
            value={entity.id}
            checked={on}
            onChange={(event) => setCreateEntity(toggle(createEntity, entity.id, event.target.checked))}
            className="size-4 accent-primary"
          />
          Create
        </label>
        <div className="flex flex-1 flex-col gap-1">
          <Label htmlFor={`entity-name-${entity.id}`} className="sr-only">
            Name
          </Label>
          <Input
            id={`entity-name-${entity.id}`}
            name={`entity-name-${entity.id}`}
            defaultValue={entity.name}
            disabled={!on}
            maxLength={100}
          />
        </div>
        <div className="flex flex-col gap-1 sm:w-56">
          <Label htmlFor={`entity-category-${entity.id}`} className="sr-only">
            Category of {entity.name}
          </Label>
          <NativeSelect
            id={`entity-category-${entity.id}`}
            name={`entity-category-${entity.id}`}
            defaultValue={entity.category}
            options={categories}
            disabled={!on}
          />
        </div>
        <span className="text-xs text-muted-foreground sm:w-16 sm:text-right">
          {rows(entity.transactionCount)}
        </span>
        <div className="flex flex-col gap-2 sm:w-full sm:flex-row sm:items-center sm:pl-30">
          <WebsiteField
            id={`entity-website-${entity.id}`}
            entityName={entity.name}
            defaultValue={entity.details?.domain ?? ""}
            disabled={!on}
          />
          {entity.details && placeLabel(entity.details, countryName) ? (
            <span className="text-xs text-muted-foreground">{placeLabel(entity.details, countryName)}</span>
          ) : null}
        </div>
      </li>
    );
  };

  // New ones first; those already in Budgety after them.
  const byNewFirst = (a: ImportEntity, b: ImportEntity) =>
    Number(Boolean(a.match)) - Number(Boolean(b.match));
  const payors = review.entities.filter((entity) => entity.kind === "payor").sort(byNewFirst);
  const providers = review.entities.filter((entity) => entity.kind === "provider").sort(byNewFirst);

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => confirmAction(data));
      }}
    >
      <input type="hidden" name="id" value={review.id} />
      <FormMessage message={state.error} tone="error" />
      {review.partial ? (
        <FormMessage
          tone="error"
          message="Some rows couldn't be read. Check what was read below, and add anything missing by hand."
        />
      ) : null}
      {review.tooOld > 0 ? (
        <p className="text-sm text-muted-foreground">
          {review.tooOld} rows older than 12 months were left out.
        </p>
      ) : null}

      <section aria-labelledby="account-heading" className={panel}>
        <h2 id="account-heading" className="text-base font-semibold">
          Account
        </h2>
        {account ? (
          <>
            <p className="text-sm text-muted-foreground">
              Detected: {account.institution ?? "Unknown bank"}
              {account.last4 ? ` ····${account.last4}` : ""} · {accountKindLabels[account.kind]} ·{" "}
              {account.currency}
            </p>
            <fieldset className="flex flex-col gap-2">
              <legend className="sr-only">Import into</legend>
              {(review.accountOptions.length
                ? review.accountOptions
                : account.match
                  ? [account.match]
                  : []
              ).map((option) => (
                <label key={option.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="account"
                    value={option.id}
                    checked={accountChoice === option.id}
                    onChange={() => setAccountChoice(option.id)}
                    className="size-4 accent-primary"
                  />
                  Add to my account “{option.name}”
                  {option.id === account.match?.id ? (
                    <span className="text-xs text-muted-foreground">(matched)</span>
                  ) : null}
                </label>
              ))}
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="account"
                  value="new"
                  checked={accountChoice === "new"}
                  onChange={() => setAccountChoice("new")}
                  className="size-4 accent-primary"
                />
                Create a new account
              </label>
              {accountChoice === "new" ? (
                <div className="flex flex-col gap-2 pl-6 sm:max-w-sm">
                  <Label htmlFor="account-name">Account name</Label>
                  <Input
                    id="account-name"
                    name="accountName"
                    defaultValue={account.suggestedName}
                    maxLength={100}
                  />
                </div>
              ) : null}
            </fieldset>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">No account details were found in this file.</p>
        )}
      </section>

      <section aria-labelledby="tx-heading" className={panel}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="tx-heading" className="text-base font-semibold">
            Transactions
          </h2>
          <p className="text-sm text-muted-foreground" role="status">
            {included.size} of {review.transactions.length} selected
            {duplicates > 0 ? ` · ${duplicates} duplicate${duplicates === 1 ? "" : "s"} left out` : ""}
          </p>
        </div>
        {review.transactions.length === 0 ? (
          <p className="text-sm text-muted-foreground">No transactions were read from this file.</p>
        ) : (
          <>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={(event) =>
                  setIncluded(event.target.checked ? new Set(selectable.map((tx) => tx.id)) : new Set())
                }
                className="size-4 accent-primary"
              />
              Select all
            </label>
            <ul className="flex flex-col divide-y rounded-lg border">
              {review.transactions.map((tx) => {
                const entity = tx.entityId ? entityById.get(tx.entityId) : undefined;
                return (
                  <li
                    key={tx.id}
                    className={cn("flex items-start gap-3 px-3 py-2.5", tx.duplicate && "bg-muted/50")}
                  >
                    <input
                      type="checkbox"
                      name="tx"
                      value={tx.id}
                      id={`tx-${tx.id}`}
                      checked={included.has(tx.id)}
                      disabled={tx.duplicate}
                      onChange={(event) => setIncluded(toggle(included, tx.id, event.target.checked))}
                      className="mt-1 size-4 shrink-0 accent-primary"
                      aria-describedby={tx.duplicate ? `dup-${tx.id}` : undefined}
                    />
                    <label htmlFor={`tx-${tx.id}`} className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{entity?.name ?? "No payor or provider"}</span>
                        {tx.duplicate ? (
                          <span
                            id={`dup-${tx.id}`}
                            className="rounded-full border px-2 py-0.5 text-xs font-medium text-muted-foreground"
                          >
                            Duplicate
                          </span>
                        ) : null}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {formatDate(tx.date, locale)} · {tx.description}
                      </span>
                    </label>
                    <span
                      className={cn(
                        "shrink-0 text-sm font-medium tabular-nums",
                        tx.direction === "in" && "text-success",
                      )}
                    >
                      {tx.direction === "in" ? "+" : "−"}
                      {money(tx.amount)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      <section aria-labelledby="entities-heading" className={panel}>
        <div className="flex flex-col gap-1">
          <h2 id="entities-heading" className="text-base font-semibold">
            New payors and providers
          </h2>
          <p className="text-sm text-muted-foreground">
            Who paid you and who you paid. Rows of one you don&apos;t create are imported without it; they
            wait in Needs review. Websites, used for logos, are suggested by AI: check them.
          </p>
        </div>
        {payors.length > 0 ? (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">Payors (money in)</h3>
            <ul className="flex flex-col gap-2">{payors.map(entityRow)}</ul>
          </div>
        ) : null}
        {providers.length > 0 ? (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-medium">Providers (money out)</h3>
            <ul className="flex flex-col gap-2">{providers.map(entityRow)}</ul>
          </div>
        ) : null}
        {review.entities.length === 0 ? <p className="text-sm text-muted-foreground">None found.</p> : null}
      </section>

      <div className="flex flex-col gap-3 rounded-xl border bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm">
          Import <span className="font-medium">{included.size}</span> transactions
          {accountChoice === "new" && account ? " into a new account" : ""}
          {createdCount > 0 ? `, and create ${createdCount} payors and providers` : ""}.
        </p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              const data = new FormData();
              data.set("id", review.id);
              startTransition(() => discardAction(data));
            }}
          >
            {discarding ? "Discarding…" : "Discard import"}
          </Button>
          <Button type="submit" disabled={busy || included.size === 0} aria-busy={confirming}>
            {confirming ? "Importing…" : "Import"}
          </Button>
        </div>
      </div>
    </form>
  );
}
