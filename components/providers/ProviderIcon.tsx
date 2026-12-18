import type { ReactNode } from "react";
import { BrandIcon } from "@/components/entities/BrandIcon";

// AC-07.1: the suggestion's logo from Logo.dev, or its initials.
export function ProviderIcon({ name, domain = null }: { name: string; domain?: string | null }): ReactNode {
  return <BrandIcon name={name} domain={domain} />;
}
