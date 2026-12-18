import type { ReactNode } from "react";
import { ListSkeleton } from "@/components/lists/ListStates";

export default function Loading(): ReactNode {
  return <ListSkeleton />;
}
