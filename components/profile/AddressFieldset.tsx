"use client";

import { useState, useTransition, type ReactNode } from "react";
import { lookupAddressAction, lookupPinAction } from "@/actions/profile";
import { PinMap } from "@/components/profile/PinMap";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Address } from "@/db/schema/profile";

type AddressFieldsetProps = {
  kind: "home" | "job";
  legend: string;
  address: Address;
  onChange: (address: Address) => void;
  onTimezone?: (timezone: string) => void;
  mapsKey: string | null;
  fakeMap: boolean;
};

const PARTS = [
  { key: "street", label: "Street", autoComplete: "address-line1" },
  { key: "city", label: "City", autoComplete: "address-level2" },
  { key: "zip", label: "ZIP", autoComplete: "postal-code" },
  { key: "state", label: "State", autoComplete: "address-level1" },
  { key: "country", label: "Country", autoComplete: "country-name" },
] as const;

export function AddressFieldset({
  kind,
  legend,
  address,
  onChange,
  onTimezone,
  mapsKey,
  fakeMap,
}: AddressFieldsetProps): ReactNode {
  const [showMap, setShowMap] = useState(false);
  const [status, setStatus] = useState<{ text: string; error: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  // A separate autofill section keeps the browser from mixing the home and job addresses.
  const autofillSection = `section-${kind}`;

  function apply(result: Awaited<ReturnType<typeof lookupPinAction>>, success: string): void {
    if (!result.address) {
      setStatus({ text: result.error ?? "Address lookup failed", error: true });
      return;
    }
    onChange(result.address);
    if (result.timezone && onTimezone) onTimezone(result.timezone);
    setStatus({ text: success, error: false });
  }

  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-border p-4">
      <legend className="px-1 text-sm font-medium">{legend}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {PARTS.map((part) => {
          const id = `${kind}-${part.key}`;
          return (
            <div
              key={part.key}
              className={part.key === "street" ? "flex flex-col gap-2 sm:col-span-2" : "flex flex-col gap-2"}
            >
              <Label htmlFor={id}>{part.label}</Label>
              <Input
                id={id}
                name={`${kind}.${part.key}`}
                autoComplete={`${autofillSection} ${part.autoComplete}`}
                value={address[part.key]}
                onChange={(event) =>
                  onChange({ ...address, [part.key]: event.target.value, lat: null, lng: null })
                }
              />
            </div>
          );
        })}
      </div>
      <input type="hidden" name={`${kind}.lat`} value={address.lat ?? ""} />
      <input type="hidden" name={`${kind}.lng`} value={address.lng ?? ""} />
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          aria-expanded={showMap}
          onClick={() => setShowMap((open) => !open)}
        >
          {showMap ? "Hide map" : "Pick on map"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={pending}
          onClick={() =>
            startTransition(async () =>
              apply(await lookupAddressAction(address, kind === "home"), "Address found on the map"),
            )
          }
        >
          Find on map
        </Button>
      </div>
      {showMap ? (
        <PinMap
          apiKey={mapsKey}
          fake={fakeMap}
          label={`Map to pick your ${legend.toLowerCase()}`}
          initial={
            address.lat !== null && address.lng !== null ? { lat: address.lat, lng: address.lng } : null
          }
          onPin={(point) =>
            startTransition(async () =>
              apply(
                await lookupPinAction(point.lat, point.lng, kind === "home"),
                "Address filled from the map pin",
              ),
            )
          }
        />
      ) : null}
      <p
        role="status"
        aria-live="polite"
        data-testid={`${kind}-address-status`}
        className={status?.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
      >
        {pending ? "Looking up the address…" : (status?.text ?? "")}
      </p>
    </fieldset>
  );
}
