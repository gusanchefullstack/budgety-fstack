import type { ReactNode } from "react";
import { PlusIcon } from "lucide-react";

// D-147: the add form of a setup step, folded until asked for (open when there is nothing yet).
export function SetupAdd({
  label,
  open,
  children,
}: {
  label: string;
  open: boolean;
  children: ReactNode;
}): ReactNode {
  return (
    <details open={open} className="group rounded-lg border">
      <summary className="flex cursor-pointer list-none items-center gap-2 p-3 font-medium [&::-webkit-details-marker]:hidden">
        <PlusIcon aria-hidden className="size-4 transition-transform group-open:rotate-45" />
        {label}
      </summary>
      <div className="border-t p-4">{children}</div>
    </details>
  );
}
