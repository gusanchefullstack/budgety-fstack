import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { and, eq, gt, inArray, lt, lte } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import { agentBatch, authUser, budget, jobRun, profile } from "@/db/schema";
import { getDashboardBudget } from "@/lib/data/dashboard";
import { latestAgentResult } from "@/lib/data/agentResults";
import { addToAppCounter, getAppCounter } from "@/lib/data/usage";
import { captureServerEvent } from "@/lib/analytics/server";
import { sendEmail } from "@/lib/integrations/email";
import { sweepImportOrphans } from "@/lib/imports/sweep";
import { pruneAiRecords, type PruneSummary } from "@/lib/data/retention";
import { aiSpendKey, ownerAlertsDue, OWNER_ALERT_SHARES } from "@/lib/domain/aiBudget";
import type { AgentKind } from "@/lib/domain/agentViews";
import { budgetFingerprint } from "@/lib/domain/analysis";
import { todayIn, type IsoDate } from "@/lib/domain/dates";
import { PASSWORD_MAX_AGE_DAYS } from "@/lib/domain/passwordAge";
import { capUsd, currentAiState, recordAiFailure, recordAiUsage } from "@/lib/ai/meter";
import { AGENT_CODES, analystBatchParams, parseAnalystText, type AnalystFigures } from "@/lib/agents/analyst";
import { figuresFor, mergeResult, storeAnalystResult } from "@/lib/agents/analystRuns";
import { batchPort, type BatchPort, type BatchRequest } from "@/lib/agents/batch";
import { offerScoutPort, type OfferScoutPort } from "@/lib/agents/offerScout";
import { buildDigest, runOfferScout, usersWithDigest, usersWithFavorites } from "@/lib/data/offers";
import { featureOn } from "@/lib/integrations/mode";

const DAY_MS = 24 * 60 * 60 * 1000;
const KINDS: AgentKind[] = ["analyzer", "forecast", "advisor"];
export const PASSWORD_REMINDER_DAYS = 173;
const USER_CONCURRENCY = 10;

// What a batch item needs to be stored when it comes back (agent_batch.items).
export type BatchItem = {
  customId: string;
  userId: string;
  budgetId: string;
  kind: AgentKind;
  fingerprint: string;
  figures: unknown;
};

export type DispatchDeps = { batch: BatchPort; send: typeof sendEmail; scout?: OfferScoutPort };
export type DispatchSummary = {
  closed: number;
  swept: number;
  collected: number;
  submitted: number;
  skippedUnchanged: number;
  weekly: "ran" | "paused";
  passwordReminders: number;
  ownerAlerts: number[];
  offers: OffersSummary;
  digests: number;
  pruned: PruneSummary;
};

export type OffersSummary = { offers: "ran" | "paused" | "off"; scouted: number; found: number };

// Each user gets their weekly run on one day of the week, spread by a hash of their id (D-119).
export function weeklySlot(userId: string): number {
  return createHash("sha256").update(userId).digest()[0]! % 7;
}
export function daySlot(now: Date): number {
  return Math.floor(now.getTime() / DAY_MS) % 7;
}

// Takes the (job, date, user) row; false when an earlier run of the same day already did it.
async function claim(db: Database, job: string, runDate: IsoDate, userId: string): Promise<boolean> {
  const rows = await db
    .insert(jobRun)
    .values({ job, runDate, userId, attempts: 1 })
    .onConflictDoNothing()
    .returning({ job: jobRun.job });
  return rows.length > 0;
}

async function finish(
  db: Database,
  job: string,
  runDate: IsoDate,
  userId: string,
  ok: boolean,
): Promise<void> {
  await db
    .update(jobRun)
    .set({ status: ok ? "done" : "failed", updatedAt: new Date() })
    .where(and(eq(jobRun.job, job), eq(jobRun.runDate, runDate), eq(jobRun.userId, userId)));
}

export async function closeEndedBudgets(db: Database, today: IsoDate): Promise<number> {
  const rows = await db
    .update(budget)
    .set({ status: "closed" })
    .where(and(eq(budget.status, "active"), lt(budget.endDate, today)))
    .returning({ id: budget.id });
  return rows.length;
}

