"use client";

import Link from "next/link";
import { useState, useTransition, type ReactNode } from "react";
import { applyDetailsAction, suggestDetailsAction } from "@/actions/details";
import { FormMessage } from "@/components/auth/FormMessage";
import { WebsiteField } from "@/components/entities/WebsiteField";
import { Button, buttonVariants } from "@/components/ui/button";
import { DETAILS_MAX, DETAILS_MESSAGES, placeLabel, type DetailsSuggestion } from "@/lib/domain/brandDetails";

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const countryName = (code: string) => regionNames.of(code);

type CompleteDetailsProps = { kind: "payor" | "provider"; missing: number };

// D-134: look up → review (logo, website, place; a checkbox each) → save. Only blank fields are filled.
export function CompleteDetails({ kind, missing }: CompleteDetailsProps): ReactNode {
  const [rows, setRows] = useState<DetailsSuggestion[] | null>(null);
  const [checked, setChecked] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<number | null>(null);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const noun = (n: number) => `${n} ${n === 1 ? kind : `${kind}s`}`;
  const back = (
    <Link href={`/${kind}s`} className={buttonVariants({ variant: "default" })}>
      Back to {kind}s
    </Link>
  );

  const lookUp = () =>
    startTransition(async () => {
      setError(undefined);
      try {
        const result = await suggestDetailsAction(kind);
        if ("error" in result) return setError(result.error);
        setRows(result.suggestions);
        setChecked(result.checked);
        setSelected(new Set(result.suggestions.map((s) => s.id)));
      } catch {
        setError(DETAILS_MESSAGES.failed);
      }
    });
  const save = () =>
    startTransition(async () => {
      setError(undefined);
      try {
        const result = await applyDetailsAction(
          kind,
          (rows ?? []).filter((r) => selected.has(r.id)),
          (rows ?? []).filter((r) => !selected.has(r.id)).map((r) => r.id),
        );
        if ("error" in result) setError(result.error);
        else setSaved(result.saved);
      } catch {
        setError("We couldn't save the details. Try again in a moment.");
      }
    });

  if (saved !== null)
    return (
      <section role="status" className="flex flex-col items-start gap-4 rounded-xl border p-5">
        <p className="font-medium">
          {saved > 0 ? `Details saved for ${noun(saved)}.` : "Suggestions dismissed."}
        </p>
        {back}
      </section>
    );

  if (missing === 0 && rows === null)
    return (
      <section className="flex flex-col items-start gap-4 rounded-xl border p-5">
        <p>All your {kind}s have been checked. You can add a website by editing each one.</p>
        {back}
      </section>
    );

  if (rows === null)
    return (
      <section className="flex flex-col items-start gap-4 rounded-xl border p-5" aria-busy={pending}>
        <FormMessage message={error} tone="error" />
        <p>
          {noun(missing)} {missing === 1 ? "has" : "have"} no website or country and{" "}
          {missing === 1 ? "hasn\'t" : "haven\'t"} been checked yet. Logos come from the website.
        </p>
        <p className="text-sm text-muted-foreground">
          AI suggests them from the name, category and up to three transaction descriptions of each. You
          choose what to save, and nothing you already filled in is changed.
          {missing > DETAILS_MAX ? ` Up to ${DETAILS_MAX} are looked up at a time.` : ""}
        </p>
        <Button type="button" onClick={lookUp} disabled={pending}>
          {pending ? "Looking up…" : "Look up details"}
        </Button>
      </section>
    );

  if (rows.length === 0)
    return (
      <section role="status" className="flex flex-col items-start gap-4 rounded-xl border p-5">
        <p>
          Nothing was recognized with confidence among {noun(checked)}. You can add a website by editing each
          one.
        </p>
        {back}
      </section>
    );

  return (
    <section aria-labelledby="suggested-heading" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="suggested-heading" className="text-base font-semibold">
          Suggested details
        </h2>
        <p className="text-sm text-muted-foreground" role="status">
          Found for {rows.length} of {checked}. Check that each logo is the right company; correct the website
          or untick the row if not. Unticked ones won&apos;t be suggested again.
        </p>
      </div>
      <FormMessage message={error} tone="error" />
      <ul className="flex flex-col gap-2" aria-label="Suggested details">
        {rows.map((row) => (
          <li
            key={row.id}
            className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:gap-4"
          >
            <label className="flex min-w-0 items-center gap-2 text-sm sm:w-52">
              <input
                type="checkbox"
                checked={selected.has(row.id)}
                onChange={(event) => {
                  const next = new Set(selected);
                  if (event.target.checked) next.add(row.id);
                  else next.delete(row.id);
                  setSelected(next);
                }}
                className="size-4 shrink-0 accent-primary"
              />
              <span className="truncate font-medium">{row.name}</span>
            </label>
            {row.domain !== null ? (
              <WebsiteField
                id={`website-${row.id}`}
                entityName={row.name}
                defaultValue={row.domain}
                disabled={!selected.has(row.id) || pending}
                onCommit={(domain) =>
                  setRows((now) => (now ?? []).map((r) => (r.id === row.id ? { ...r, domain } : r)))
                }
              />
            ) : (
              <span className="flex-1 text-sm text-muted-foreground">No website suggested</span>
            )}
            <span className="text-sm text-muted-foreground sm:w-48">{placeLabel(row, countryName)}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href={`/${kind}s`} className={buttonVariants({ variant: "outline" })}>
          Cancel
        </Link>
        <Button type="button" onClick={save} disabled={pending} aria-busy={pending}>
          {pending ? "Saving…" : selected.size > 0 ? `Save ${selected.size} selected` : "Dismiss all"}
        </Button>
      </div>
    </section>
  );
}
