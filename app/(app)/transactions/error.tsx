"use client";

import type { ReactNode } from "react";
import { ListError } from "@/components/lists/ListError";

export default function TransactionsError({ retry }: { error: Error; retry: () => void }): ReactNode {
  return <ListError retry={retry} />;
}