// Yesterday's batches: store each result (or log its failure), then mark the batch collected.
export async function collectBatches(db: Database, deps: DispatchDeps, now: Date): Promise<number> {
  const pending = await db.select().from(agentBatch).where(eq(agentBatch.status, "submitted"));
  let stored = 0;
  for (const batch of pending) {
    if (!(await deps.batch.ended(batch.id))) continue;
    const items = new Map((batch.items as BatchItem[]).map((item) => [item.customId, item]));
    for (const result of await deps.batch.results(batch.id)) {
      const item = items.get(result.customId);
      if (!item) continue;
      const agent = AGENT_CODES[item.kind];
      const runId = randomUUID();
      try {
        await recordAiUsage(db, {
          userId: item.userId,
          agent,
          runId,
          message: `${item.kind} weekly`,
          usage: result.usage,
          batch: true,
          inputSummary: { kind: item.kind, trigger: "weekly" },
          now,
        });
        if (!result.ok) throw new Error(result.error);
        const text = parseAnalystText(item.kind, result.text);
        const view = mergeResult(item.kind, item.figures as AnalystFigures[typeof item.kind], text, {
          generatedAt: now,
          trigger: "weekly",
        });
        await storeAnalystResult(db, {
          userId: item.userId,
          budgetId: item.budgetId,
          kind: item.kind,
          trigger: "weekly",
          fingerprint: item.fingerprint,
          view,
          now,
        });
        captureServerEvent(item.userId, "agent_run", { agent, trigger: "scheduled" });
        stored += 1;
      } catch (error) {
        await recordAiFailure(db, {
          userId: item.userId,
          agent,
          runId,
          message: `${item.kind} weekly failed`,
          error,
        });
      }
    }
    await db
      .update(agentBatch)
      .set({ status: "collected", collectedAt: now })
      .where(eq(agentBatch.id, batch.id));
  }
  return stored;
}

// Today's slot: one batch with AG-03/04/05 for each user whose budget changed since their last result
// (AC-23.3). Paused from 80% of the monthly cap (AC-28.3).
export async function submitWeekly(
  db: Database,
  deps: DispatchDeps,
  now: Date,
  options: { only?: string[] } = {},
): Promise<{ weekly: "ran" | "paused"; submitted: number; skippedUnchanged: number }> {
  if ((await currentAiState(db, now)) !== "ok")
    return { weekly: "paused", submitted: 0, skippedUnchanged: 0 };
  const runDate = now.toISOString().slice(0, 10);
  const slot = daySlot(now);
  // Only people with a budget have anything to analyse.
  const withBudget = db
    .selectDistinct({ userId: budget.userId })
    .from(budget)
    .where(inArray(budget.status, ["active", "closed"]));
  const users = (
    await db
      .select({ userId: profile.userId, timezone: profile.timezone })
      .from(profile)
      .where(
        and(
          inArray(profile.userId, withBudget),
          ...(options.only ? [inArray(profile.userId, options.only)] : []),
        ),
      )
  ).filter((u) => weeklySlot(u.userId) === slot);
  const requests: BatchRequest[] = [];
  const items: BatchItem[] = [];
  const claimed: string[] = [];
  let skippedUnchanged = 0;
  const prepare = async (u: { userId: string; timezone: string | null }) => {
    if (!(await claim(db, "weekly_analysis", runDate, u.userId))) return;
    claimed.push(u.userId);
    const today = todayIn(u.timezone, now);
    const current = await getDashboardBudget(db, u.userId, today);
    if (!current) return;
    const fingerprint = budgetFingerprint(current);
    const latest = await Promise.all(KINDS.map((kind) => latestAgentResult(db, u.userId, current.id, kind)));
    KINDS.forEach((kind, i) => {
      if (latest[i]?.fingerprint === fingerprint) {
        skippedUnchanged += 1;
        return;
      }
      const figures = figuresFor(kind, current, today);
      const customId = `${kind}-${items.length}`;
      requests.push({ customId, params: analystBatchParams(kind, figures) });
      items.push({ customId, userId: u.userId, budgetId: current.id, kind, fingerprint, figures });
    });
  };
  for (let i = 0; i < users.length; i += USER_CONCURRENCY)
    await Promise.all(users.slice(i, i + USER_CONCURRENCY).map(prepare));
  let ok = true;
  if (requests.length > 0) {
    try {
      const id = await deps.batch.submit(requests);
      await db.insert(agentBatch).values({ id, items, submittedAt: now });
    } catch (error) {
      ok = false;
      await recordAiFailure(db, {
        userId: null,
        agent: "AG-03",
        runId: randomUUID(),
        message: "weekly batch submit failed",
        error,
      });
    }
  }
  for (const userId of claimed) await finish(db, "weekly_analysis", runDate, userId, ok);
  return { weekly: "ran", submitted: ok ? requests.length : 0, skippedUnchanged };
}

