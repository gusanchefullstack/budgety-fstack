"use client";

import type { ReactNode } from "react";
import { ListError } from "@/components/lists/ListError";

export default function AccountsError({ retry }: { error: Error; retry: () => void }): ReactNode {
  return <ListError retry={retry} />;
}
