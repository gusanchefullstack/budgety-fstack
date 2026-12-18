import "server-only";
import { and, desc, eq } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import { agentResult } from "@/db/schema";
import type { AgentKind } from "@/lib/domain/agentViews";

export async function saveAgentResult(
  db: Database,
  row: {
    userId: string;
    budgetId: string;
    agent: AgentKind;
    trigger: "weekly" | "on_demand";
    fingerprint: string;
    data: unknown;
    createdAt?: Date;
  },
): Promise<void> {
  await db.insert(agentResult).values(row);
}

// The latest result of one agent for one budget, owner-scoped.
export async function latestAgentResult<T>(
  db: Database,
  userId: string,
  budgetId: string,
  agent: AgentKind,
): Promise<{ data: T; fingerprint: string; createdAt: Date; trigger: "weekly" | "on_demand" } | null> {
  const rows = await db
    .select({
      data: agentResult.data,
      fingerprint: agentResult.fingerprint,
      createdAt: agentResult.createdAt,
      trigger: agentResult.trigger,
    })
    .from(agentResult)
    .where(
      and(eq(agentResult.userId, userId), eq(agentResult.budgetId, budgetId), eq(agentResult.agent, agent)),
    )
    .orderBy(desc(agentResult.createdAt))
    .limit(1);
  const row = rows[0];
  return row ? { ...row, data: row.data as T } : null;
}

// AC-21.1: the latest agent results across budgets, for the recent-activity feed.
export async function recentAgentResults(
  db: Database,
  userId: string,
  limit: number,
): Promise<
  { agent: AgentKind; trigger: "weekly" | "on_demand"; createdAt: Date; warnings: number | null }[]
> {
  const rows = await db
    .select({
      agent: agentResult.agent,
      trigger: agentResult.trigger,
      createdAt: agentResult.createdAt,
      data: agentResult.data,
    })
    .from(agentResult)
    .where(eq(agentResult.userId, userId))
    .orderBy(desc(agentResult.createdAt))
    .limit(limit);
  return rows.map((r) => ({
    agent: r.agent,
    trigger: r.trigger,
    createdAt: r.createdAt,
    warnings:
      r.agent === "analyzer" && Array.isArray((r.data as { warnings?: unknown[] }).warnings)
        ? (r.data as { warnings: unknown[] }).warnings.length
        : null,
  }));
}
