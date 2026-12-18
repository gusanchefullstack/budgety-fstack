import "server-only";
import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { and, desc, eq, inArray, isNotNull, isNull, max } from "drizzle-orm";
import type { Database } from "@/lib/data/db";
import { alert, authUser, jobRun, offer, profile, profileInsight, provider } from "@/db/schema";
import { captureServerEvent } from "@/lib/analytics/server";
import { currentAiState, recordAiFailure, recordAiUsage } from "@/lib/ai/meter";
import { AGENT_CODE, ScoutError, type OfferScoutPort } from "@/lib/agents/offerScout";
import { activeAlerts } from "@/lib/data/alerts";
import type { IsoDate } from "@/lib/domain/dates";
import { digestEmail, type OfferView } from "@/lib/domain/offers";
import {
  cleanOffers,
  cleanOffersPageUrl,
  MAX_SCOUT_PAGES,
  MAX_WEEKLY_DISCOVERIES,
  NEW_OFFER_DAYS,
  scoutToolUsd,
  type ScoutUsage,
} from "@/lib/domain/offerScout";
import { featureOn } from "@/lib/integrations/mode";

const DAY_MS = 86_400_000;

async function meter(
  db: Database,
  userId: string,
  runId: string,
  message: string,
  usage: ScoutUsage,
  now: Date,
): Promise<void> {
  await recordAiUsage(db, {
    userId,
    agent: AGENT_CODE,
    runId,
    message,
    usage,
    extraUsd: scoutToolUsd(usage),
    inputSummary: { searches: usage.searches },
    now,
  });
}

// AC-26.1: one web search finds a newly favorited provider's offers/news page and stores its URL. Skipped
// when the feature is off, the AI budget is paused (AC-28.3), or the provider already has a page.
export async function discoverOffersPage(
  db: Database,
  port: OfferScoutPort,
  userId: string,
  providerId: string,
  now = new Date(),
): Promise<string | null> {
  if (!featureOn("OFFERS") || (await currentAiState(db, now)) !== "ok") return null;
  const [row] = await db
    .select({
      name: provider.name,
      domain: provider.domain,
      url: provider.offerPageUrl,
      favorite: provider.favorite,
    })
    .from(provider)
    .where(and(eq(provider.id, providerId), eq(provider.userId, userId), isNull(provider.archivedAt)));
  if (!row || !row.favorite || row.url) return null;
  const runId = randomUUID();
  try {
    const found = await port.findOffersPage(row.name, row.domain);
    await meter(db, userId, runId, "offers page lookup", found.usage, now);
    const url = cleanOffersPageUrl(found.url);
    if (url)
      await db
        .update(provider)
        .set({ offerPageUrl: url })
        .where(and(eq(provider.id, providerId), eq(provider.userId, userId)));
    return url;
  } catch (error) {
    if (error instanceof ScoutError) await meter(db, userId, runId, "offers page lookup", error.usage, now);
    await recordAiFailure(db, {
      userId,
      agent: AGENT_CODE,
      runId,
      message: "offers page lookup failed",
      error,
    });
    return null;
  }
}

// AC-26.1 weekly: fetch the stored pages of the user's favorites and run at most 2 searches from their
// routines, hobbies and family; new offers are stored (one per link and title) and each raises an alert
// (AC-28.1). Returns the number of new offers. The caller checks the AI state and the feature flag.
export async function runOfferScout(
  db: Database,
  port: OfferScoutPort,
  userId: string,
  today: IsoDate,
  now = new Date(),
): Promise<number> {
  const favorites = await db
    .select({ id: provider.id, name: provider.name, domain: provider.domain, pageUrl: provider.offerPageUrl })
    .from(provider)
    .where(and(eq(provider.userId, userId), eq(provider.favorite, true), isNull(provider.archivedAt)))
    .orderBy(provider.createdAt);
  if (favorites.length === 0) return 0;
  for (const f of favorites.filter((f) => !f.pageUrl).slice(0, MAX_WEEKLY_DISCOVERIES))
    f.pageUrl = await discoverOffersPage(db, port, userId, f.id, now);
  const withPages = favorites
    .filter((f): f is typeof f & { pageUrl: string } => Boolean(f.pageUrl))
    .slice(0, MAX_SCOUT_PAGES);
  const [insight] = await db.select().from(profileInsight).where(eq(profileInsight.userId, userId));
  const [me] = await db
    .select({ home: profile.homeAddress, job: profile.jobAddress })
    .from(profile)
    .where(eq(profile.userId, userId));
  const city = me?.home?.city || me?.job?.city || null;
  if (withPages.length === 0 && !insight) return 0;
  const runId = randomUUID();
  try {
    const result = await port.scout({
      favorites: withPages,
      city,
      hobbies: insight?.hobbies ?? [],
      routines: insight ? [...insight.routines.weekday, ...insight.routines.weekend] : [],
      family: insight?.family ?? [],
      today,
    });
    await meter(db, userId, runId, "offer scout weekly", result.usage, now);
    const clean = cleanOffers(result.offers, withPages, today);
    if (clean.length === 0) return 0;
    const inserted = await db
      .insert(offer)
      .values(clean.map((o) => ({ ...o, userId, foundAt: now })))
      .onConflictDoNothing()
      .returning({ id: offer.id, title: offer.title, providerId: offer.providerId });
    if (inserted.length > 0) {
      const names = new Map(favorites.map((f) => [f.id, f.name]));
      await db
        .insert(alert)
        .values(
          inserted.map((o) => ({
            userId,
            kind: "offer" as const,
            key: `offer:${o.id}`,
            level: "info" as const,
            title: `New offer: ${o.providerId ? `${names.get(o.providerId)}: ` : ""}${o.title}`,
            href: "/advisor?tab=offers",
          })),
        )
        .onConflictDoNothing();
      captureServerEvent(userId, "offers_found", { count: inserted.length });
    }
    return inserted.length;
  } catch (error) {
    if (error instanceof ScoutError) await meter(db, userId, runId, "offer scout weekly", error.usage, now);
    await recordAiFailure(db, {
      userId,
      agent: AGENT_CODE,
      runId,
      message: "offer scout weekly failed",
      error,
    });
    return 0;
  }
}

