"use server";

import { revalidatePath } from "next/cache";
import { requireAppUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { todayIn } from "@/lib/domain/dates";
import type { AgentKind } from "@/lib/domain/agentViews";
import { refreshAnalyst } from "@/lib/agents/analystRuns";
import { dismissAlert, dismissNeedsReview } from "@/lib/data/alerts";

export type RefreshActionState = { error?: string; done?: number };

const paths: Record<AgentKind, string> = {
  analyzer: "/analyzer",
  forecast: "/forecast",
  advisor: "/advisor",
};
const kinds = new Set<AgentKind>(["analyzer", "forecast", "advisor"]);

// S-22 – S-24 Refresh (AC-23.2, D-115).
export async function refreshAnalystAction(
  _state: RefreshActionState,
  formData: FormData,
): Promise<RefreshActionState> {
  const kind = formData.get("kind");
  if (typeof kind !== "string" || !kinds.has(kind as AgentKind)) return { error: "Unknown page" };
  const { user, profile } = await requireAppUser();
  const result = await refreshAnalyst(getDb(), {
    userId: user.id,
    kind: kind as AgentKind,
    today: todayIn(profile.timezone),
  });
  revalidatePath(paths[kind as AgentKind]);
  return result.ok ? { done: Date.now() } : { error: result.error };
}

// AC-28.2: dismiss an alert for good (D-117).
export async function dismissAlertAction(formData: FormData): Promise<void> {
  const { user } = await requireAppUser();
  const id = formData.get("id");
  const count = Number(formData.get("count"));
  const db = getDb();
  if (id === "needs-review" && Number.isInteger(count) && count > 0)
    await dismissNeedsReview(db, user.id, count);
  else if (typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)) await dismissAlert(db, user.id, id);
  revalidatePath("/dashboard");
}
