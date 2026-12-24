"use server";

// F-13 actions: thin wrappers around the pure form rules (lib/domain/budgetForms) and the user-scoped
// data layer (lib/data/budgets). "Today" is the user's own date, from their profile timezone.
import { finishSetupWithBudget } from "@/lib/data/profile";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAppUser } from "@/lib/auth/session";
import { captureServerEvent } from "@/lib/analytics/server";
import { assistedDraft } from "@/lib/data/assisted";
import { getDb } from "@/lib/data/db";
import { ASSISTED_MESSAGES } from "@/lib/domain/assistedBudget";
import { enoughHistory, historyTree, parseTreeForm, STARTER_CATEGORIES } from "@/lib/domain/budgetTree";
import { placeSavedTransactions } from "@/lib/data/transactions";
import { buildAutomaticBudget } from "@/lib/agents/buildBudget";
import {
  approveDraft,
  createBudget,
  deleteBudget,
  deleteCategory,
  deleteItem,
  getBudget,
  saveItem,
  saveTree,
  updateBudget,
  type SaveBudgetResult,
} from "@/lib/data/budgets";
import { budgetFields, itemFields, parseBudgetForm, parseItemForm } from "@/lib/domain/budgetForms";
import { BUDGET_MESSAGES } from "@/lib/domain/budgets";
import { todayIn } from "@/lib/domain/dates";
import { isUuid } from "@/lib/domain/ids";
import { formFields, type DeleteState, type EntityFormState } from "@/lib/forms/formData";

const NOT_FOUND = "This budget no longer exists.";
const CLOSED = "This budget is closed. Closed budgets are read-only.";

async function session(): Promise<{ userId: string; today: string }> {
  const { user, profile } = await requireAppUser();
  return { userId: user.id, today: todayIn(profile.timezone) };
}

function idOf(formData: FormData, key: string): string | null {
  const value = formData.get(key);
  return typeof value === "string" && isUuid(value) ? value : null;
}

function refresh(budgetId?: string): void {
  revalidatePath("/budgets");
  if (budgetId) revalidatePath(`/budgets/${budgetId}`);
}

// S-10 create (then open the editor) and S-11 "Details and goal" (AC-13.2 – AC-13.6, AC-13.14).
export async function saveBudgetAction(
  _state: EntityFormState<string>,
  formData: FormData,
): Promise<EntityFormState<string>> {
  const { userId, today } = await session();
  const values = formFields(formData, budgetFields);
  const rawId = formData.get("id");
  const editing = typeof rawId === "string" && rawId !== "";
  const id = idOf(formData, "id");
  if (editing && !id) return { error: NOT_FOUND, values };
  const db = getDb();
  // D-149: two ways to start. "From my history" fills the tree from the user's transactions, or, with
  // little history, asks the Budget Builder (F-15), which proposes the goal itself.
  const start = editing ? null : formData.get("start") === "history" ? "history" : "empty";
  const history = start === "history" ? await assistedDraft(db, userId, today) : null;
  const automatic = start === "history" && !enoughHistory(history);
  if (automatic && !values.savingsTarget) values.savingsTarget = "0";
  const existing = id ? await getBudget(db, userId, id) : null;
  if (id && !existing) return { error: NOT_FOUND, values };
  const parsed = parseBudgetForm(values, today, existing?.startDate);
  if (!parsed.ok) return { errors: parsed.errors, values };
  // The amounts from history are in the currency most of it uses.
  if (history && !automatic && parsed.data.baseCurrency !== history.currency)
    return { errors: { baseCurrency: [ASSISTED_MESSAGES.currency(history.currency)] }, values };

  // AC-15.1: Automatic runs AG-01 and opens its Draft in the editor; AC-15.3 on failure.
  if (automatic) {
    const built = await buildAutomaticBudget(db, userId, parsed.data, today);
    if (!built.ok) return { error: built.error, values };
    refresh(built.id);
    await finishSetupWithBudget(db, userId);
    redirect(`/budgets/${built.id}`);
  }

  const result: SaveBudgetResult = id
    ? await updateBudget(db, userId, id, parsed.data, today)
    : await createBudget(
        db,
        userId,
        parsed.data,
        [],
        undefined,
        history && !automatic ? historyTree(history) : STARTER_CATEGORIES,
        history && !automatic ? "assisted" : "manual",
      );
  switch (result.kind) {
    case "overlap":
      return { errors: { startDate: [BUDGET_MESSAGES.overlaps(result.name)] }, values };
    case "item_outside":
      return { errors: { startDate: [BUDGET_MESSAGES.itemOutside(result.name)] }, values };
    case "currency_locked":
      return { errors: { baseCurrency: [BUDGET_MESSAGES.currencyLocked] }, values };
    case "closed":
      return { error: CLOSED, values };
    case "not_found":
      return { error: NOT_FOUND, values };
    case "saved":
      refresh(result.id);
      if (!id) {
        // D-147: a budget created at the last setup step finishes setup.
        await finishSetupWithBudget(db, userId);
        captureServerEvent(userId, "budget_created", { mode: history ? "assisted" : "manual" });
        // D-150: saved transactions dated in the period go into the new budget.
        const placed = await placeSavedTransactions(db, userId, result.id);
        redirect(`/budgets/${result.id}${placed > 0 ? `?placed=${placed}` : ""}`);
      }
      return {
        message:
          result.unallocated > 0
            ? `Budget saved. ${BUDGET_MESSAGES.unallocated(result.unallocated)}`
            : "Budget saved.",
        values,
      };
  }
}

