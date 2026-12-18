"use server";

import { revalidatePath } from "next/cache";
import { requireAppUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { allocateManually } from "@/lib/data/transactions";
import { deleteSuggestion, readySuggestion, skipSuggestion } from "@/lib/data/allocationSuggestions";
import { suggestAllocations } from "@/lib/agents/suggest";
import { TRANSACTION_MESSAGES } from "@/lib/domain/transactions";

const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

// D-113: called once when Needs review shows rows without a suggestion.
export async function suggestAllocationsAction(ids: string[]): Promise<void> {
  const { user } = await requireAppUser();
  const valid = ids.filter(isUuid).slice(0, 50);
  if (valid.length === 0) return;
  await suggestAllocations(getDb(), user.id, valid);
  revalidatePath("/transactions");
}

export type SuggestionActionState = { error?: string; done?: "approved" | "skipped" };

// AC-18.3: Approve allocates through the manual path (D-095), so the same checks apply.
export async function approveSuggestionAction(
  _state: SuggestionActionState,
  formData: FormData,
): Promise<SuggestionActionState> {
  const { user } = await requireAppUser();
  const id = formData.get("id");
  if (!isUuid(id)) return { error: "Transaction not found" };
  const db = getDb();
  const suggestion = await readySuggestion(db, user.id, id);
  if (!suggestion) return { error: "This suggestion is no longer available. Allocate it by hand." };
  const result = await allocateManually(db, user.id, id, suggestion.itemId);
  if (result.kind !== "ok") {
    if (result.kind === "no_rate") return { error: TRANSACTION_MESSAGES.noRate(result.date) };
    if (result.kind === "invalid") return { error: result.message };
    return { error: "This transaction no longer needs review." };
  }
  await deleteSuggestion(db, user.id, id);
  revalidatePath("/transactions");
  revalidatePath("/dashboard");
  return { done: "approved" };
}

export async function skipSuggestionAction(
  _state: SuggestionActionState,
  formData: FormData,
): Promise<SuggestionActionState> {
  const { user } = await requireAppUser();
  const id = formData.get("id");
  if (!isUuid(id) || !(await skipSuggestion(getDb(), user.id, id))) return { error: "Transaction not found" };
  revalidatePath("/transactions");
  return { done: "skipped" };
}
