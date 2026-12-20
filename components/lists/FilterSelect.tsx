"use client";

import type { ReactNode } from "react";
import { NativeSelect, type SelectOption } from "@/components/common/NativeSelect";
import { useEarlyValue } from "@/components/lists/useUrlFilters";

type FilterSelectProps = {
  id: string;
  value: string;
  options: SelectOption[];
  placeholder?: string;
  className?: string;
  onCommit: (value: string) => void;
};

// A select that filters, sorts or sizes a list through the URL.
export function FilterSelect({ onCommit, ...props }: FilterSelectProps): ReactNode {
  const field = useEarlyValue<HTMLSelectElement>(props.value, onCommit);
  return <NativeSelect ref={field} {...props} onChange={(event) => onCommit(event.target.value)} />;
}
