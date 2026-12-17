"use server";

import { randomUUID } from "node:crypto";
import convertHeic from "heic-convert";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAppUser } from "@/lib/auth/session";
import { captureServerEvent } from "@/lib/analytics/server";
import { AGENT_NAME, documentExtractor } from "@/lib/agents/documentExtractor";
import { getDb } from "@/lib/data/db";
import { createProvider, listSelectableProviders } from "@/lib/data/providers";
import {
  allocateManually,
  confirmTransactions,
  deleteTransaction,
  reverseTransaction,
  saveTransaction,
  type AllocationOutcome,
  type TxWriteResult,
} from "@/lib/data/transactions";
import { addToAppCounter, getAppCounter, writeAgentLog } from "@/lib/data/usage";
import { AI_PAUSED_MESSAGE, aiSpendKey, costUsd, isOverCap, monthlyCapUsd } from "@/lib/domain/aiBudget";
import { todayIn } from "@/lib/domain/dates";
import { isValidCurrency } from "@/lib/domain/entities";
import { isUuid } from "@/lib/domain/ids";
import {
  cleanReceiptFields,
  isOwnReceiptPath,
  isReadable,
  matchProvider,
  mediaTypeOfPath,
  receiptPrefix,
  RECEIPT_MAX_BYTES,
  type ReceiptScanResult,
} from "@/lib/domain/receipts";
import {
  parseTransactionForm,
  TRANSACTION_MESSAGES,
  transactionFields,
  type TransactionField,
} from "@/lib/domain/transactions";
import { formFields, type DeleteState, type EntityFormState } from "@/lib/forms/formData";
import { blobEnv, deletePathname, readPrivateBytes } from "@/lib/integrations/blob";

export type TransactionFormState = EntityFormState<TransactionField>;
export type ActionMessage = { error?: string; message?: string };

const NOT_FOUND = "This transaction no longer exists.";
const SOMETHING_WRONG = "Something went wrong. Try again.";
// Our own cap on what goes to the model (keeps cost bounded; photos are already shrunk in the browser).
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

async function session(): Promise<{ userId: string; today: string }> {
  const { user, profile } = await requireAppUser();
  return { userId: user.id, today: todayIn(profile.timezone) };
}

function refresh(): void {
  revalidatePath("/transactions", "layout");
  revalidatePath("/dashboard");
  revalidatePath("/budgets", "layout");
  revalidatePath("/accounts", "layout");
}

function outcomeMessage(outcome: AllocationOutcome, type: string): string {
  if (outcome.kind === "allocated") return TRANSACTION_MESSAGES.allocatedTo(outcome.itemName);
  if (outcome.kind === "review") return TRANSACTION_MESSAGES.needsReview;
  // AC-16.7: income or expense dated outside every budget; transfers never allocate (rule 8).
  return type === "transfer" ? TRANSACTION_MESSAGES.saved : TRANSACTION_MESSAGES.unallocated;
}

function failure(
  result: Exclude<TxWriteResult, { kind: "ok" }>,
  values: Record<string, string>,
): TransactionFormState {
  switch (result.kind) {
    case "not_found":
      return { error: NOT_FOUND, values };
    case "locked":
      return { error: TRANSACTION_MESSAGES.locked, values };
    case "no_rate":
      return { errors: { currency: [TRANSACTION_MESSAGES.noRate(result.date)] }, values };
    case "invalid":
      return result.field === "itemId"
        ? { error: result.message, values }
        : { errors: { [result.field]: [result.message] }, values };
  }
}

const withMessage = (path: string, message: string) => `${path}?message=${encodeURIComponent(message)}`;

