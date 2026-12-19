"use server";

import { revalidatePath } from "next/cache";
import { requireAppUser } from "@/lib/auth/session";
import { captureServerEvent } from "@/lib/analytics/server";
import { findBrandDetails } from "@/lib/agents/brandDetails";
import { currentAiState } from "@/lib/ai/meter";
import {
  applyDetails,
  itemsMissingDetails,
  markDetailsChecked,
  type DetailsKind,
} from "@/lib/data/brandDetails";
import { getDb } from "@/lib/data/db";
import { takeDailyUse } from "@/lib/data/usage";
import { AI_PAUSED_MESSAGE } from "@/lib/domain/aiBudget";
import {
  DAILY_DETAILS_LIMIT,
  DETAILS_MAX,
  DETAILS_MESSAGES,
  hasDetails,
  parseDetails,
  type BrandDetails,
  type DetailsSuggestion,
} from "@/lib/domain/brandDetails";
import { todayIn } from "@/lib/domain/dates";
import { isUuid } from "@/lib/domain/ids";

const asKind = (value: unknown): DetailsKind => (value === "payor" ? "payor" : "provider");

// D-134: suggests details for the user's payors or providers that lack them. Nothing is saved here.
export async function suggestDetailsAction(
  rawKind: DetailsKind,
): Promise<{ suggestions: DetailsSuggestion[]; checked: number } | { error: string }> {
  const { user, profile } = await requireAppUser();
  const kind = asKind(rawKind);
  const db = getDb();
  const items = await itemsMissingDetails(db, user.id, kind);
  if (items.length === 0) return { suggestions: [], checked: 0 };
  if ((await currentAiState(db)) === "stopped") return { error: AI_PAUSED_MESSAGE };
  const day = todayIn(profile.timezone);
  if ((await takeDailyUse(db, user.id, `details:${day}`, DAILY_DETAILS_LIMIT)) === null)
    return { error: DETAILS_MESSAGES.limit };
  const { details, stopped } = await findBrandDetails(db, user.id, items);
  if (stopped) return { error: AI_PAUSED_MESSAGE };
  if (details.every((d) => d === null)) return { error: DETAILS_MESSAGES.failed };
  captureServerEvent(user.id, "agent_run", { agent: "AG-07", trigger: "on_demand" });
  const answered = items.flatMap((item, i) => {
    const d = details[i];
    return d ? [{ item, d }] : [];
  });
  const suggestions = answered
    .map(({ item, d }): DetailsSuggestion => {
      // Only what is blank today is offered.
      return {
        id: item.id,
        name: item.name,
        domain: item.has.domain ? null : d.domain,
        country: item.has.country ? null : d.country,
        city: item.has.address ? null : d.city,
        state: item.has.address ? null : d.state,
      };
    })
    .filter(hasDetails);
  // Nothing found: not asked again. The suggested ones are settled when the user saves or dismisses them.
  const suggested = new Set(suggestions.map((s) => s.id));
  await markDetailsChecked(
    db,
    user.id,
    kind,
    answered.map(({ item }) => item.id).filter((id) => !suggested.has(id)),
  );
  return { suggestions, checked: answered.length };
}

export async function applyDetailsAction(
  rawKind: DetailsKind,
  input: DetailsSuggestion[],
  dismissedIds: string[],
): Promise<{ saved: number } | { error: string }> {
  const { user } = await requireAppUser();
  const kind = asKind(rawKind);
  const rows: (BrandDetails & { id: string })[] = [];
  for (const value of Array.isArray(input) ? input.slice(0, DETAILS_MAX) : []) {
    if (typeof value?.id !== "string" || !isUuid(value.id)) continue;
    const parsed = parseDetails(value);
    if (parsed === "bad_website") return { error: DETAILS_MESSAGES.badWebsite };
    rows.push({ id: value.id, ...parsed });
  }
  const dismissed = (Array.isArray(dismissedIds) ? dismissedIds.slice(0, DETAILS_MAX) : []).filter(
    (id) => typeof id === "string" && isUuid(id),
  );
  if (rows.length === 0 && dismissed.length === 0) return { error: DETAILS_MESSAGES.none };
  const saved = await applyDetails(getDb(), user.id, kind, rows, dismissed);
  revalidatePath("/", "layout");
  return { saved };
}
