import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

// A native <select> styled like Input: keyboard type-ahead and mobile pickers come for free.
export const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive dark:bg-input/30";

export type SelectOption = { value: string; label: string };

type NativeSelectProps = Omit<ComponentProps<"select">, "children"> & {
  options: SelectOption[];
  placeholder?: string;
};

export function NativeSelect({ options, placeholder, className, ...props }: NativeSelectProps): ReactNode {
  return (
    <select className={cn(selectClass, className)} {...props}>
      {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
