import "server-only";
import { and, desc, eq, isNotNull, isNull, like, notInArray, sql } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import { alert } from "@/db/schema";
import type { AlertView, AnalysisFinding } from "@/lib/domain/agentViews";

const levelWords: Record<AnalysisFinding["level"], string> = {
  over: "is over its plan",
  ahead: "is running ahead of time",
  behind: "is behind plan",
  on_track: "is on track",
};

// D-117: an Analyzer warning is keyed by budget + finding + level, so a dismissed one comes back only if its
// level changes. Warnings that are no longer current are removed unless dismissed (so the key stays known).
export async function syncWarningAlerts(
  db: Database,
  userId: string,
  budgetId: string,
  warnings: AnalysisFinding[],
): Promise<void> {
  const prefix = `warning:${budgetId}:`;
  const rows = warnings.map((w) => ({
    userId,
    kind: "warning" as const,
    key: `${prefix}${w.id}:${w.level}`,
    level: w.level === "over" ? ("warning" as const) : ("info" as const),
    title: `${w.item ?? w.category} ${levelWords[w.level]}`,
    body: w.text,
    href: "/analyzer",
  }));
  const keys = rows.map((r) => r.key);
  await db
    .delete(alert)
    .where(
      and(
        eq(alert.userId, userId),
        like(alert.key, `${prefix}%`),
        isNull(alert.dismissedAt),
        ...(keys.length ? [notInArray(alert.key, keys)] : []),
      ),
    );
  if (rows.length === 0) return;
  await db
    .insert(alert)
    .values(rows)
    .onConflictDoUpdate({
      target: [alert.userId, alert.key],
      set: { title: sql`excluded.title`, body: sql`excluded.body` },
    });
}

export async function activeAlerts(db: Database, userId: string, limit = 5): Promise<AlertView[]> {
  const rows = await db
    .select()
    .from(alert)
    .where(and(eq(alert.userId, userId), isNull(alert.dismissedAt)))
    .orderBy(desc(alert.level), desc(alert.createdAt))
    .limit(limit);
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    level: r.level,
    title: r.title,
    body: r.body,
    href: r.href,
    createdAt: r.createdAt,
  }));
}

export async function dismissAlert(db: Database, userId: string, id: string): Promise<boolean> {
  const rows = await db
    .update(alert)
    .set({ dismissedAt: new Date() })
    .where(and(eq(alert.id, id), eq(alert.userId, userId)))
    .returning({ id: alert.id });
  return rows.length > 0;
}

// D-117: the Needs-review alert is live (from the count). Dismissing it records the count; it shows again
// only when more transactions need review than when it was dismissed.
export async function needsReviewDismissedAt(db: Database, userId: string): Promise<number> {
  const rows = await db
    .select({ key: alert.key })
    .from(alert)
    .where(and(eq(alert.userId, userId), like(alert.key, "needs_review:%"), isNotNull(alert.dismissedAt)));
  return rows.reduce((max, r) => Math.max(max, Number(r.key.split(":")[1]) || 0), 0);
}

export async function dismissNeedsReview(db: Database, userId: string, count: number): Promise<void> {
  await db
    .insert(alert)
    .values({
      userId,
      kind: "needs_review",
      key: `needs_review:${count}`,
      level: "info",
      title: "Needs review",
      href: "/transactions?tab=review",
      dismissedAt: new Date(),
    })
    .onConflictDoUpdate({ target: [alert.userId, alert.key], set: { dismissedAt: new Date() } });
}
