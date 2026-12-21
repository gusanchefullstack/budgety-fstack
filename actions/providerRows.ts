"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { captureServerEvent } from "@/lib/analytics/server";
import { offerScoutPort } from "@/lib/agents/offerScout";
import { discoverAfterFavoriting } from "@/lib/data/offers";
import {
  createProvider,
  deleteProvider,
  getProvider,
  setProviderArchived,
  toggleProviderFavorite,
  updateProvider,
} from "@/lib/data/providers";
import { parseProviderForm, type ProviderField } from "@/lib/domain/entityForms";
import { HAS_TRANSACTIONS_MESSAGE } from "@/lib/domain/entities";
import { isUuid } from "@/lib/domain/ids";
import { setupReturn } from "@/lib/domain/onboarding";
import { formFields, type DeleteState, type EntityFormState } from "@/lib/forms/formData";

const FIELDS = ["name", "category", "currency", "country", "domain", "address"] as const;
const NOT_FOUND = "This provider no longer exists";

async function userId(): Promise<string> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user.id;
}

// AC-11.1 – AC-11.3: create (then back to the list) or edit (stay on the detail page).
export async function saveProviderAction(
  _prev: EntityFormState<ProviderField>,
  formData: FormData,
): Promise<EntityFormState<ProviderField>> {
  const owner = await userId();
  const values = formFields(formData, FIELDS);
  const id = formData.get("id");
  const editing = typeof id === "string" && id ? id : null;
  if (editing && !isUuid(editing)) return { error: NOT_FOUND, values };
  const existing = editing ? await getProvider(getDb(), owner, editing) : null;
  if (editing && !existing) return { error: NOT_FOUND, values };
  const parsed = parseProviderForm(values, existing?.address ?? null);
  if (!parsed.ok) return { errors: parsed.errors, values };
  if (editing) {
    const row = await updateProvider(getDb(), owner, editing, parsed.data);
    if (!row) return { error: NOT_FOUND, values };
    revalidatePath("/providers");
    revalidatePath(`/providers/${editing}`);
    return { message: "Provider saved", values };
  }
  await createProvider(getDb(), owner, parsed.data);
  captureServerEvent(owner, "entity_created", { type: "provider" });
  revalidatePath("/providers");
  // D-147: an add form inside a setup step goes back to that step.
  const back = setupReturn(formData.get("returnTo"));
  if (back) revalidatePath(back);
  redirect(back ?? "/providers");
}

// AC-11.4: archive hides the provider from the default list; restore brings it back.
export async function setProviderArchivedAction(id: string, archived: boolean): Promise<void> {
  const owner = await userId();
  if (!isUuid(id)) return;
  await setProviderArchived(getDb(), owner, id, archived);
  revalidatePath("/providers");
  revalidatePath(`/providers/${id}`);
}

// AC-11.3
export async function deleteProviderRowAction(_prev: DeleteState, formData: FormData): Promise<DeleteState> {
  const owner = await userId();
  const id = formData.get("id");
  if (typeof id !== "string" || !isUuid(id)) return { error: NOT_FOUND };
  const result = await deleteProvider(getDb(), owner, id);
  if (result === "has_transactions") return { error: HAS_TRANSACTIONS_MESSAGE.provider };
  if (result === "not_found") return { error: NOT_FOUND };
  revalidatePath("/providers");
  redirect("/providers");
}

// AC-11.5: the ★ on a row; returns the new value so the row can show it without a reload.
export async function toggleProviderFavoriteAction(id: string): Promise<{ favorite: boolean | null }> {
  const owner = await userId();
  if (!isUuid(id)) return { favorite: null };
  const favorite = await toggleProviderFavorite(getDb(), owner, id);
  if (favorite) discoverAfterFavoriting(getDb(), offerScoutPort(), owner);
  revalidatePath("/providers");
  return { favorite };
}