async function slotUsers(
  db: Database,
  now: Date,
  only?: string[],
): Promise<{ userId: string; timezone: string | null }[]> {
  const slot = daySlot(now);
  const rows = await db
    .select({ userId: profile.userId, timezone: profile.timezone })
    .from(profile)
    .where(only ? inArray(profile.userId, only) : undefined);
  return rows.filter((u) => weeklySlot(u.userId) === slot);
}

const SCOUT_CONCURRENCY = 5;

// AC-26.1 weekly (D-122): the Offer Scout for users in today's slot with a favorite provider. Off until
// FEATURE_OFFERS is on; paused from 80% of the monthly AI cap (AC-28.3).
export async function scoutOffers(
  db: Database,
  deps: DispatchDeps,
  now: Date,
  options: { only?: string[] } = {},
): Promise<OffersSummary> {
  if (!featureOn("OFFERS")) return { offers: "off", scouted: 0, found: 0 };
  if ((await currentAiState(db, now)) !== "ok") return { offers: "paused", scouted: 0, found: 0 };
  const runDate = now.toISOString().slice(0, 10);
  const inSlot = await slotUsers(db, now, options.only);
  const tz = new Map(inSlot.map((u) => [u.userId, u.timezone]));
  const users = await usersWithFavorites(db, [...tz.keys()]);
  const port = deps.scout ?? offerScoutPort();
  let scouted = 0;
  let found = 0;
  const run = async (userId: string) => {
    if (!(await claim(db, "offer_scout", runDate, userId))) return;
    found += await runOfferScout(db, port, userId, todayIn(tz.get(userId) ?? null, now), now);
    scouted += 1;
    await finish(db, "offer_scout", runDate, userId, true);
  };
  for (let i = 0; i < users.length; i += SCOUT_CONCURRENCY)
    await Promise.all(users.slice(i, i + SCOUT_CONCURRENCY).map(run));
  return { offers: "ran", scouted, found };
}

// AC-26.3 / D-123: one digest a week, in the user's slot, when "Weekly email digest" is on and there is
// something new; claimed in job_run so a second run the same day sends nothing.
export async function sendDigests(
  db: Database,
  deps: DispatchDeps,
  now: Date,
  options: { only?: string[] } = {},
): Promise<number> {
  if (!featureOn("OFFERS")) return 0;
  const runDate = now.toISOString().slice(0, 10);
  const users = await usersWithDigest(
    db,
    (await slotUsers(db, now, options.only)).map((u) => u.userId),
  );
  const appUrl = process.env.APP_URL ?? "";
  let sent = 0;
  for (const userId of users) {
    if (!(await claim(db, "weekly_digest", runDate, userId))) continue;
    try {
      const email = await buildDigest(db, userId, appUrl, now);
      if (email) {
        await deps.send(email);
        captureServerEvent(userId, "digest_sent", {});
        sent += 1;
      }
      await finish(db, "weekly_digest", runDate, userId, true);
    } catch {
      await finish(db, "weekly_digest", runDate, userId, false);
    }
  }
  return sent;
}