export async function countFavorites(db: Database, userId: string): Promise<number> {
  const rows = await db
    .select({ id: provider.id })
    .from(provider)
    .where(and(eq(provider.userId, userId), eq(provider.favorite, true), isNull(provider.archivedAt)));
  return rows.length;
}

// AC-26.2: the user's offers, newest first; "New" for those found in the last 7 days.
export async function listOffers(
  db: Database,
  userId: string,
  now = new Date(),
  limit = 50,
): Promise<OfferView[]> {
  const rows = await db
    .select({
      id: offer.id,
      title: offer.title,
      summary: offer.summary,
      url: offer.url,
      validUntil: offer.validUntil,
      foundAt: offer.foundAt,
      providerId: provider.id,
      providerName: provider.name,
      providerDomain: provider.domain,
    })
    .from(offer)
    .leftJoin(provider, eq(provider.id, offer.providerId))
    .where(and(eq(offer.userId, userId), isNull(offer.dismissedAt)))
    .orderBy(desc(offer.foundAt), offer.title)
    .limit(limit);
  const since = now.getTime() - NEW_OFFER_DAYS * DAY_MS;
  return rows.map((r) => ({
    id: r.id,
    provider: r.providerId ? { id: r.providerId, name: r.providerName!, domain: r.providerDomain } : null,
    title: r.title,
    summary: r.summary,
    url: r.url,
    validUntil: r.validUntil,
    foundOn: r.foundAt.toISOString().slice(0, 10),
    isNew: r.foundAt.getTime() >= since,
  }));
}

// The last day the weekly scout finished for this user ("last checked" on the Offers tab).
export async function lastScoutRun(db: Database, userId: string): Promise<IsoDate | null> {
  const [row] = await db
    .select({ day: max(jobRun.runDate) })
    .from(jobRun)
    .where(and(eq(jobRun.userId, userId), eq(jobRun.job, "offer_scout"), eq(jobRun.status, "done")));
  return row?.day ?? null;
}

// AC-26.3 / D-123: the weekly digest for one user, or null when it is off or there is nothing new.
export async function buildDigest(
  db: Database,
  userId: string,
  appUrl: string,
  now = new Date(),
): Promise<{ to: string; subject: string; text: string } | null> {
  const [me] = await db
    .select({ on: profile.digestEmail, firstName: profile.firstName, email: authUser.email })
    .from(profile)
    .innerJoin(authUser, eq(authUser.id, profile.userId))
    .where(eq(profile.userId, userId));
  if (!me?.on) return null;
  const offers = (await listOffers(db, userId, now)).filter((o) => o.isNew);
  const alerts = (await activeAlerts(db, userId, 10)).filter((a) => a.kind !== "offer");
  const email = digestEmail({
    firstName: me.firstName,
    appUrl,
    offers,
    alerts: alerts.map((a) => ({ title: a.title, href: a.href })),
  });
  return email ? { to: me.email, ...email } : null;
}

// Users in a weekly slot who have something for the scout or the digest.
export async function usersWithFavorites(db: Database, userIds: string[]): Promise<string[]> {
  if (userIds.length === 0) return [];
  const rows = await db
    .selectDistinct({ userId: provider.userId })
    .from(provider)
    .where(and(inArray(provider.userId, userIds), eq(provider.favorite, true), isNull(provider.archivedAt)));
  return rows.map((r) => r.userId);
}

export async function usersWithDigest(db: Database, userIds: string[]): Promise<string[]> {
  if (userIds.length === 0) return [];
  const rows = await db
    .select({ userId: profile.userId })
    .from(profile)
    .where(and(inArray(profile.userId, userIds), eq(profile.digestEmail, true), isNotNull(profile.userId)));
  return rows.map((r) => r.userId);
}

// AC-26.1 trigger: after starring providers, look up the offers page of the ones that have none, in the
// background (Next after()), at most `limit` at a time. Errors are logged by discoverOffersPage.
export function discoverAfterFavoriting(
  db: Database,
  port: OfferScoutPort,
  userId: string,
  limit = 10,
): void {
  if (!featureOn("OFFERS")) return;
  const work = async () => {
    const missing = await db
      .select({ id: provider.id })
      .from(provider)
      .where(
        and(
          eq(provider.userId, userId),
          eq(provider.favorite, true),
          isNull(provider.offerPageUrl),
          isNull(provider.archivedAt),
        ),
      )
      .orderBy(desc(provider.createdAt))
      .limit(limit);
    for (const row of missing) await discoverOffersPage(db, port, userId, row.id);
  };
  try {
    after(work);
  } catch (error) {
    console.error("[offers] discovery not scheduled:", error);
  }
}
