"use client";

import { useState, type ReactNode } from "react";
import { BrandIcon } from "@/components/entities/BrandIcon";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizeDomain } from "@/lib/domain/entities";

type WebsiteFieldProps = {
  id: string;
  entityName: string;
  defaultValue: string;
  disabled?: boolean;
  onCommit?: (value: string) => void;
};

// D-134: a website with the logo it gives beside it, so a wrong suggestion is easy to see. The logo follows
// the field when the user leaves it, not on every key.
export function WebsiteField({
  id,
  entityName,
  defaultValue,
  disabled,
  onCommit,
}: WebsiteFieldProps): ReactNode {
  const [shown, setShown] = useState(defaultValue);
  const domain = normalizeDomain(shown);
  return (
    <div className="flex flex-1 items-center gap-2">
      <BrandIcon key={domain ?? "none"} name={entityName} domain={domain} size="xs" />
      <Label htmlFor={id} className="sr-only">
        Website of {entityName}
      </Label>
      <Input
        id={id}
        name={id}
        defaultValue={defaultValue}
        placeholder="Website (optional)"
        inputMode="url"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={300}
        disabled={disabled}
        onBlur={(event) => setShown(event.target.value)}
        onChange={(event) => onCommit?.(event.target.value)}
      />
    </div>
  );
}