// AC-04.7: a reminder 7 days before the password expires, once per password.
export async function remindPasswords(db: Database, deps: DispatchDeps, now: Date): Promise<number> {
  const rows = await db
    .select({ userId: profile.userId, changedAt: profile.passwordChangedAt, email: authUser.email })
    .from(profile)
    .innerJoin(authUser, eq(authUser.id, profile.userId))
    .where(
      and(
        lte(profile.passwordChangedAt, new Date(now.getTime() - PASSWORD_REMINDER_DAYS * DAY_MS)),
        gt(profile.passwordChangedAt, new Date(now.getTime() - PASSWORD_MAX_AGE_DAYS * DAY_MS)),
      ),
    );
  let sent = 0;
  for (const row of rows) {
    const changed = row.changedAt!.toISOString().slice(0, 10);
    if (!(await claim(db, "password_reminder", changed, row.userId))) continue;
    try {
      await deps.send({
        to: row.email,
        subject: "Your Budgety password expires in 7 days",
        text: "Your Budgety password expires in 7 days. Change it any time in Settings → Security; after it expires you'll be asked to set a new one when you log in.",
      });
      await finish(db, "password_reminder", changed, row.userId, true);
      sent += 1;
    } catch {
      await finish(db, "password_reminder", changed, row.userId, false);
    }
  }
  return sent;
}

// The owner hears once at 50% and once at 80% of the month's AI cap (architecture § 5.3).
export async function ownerMeterAlerts(db: Database, deps: DispatchDeps, now: Date): Promise<number[]> {
  const to = process.env.AI_OWNER_EMAIL;
  if (!to) return [];
  const month = aiSpendKey(now).slice("ai_spend:".length);
  const sentKey = `ai_owner_alert:${month}`;
  const [spent, sentPct] = await Promise.all([
    getAppCounter(db, aiSpendKey(now)),
    getAppCounter(db, sentKey),
  ]);
  const cap = capUsd();
  const due = ownerAlertsDue(
    spent,
    cap,
    OWNER_ALERT_SHARES.filter((s) => s * 100 <= sentPct),
  );
  if (due.length === 0) return [];
  const top = Math.max(...due);
  await deps.send({
    to,
    subject: `Budgety AI spend at ${Math.round(top * 100)}% of the monthly cap`,
    text: `AI spend this month (${month}) is $${spent.toFixed(2)} of the $${cap.toFixed(2)} cap.${top >= 0.8 ? " Weekly analyses are paused until next month; on-demand runs stop at the cap." : ""}`,
  });
  await addToAppCounter(db, sentKey, top * 100 - sentPct);
  return due;
}

// The daily run (C-08, D-119). Each step catches its own failure so one doesn't stop the rest.
export async function runDispatch(
  db: Database,
  now = new Date(),
  deps: DispatchDeps = { batch: batchPort(), send: sendEmail },
): Promise<DispatchSummary> {
  const today = now.toISOString().slice(0, 10);
  const step = async <T>(name: string, fallback: T, fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (error) {
      await recordAiFailure(db, {
        userId: null,
        agent: "dispatcher",
        runId: randomUUID(),
        message: name,
        error,
      });
      return fallback;
    }
  };
  const closed = await step("close budgets", 0, () => closeEndedBudgets(db, today));
  const swept = await step("orphan sweep", 0, () => sweepImportOrphans(db, now));
  const collected = await step("collect batches", 0, () => collectBatches(db, deps, now));
  const weekly = await step(
    "submit weekly",
    { weekly: "ran" as const, submitted: 0, skippedUnchanged: 0 },
    () => submitWeekly(db, deps, now),
  );
  const offers = await step(
    "offer scout",
    { offers: "ran" as const, scouted: 0, found: 0 } as OffersSummary,
    () => scoutOffers(db, deps, now),
  );
  const digests = await step("weekly digest", 0, () => sendDigests(db, deps, now));
  const passwordReminders = await step("password reminders", 0, () => remindPasswords(db, deps, now));
  const ownerAlerts = await step("owner meter", [] as number[], () => ownerMeterAlerts(db, deps, now));
  // Last, after the batches were collected: D-146 retention of AI records.
  const pruned = await step("ai retention", { logs: 0, results: 0, batches: 0 }, () =>
    pruneAiRecords(db, now),
  );
  return { closed, swept, collected, ...weekly, passwordReminders, ownerAlerts, offers, digests, pruned };
}