// S-13 save (AC-16.1, AC-16.2, AC-18.1/18.2): Confirmed, then the rule; back to the list with what happened.
export async function saveTransactionAction(
  _prev: TransactionFormState,
  formData: FormData,
): Promise<TransactionFormState> {
  const { userId } = await session();
  const values = formFields(formData, [...transactionFields, "id", "source"]);
  const parsed = parseTransactionForm(values);
  if (!parsed.ok) return { errors: parsed.errors, values };
  const id = values.id && isUuid(values.id) ? values.id : null;
  const source = values.source === "receipt" ? "receipt" : "manual";
  const result = await saveTransaction(getDb(), userId, id, parsed.data, source);
  if (result.kind !== "ok") return failure(result, values);
  refresh();
  if (!id) captureServerEvent(userId, "transaction_created", { source });
  redirect(withMessage(`/transactions/${result.id}`, outcomeMessage(result.outcome, parsed.data.type)));
}

export async function deleteTransactionAction(_prev: DeleteState, formData: FormData): Promise<DeleteState> {
  const { userId } = await session();
  const id = String(formData.get("id") ?? "");
  if (!isUuid(id)) return { error: NOT_FOUND };
  const result = await deleteTransaction(getDb(), userId, id);
  if (result === "not_found") return { error: NOT_FOUND };
  if (result === "locked") return { error: TRANSACTION_MESSAGES.locked };
  refresh();
  redirect(withMessage("/transactions", TRANSACTION_MESSAGES.deleted));
}

// AC-16.4: the reversal is dated today in the user's timezone.
export async function reverseTransactionAction(
  _prev: ActionMessage,
  formData: FormData,
): Promise<ActionMessage> {
  const { userId, today } = await session();
  const id = String(formData.get("id") ?? "");
  if (!isUuid(id)) return { error: NOT_FOUND };
  const result = await reverseTransaction(getDb(), userId, id, today);
  if (result.kind === "not_found") return { error: NOT_FOUND };
  if (result.kind === "not_reversible") return { error: TRANSACTION_MESSAGES.alreadyReversed };
  refresh();
  redirect(withMessage(`/transactions/${result.id}`, TRANSACTION_MESSAGES.reversed));
}

// D-095: manual allocation of a Needs-review transaction.
export async function allocateTransactionAction(
  _prev: ActionMessage,
  formData: FormData,
): Promise<ActionMessage> {
  const { userId } = await session();
  const id = String(formData.get("id") ?? "");
  const itemId = String(formData.get("itemId") ?? "");
  if (!isUuid(id)) return { error: NOT_FOUND };
  if (!isUuid(itemId)) return { error: TRANSACTION_MESSAGES.chooseItem };
  const result = await allocateManually(getDb(), userId, id, itemId);
  if (result.kind !== "ok") {
    if (result.kind === "no_rate") return { error: TRANSACTION_MESSAGES.noRate(result.date) };
    if (result.kind === "invalid") return { error: result.message };
    if (result.kind === "locked")
      return { error: "Only transactions that need review can be allocated here." };
    return { error: NOT_FOUND };
  }
  refresh();
  const message =
    result.outcome.kind === "allocated"
      ? TRANSACTION_MESSAGES.manualAllocated(result.outcome.itemName)
      : TRANSACTION_MESSAGES.noBucket;
  redirect(withMessage(`/transactions/${id}`, message));
}

// AC-18.5: one or many Pending transactions.
export async function confirmTransactionsAction(
  _prev: ActionMessage,
  formData: FormData,
): Promise<ActionMessage> {
  const { userId } = await session();
  const ids = formData.getAll("ids").map(String).filter(isUuid);
  if (ids.length === 0) return { error: "Select at least one transaction" };
  const confirmed = await confirmTransactions(getDb(), userId, ids);
  refresh();
  const message = encodeURIComponent(TRANSACTION_MESSAGES.confirmed(confirmed));
  // The confirmed rows leave the Pending list, so the message travels in the URL (it may be empty now).
  if (formData.get("from") === "list") redirect(`/transactions?tab=pending&message=${message}`);
  redirect(`/transactions/${ids[0]}?message=${message}`);
}

