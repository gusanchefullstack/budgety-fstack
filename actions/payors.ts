"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { captureServerEvent } from "@/lib/analytics/server";
import { createPayor, deletePayor, setPayorArchived, updatePayor } from "@/lib/data/payors";
import { parsePayorForm, type PayorField } from "@/lib/domain/entityForms";
import { HAS_TRANSACTIONS_MESSAGE } from "@/lib/domain/entities";
import { isUuid } from "@/lib/domain/ids";
import { setupReturn } from "@/lib/domain/onboarding";
import { formFields, type DeleteState, type EntityFormState } from "@/lib/forms/formData";

const FIELDS = ["name", "category", "currency", "country", "domain"] as const;
const NOT_FOUND = "This payor no longer exists";

async function userId(): Promise<string> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user.id;
}

// AC-10.1 – AC-10.3: create (then back to the list) or edit (stay on the detail page).
export async function savePayorAction(
  _prev: EntityFormState<PayorField>,
  formData: FormData,
): Promise<EntityFormState<PayorField>> {
  const owner = await userId();
  const values = formFields(formData, FIELDS);
  const parsed = parsePayorForm(values);
  if (!parsed.ok) return { errors: parsed.errors, values };
  const id = formData.get("id");
  if (typeof id === "string" && id) {
    if (!isUuid(id)) return { error: NOT_FOUND, values };
    const row = await updatePayor(getDb(), owner, id, parsed.data);
    if (!row) return { error: NOT_FOUND, values };
    revalidatePath("/payors");
    revalidatePath(`/payors/${id}`);
    return { message: "Account saved", values };
  }
  await createPayor(getDb(), owner, parsed.data);
  captureServerEvent(owner, "entity_created", { type: "payor" });
  revalidatePath("/payors");
  // D-147: an add form inside a setup step goes back to that step.
  const back = setupReturn(formData.get("returnTo"));
  if (back) revalidatePath(back);
  redirect(back ?? "/payors");
}

// AC-10.4: archive hides the payor from the default list; restore brings it back.
export async function setPayorArchivedAction(id: string, archived: boolean): Promise<void> {
  const owner = await userId();
  if (!isUuid(id)) return;
  await setPayorArchived(getDb(), owner, id, archived);
  revalidatePath("/payors");
  revalidatePath(`/payors/${id}`);
}

// AC-10.3
export async function deletePayorRowAction(_prev: DeleteState, formData: FormData): Promise<DeleteState> {
  const owner = await userId();
  const id = formData.get("id");
  if (typeof id !== "string" || !isUuid(id)) return { error: NOT_FOUND };
  const result = await deletePayor(getDb(), owner, id);
  if (result === "has_transactions") return { error: HAS_TRANSACTIONS_MESSAGE.payor };
  if (result === "not_found") return { error: NOT_FOUND };
  revalidatePath("/payors");
  redirect("/payors");
}
