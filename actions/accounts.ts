"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { captureServerEvent } from "@/lib/analytics/server";
import { createAccount, deleteAccount, setAccountArchived, updateAccount } from "@/lib/data/accounts";
import { parseAccountForm, type AccountField } from "@/lib/domain/entityForms";
import { HAS_TRANSACTIONS_MESSAGE } from "@/lib/domain/entities";
import { isUuid } from "@/lib/domain/ids";
import { setupReturn } from "@/lib/domain/onboarding";
import { formFields, type DeleteState, type EntityFormState } from "@/lib/forms/formData";

const FIELDS = ["name", "institution", "type", "currency", "balance", "country", "domain"] as const;
const NOT_FOUND = "This account no longer exists";

async function userId(): Promise<string> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user.id;
}

// AC-09.1 – AC-09.3: create (then back to the list) or edit (stay on the detail page).
export async function saveAccountAction(
  _prev: EntityFormState<AccountField>,
  formData: FormData,
): Promise<EntityFormState<AccountField>> {
  const owner = await userId();
  const values = formFields(formData, FIELDS);
  const parsed = parseAccountForm(values);
  if (!parsed.ok) return { errors: parsed.errors, values };
  const id = formData.get("id");
  if (typeof id === "string" && id) {
    if (!isUuid(id)) return { error: NOT_FOUND, values };
    const row = await updateAccount(getDb(), owner, id, parsed.data);
    if (!row) return { error: NOT_FOUND, values };
    revalidatePath("/accounts");
    revalidatePath(`/accounts/${id}`);
    return { message: "Account saved", values };
  }
  await createAccount(getDb(), owner, parsed.data);
  captureServerEvent(owner, "entity_created", { type: "account" });
  revalidatePath("/accounts");
  // D-147: an add form inside a setup step goes back to that step.
  const back = setupReturn(formData.get("returnTo"));
  if (back) revalidatePath(back);
  redirect(back ?? "/accounts");
}

// AC-09.4: archive hides the account from the default list; restore brings it back.
export async function setAccountArchivedAction(id: string, archived: boolean): Promise<void> {
  const owner = await userId();
  if (!isUuid(id)) return;
  await setAccountArchived(getDb(), owner, id, archived);
  revalidatePath("/accounts");
  revalidatePath(`/accounts/${id}`);
}

// AC-09.3
export async function deleteAccountRowAction(_prev: DeleteState, formData: FormData): Promise<DeleteState> {
  const owner = await userId();
  const id = formData.get("id");
  if (typeof id !== "string" || !isUuid(id)) return { error: NOT_FOUND };
  const result = await deleteAccount(getDb(), owner, id);
  if (result === "has_transactions") return { error: HAS_TRANSACTIONS_MESSAGE.account };
  if (result === "not_found") return { error: NOT_FOUND };
  revalidatePath("/accounts");
  redirect("/accounts");
}