async function toModelImage(
  bytes: Uint8Array,
  mediaType: string,
): Promise<{ image: Uint8Array; mediaType: string }> {
  if (mediaType !== "image/heic") return { image: bytes, mediaType };
  // D-096: Claude doesn't read HEIC.
  const jpeg = await convertHeic({ buffer: bytes, format: "JPEG", quality: 0.6 });
  return { image: new Uint8Array(jpeg), mediaType: "image/jpeg" };
}

// F-17: read an uploaded receipt (AC-17.1), match the merchant (AC-17.2), never save (AC-17.3). The file is
// deleted right after, whatever happens (D-055).
export async function scanReceiptAction(pathname: string): Promise<ReceiptScanResult> {
  const { userId } = await session();
  const unreadable: ReceiptScanResult = { ok: false, error: TRANSACTION_MESSAGES.receiptUnreadable };
  if (!isOwnReceiptPath(pathname, receiptPrefix(blobEnv(), userId))) return unreadable;
  const db = getDb();
  const runId = randomUUID();
  try {
    const spent = await getAppCounter(db, aiSpendKey(new Date()));
    if (isOverCap(spent, monthlyCapUsd(process.env.AI_MONTHLY_CAP_USD)))
      return { ok: false, error: AI_PAUSED_MESSAGE };
    const bytes = await readPrivateBytes(pathname);
    if (!bytes || bytes.length === 0 || bytes.length > RECEIPT_MAX_BYTES) return unreadable;
    const { image, mediaType } = await toModelImage(bytes, mediaTypeOfPath(pathname));
    if (image.length > MAX_IMAGE_BYTES) return unreadable;

    const { receipt, usage } = await documentExtractor().readReceipt({ image, mediaType });
    const cost = costUsd(usage.tokensIn, usage.tokensOut);
    await addToAppCounter(db, aiSpendKey(new Date()), cost);
    await writeAgentLog(db, {
      userId,
      agent: AGENT_NAME,
      runId,
      level: "info",
      message: "receipt read",
      inputSummary: { kind: "receipt", mediaType, bytes: image.length },
      tokensIn: usage.tokensIn,
      tokensOut: usage.tokensOut,
      costUsd: cost,
    });
    captureServerEvent(userId, "agent_run", { agent: "AG-07", trigger: "on_demand" });

    const fields = cleanReceiptFields(receipt);
    if (!isReadable(fields)) return unreadable;
    const providers = fields.merchant ? await listSelectableProviders(db, userId) : [];
    const match = fields.merchant ? matchProvider(fields.merchant, providers) : null;
    return {
      ok: true,
      fields,
      provider: match ? { id: match.id, name: match.name } : null,
      createProviderName: match ? null : fields.merchant,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    console.error("[actions/scanReceiptAction]", message);
    await writeAgentLog(db, {
      userId,
      agent: AGENT_NAME,
      runId,
      level: "error",
      message: "receipt extraction failed",
      inputSummary: { kind: "receipt" },
      error: message,
    }).catch(() => undefined);
    return unreadable;
  } finally {
    await deletePathname(pathname).catch(() => undefined);
  }
}

// AC-17.2: "Create provider <name>" with just the name (category Other) and the receipt's currency.
export async function createProviderFromReceiptAction(
  name: string,
  currency: string,
): Promise<{ id: string; name: string } | { error: string }> {
  const { userId } = await session();
  const clean = name.trim().slice(0, 120);
  if (!clean) return { error: "The provider needs a name" };
  try {
    const row = await createProvider(getDb(), userId, {
      name: clean,
      category: "other",
      currency: isValidCurrency(currency) ? currency : "USD",
      country: null,
      address: null,
      domain: null,
    });
    captureServerEvent(userId, "entity_created", { type: "provider" });
    revalidatePath("/providers");
    return { id: row.id, name: row.name };
  } catch {
    return { error: SOMETHING_WRONG };
  }
}