// Deleting a category: its items and buckets go; their transactions are unallocated (notice via URL).
export async function deleteCategoryAction(formData: FormData): Promise<void> {
  const { userId, today } = await session();
  const budgetId = idOf(formData, "budgetId");
  const id = idOf(formData, "id");
  if (!budgetId || !id) return;
  const result = await deleteCategory(getDb(), userId, id, today);
  refresh(budgetId);
  if (result.kind === "ok" && result.unallocated > 0)
    redirect(`/budgets/${budgetId}?unallocated=${result.unallocated}`);
}

// AC-13.7, AC-13.14, AC-13.16: create or edit an item; its buckets are rebuilt.
export async function saveItemAction(
  _state: EntityFormState<string>,
  formData: FormData,
): Promise<EntityFormState<string>> {
  const { userId, today } = await session();
  const values = formFields(formData, itemFields);
  const budgetId = idOf(formData, "budgetId");
  const rawItem = formData.get("id");
  const itemId = idOf(formData, "id");
  if (!budgetId || (typeof rawItem === "string" && rawItem !== "" && !itemId))
    return { error: NOT_FOUND, values };
  const db = getDb();
  const budget = await getBudget(db, userId, budgetId);
  if (!budget) return { error: NOT_FOUND, values };
  const parsed = parseItemForm(values, budget);
  if (!parsed.ok) return { errors: parsed.errors, values };
  const result = await saveItem(db, userId, budgetId, itemId, parsed.data, today);
  if (result.kind === "not_found") return { error: NOT_FOUND, values };
  if (result.kind === "closed") return { error: CLOSED, values };
  if (result.kind === "invalid") return { errors: { [result.field]: [result.message] }, values };
  refresh(budgetId);
  redirect(`/budgets/${budgetId}${result.unallocated > 0 ? `?unallocated=${result.unallocated}` : ""}`);
}

export async function deleteItemAction(formData: FormData): Promise<void> {
  const { userId, today } = await session();
  const budgetId = idOf(formData, "budgetId");
  const id = idOf(formData, "id");
  if (!budgetId || !id) return;
  const result = await deleteItem(getDb(), userId, budgetId, id, today);
  refresh(budgetId);
  redirect(
    `/budgets/${budgetId}${result.kind === "ok" && result.unallocated > 0 ? `?unallocated=${result.unallocated}` : ""}`,
  );
}

// AC-13.15: confirmed in a dialog; the transactions stay, unallocated.
export async function deleteBudgetAction(_state: DeleteState, formData: FormData): Promise<DeleteState> {
  const { userId } = await session();
  const id = idOf(formData, "id");
  if (!id) return { error: NOT_FOUND };
  const result = await deleteBudget(getDb(), userId, id);
  if (result === null) return { error: NOT_FOUND };
  refresh();
  redirect(result > 0 ? `/budgets?unallocated=${result}` : "/budgets");
}

// AC-15.2 / D-116: Approve makes the Draft active (overlap checked now); Discard deletes it.
export async function approveDraftAction(_state: DeleteState, formData: FormData): Promise<DeleteState> {
  const { userId } = await session();
  const id = idOf(formData, "id");
  if (!id) return { error: NOT_FOUND };
  const result = await approveDraft(getDb(), userId, id);
  if (result.kind === "not_found") return { error: NOT_FOUND };
  if (result.kind === "overlap") return { error: BUDGET_MESSAGES.overlaps(result.name) };
  captureServerEvent(userId, "budget_created", { mode: "automatic" });
  // D-150: an approved draft takes in the saved transactions of its period too.
  const placed = await placeSavedTransactions(getDb(), userId, id);
  refresh(id);
  revalidatePath("/dashboard");
  redirect(`/budgets/${id}${placed > 0 ? `?placed=${placed}` : ""}`);
}

// D-148: S-11 "Plan" saves each category's monthly amount and any new category; then the saved
// transactions of the period are offered to the new lines (D-150).
export type TreeState = { errors?: Record<string, string[]>; error?: string; message?: string };

export async function saveTreeAction(_state: TreeState, formData: FormData): Promise<TreeState> {
  const { userId, today } = await session();
  const budgetId = idOf(formData, "budgetId");
  if (!budgetId) return { error: NOT_FOUND };
  const db = getDb();
  const budget = await getBudget(db, userId, budgetId);
  if (!budget) return { error: NOT_FOUND };
  const raw: Record<string, string> = {};
  for (const [key, value] of formData.entries()) if (typeof value === "string") raw[key] = value;
  const parsed = parseTreeForm(
    raw,
    budget.categories.map((c) => c.id),
    budget.baseCurrency,
  );
  if (!parsed.ok) return { errors: parsed.errors };
  const result = await saveTree(db, userId, budgetId, parsed.data, today);
  if (result.kind === "not_found") return { error: NOT_FOUND };
  if (result.kind === "closed") return { error: CLOSED };
  if (result.kind === "invalid") return { errors: { [result.field]: [result.message] } };
  const placed = budget.status === "draft" ? 0 : await placeSavedTransactions(db, userId, budgetId);
  refresh(budgetId);
  const notes = [
    "Plan saved.",
    placed > 0 ? BUDGET_MESSAGES.placed(placed) : null,
    result.unallocated > 0 ? BUDGET_MESSAGES.unallocated(result.unallocated) : null,
  ];
  return { message: notes.filter(Boolean).join(" ") };
}
