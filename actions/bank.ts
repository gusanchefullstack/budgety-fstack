"use server";

import { revalidatePath } from "next/cache";
import { requireAppUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { connectBank, disconnectBank, syncConnection, type SyncResult } from "@/lib/data/plaid";
import type { BankConnectionView } from "@/lib/domain/offers";
import { MAX_BANKS } from "@/lib/domain/plaid";
import { featureOn } from "@/lib/integrations/mode";
import { plaidPort } from "@/lib/integrations/plaid";

// S-20 (F-20). Server Actions rather than the route handlers architecture C-03 names (D-126): the calls come
// from the app's own page and need the session, nothing outside calls them.

const OFF = "Bank connection is turned off";
const FAILED = "We couldn't reach the bank. Try again in a minute.";

function syncMessage(sync: SyncResult): string {
  if (sync.kind === "ok")
    return sync.reviews === 0
      ? "No new transactions."
      : `${sync.transactions} transaction${sync.transactions === 1 ? "" : "s"} ready to review in ${sync.reviews} import${sync.reviews === 1 ? "" : "s"}.`;
  if (sync.kind === "not_ready") return "The bank is still preparing your transactions. Refresh in a minute.";
  if (sync.kind === "busy") return "Already refreshing.";
  return FAILED;
}

export async function createLinkTokenAction(): Promise<{ token?: string; error?: string }> {
  const { user } = await requireAppUser();
  if (!featureOn("PLAID")) return { error: OFF };
  try {
    return { token: await plaidPort().createLinkToken(user.id) };
  } catch {
    return { error: FAILED };
  }
}

export async function connectBankAction(
  publicToken: string,
): Promise<{ view?: BankConnectionView; message?: string; error?: string }> {
  const { user } = await requireAppUser();
  if (!featureOn("PLAID")) return { error: OFF };
  if (typeof publicToken !== "string" || publicToken.length === 0 || publicToken.length > 200)
    return { error: FAILED };
  const result = await connectBank(getDb(), plaidPort(), user.id, publicToken, { waitMs: 20_000 });
  if (result.kind === "limit") return { error: `You can connect up to ${MAX_BANKS} banks.` };
  if (result.kind === "duplicate") return { error: `${result.institution} is already connected.` };
  if (result.kind === "error") return { error: FAILED };
  revalidatePath("/import");
  return { view: result.view, message: syncMessage(result.sync) };
}

const isId = (id: unknown): id is string =>
  typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

export async function refreshBankAction(
  connectionId: string,
): Promise<{ message?: string; error?: string; syncedAt?: string }> {
  const { user } = await requireAppUser();
  if (!featureOn("PLAID")) return { error: OFF };
  if (!isId(connectionId)) return { error: "That bank isn't connected." };
  const sync = await syncConnection(getDb(), plaidPort(), user.id, connectionId, { waitMs: 5_000 });
  if (sync.kind === "none") return { error: "That bank isn't connected." };
  if (sync.kind === "error") return { error: FAILED };
  revalidatePath("/import");
  return { message: syncMessage(sync), syncedAt: new Date().toISOString() };
}

export async function disconnectBankAction(connectionId: string): Promise<{ error?: string }> {
  const { user } = await requireAppUser();
  if (!featureOn("PLAID")) return { error: OFF };
  if (!isId(connectionId)) return { error: "That bank isn't connected." };
  const result = await disconnectBank(getDb(), plaidPort(), user.id, connectionId);
  if (typeof result === "object") return { error: FAILED };
  revalidatePath("/import");
  return {};
}
