"use client";

import { useState, type ReactNode } from "react";
import { logoUrl } from "@/lib/domain/entities";
import { initialsOf } from "@/lib/domain/providers";
import { cn } from "@/lib/utils";

type BrandIconProps = {
  name: string;
  domain: string | null;
  // Brand name to look up when there is no domain. Only accounts pass one (their institution, D-084):
  // a fuzzy name lookup for payors and providers could show an unrelated company's logo.
  brand?: string | null;
  size?: "xs" | "sm" | "lg";
};

// D-062: Logo.dev image; with no token, no match (404) or a load error, the initials stand in (AC-07.1).
export function BrandIcon({ name, domain, brand, size = "sm" }: BrandIconProps): ReactNode {
  const src = logoUrl({ domain, name: brand ?? null }, process.env.NEXT_PUBLIC_LOGO_DEV_TOKEN);
  const [failed, setFailed] = useState(false);
  const box = size === "lg" ? "size-12 text-sm" : size === "xs" ? "size-6 text-[10px]" : "size-9 text-xs";

  if (!src || failed) {
    return (
      <span
        aria-hidden
        data-testid="brand-initials"
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full bg-secondary font-semibold text-secondary-foreground",
          box,
        )}
      >
        {initialsOf(name)}
      </span>
    );
  }
  return (
    // Plain <img>: the logo CDN already sizes and caches it, so Next's image optimizer would add nothing.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      data-testid="brand-logo"
      loading="lazy"
      className={cn("shrink-0 rounded-full border bg-background object-contain", box)}
      onError={() => setFailed(true)}
      // A server-rendered image can fail before hydration, when React isn't listening for onError
      // yet: check once it is attached.
      ref={(img) => {
        if (img?.complete && img.naturalWidth === 0) setFailed(true);
      }}
    />
  );
}
