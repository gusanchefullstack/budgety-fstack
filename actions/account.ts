"use server";

import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { getSessionUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { deleteUserAndData } from "@/lib/data/account";
import { revokeBankItems } from "@/lib/data/plaid";
import { plaidPort } from "@/lib/integrations/plaid";
import { randomUUID } from "node:crypto";
import { captureServerEvent } from "@/lib/analytics/server";
import { deleteAnalyticsPerson } from "@/lib/analytics/deletePerson";
import { blobEnv, deletePrefix } from "@/lib/integrations/blob";
import { sendEmail } from "@/lib/integrations/email";
import { userBlobPrefix } from "@/lib/domain/avatar";
import { DELETE_CONFIRMATION } from "@/lib/domain/account";

export type DeleteState = { error?: string };

// AC-08.3 – AC-08.5 (D-016): delete every row, then every file, email a confirmation and end the session.
export async function deleteAccountAction(_prev: DeleteState, formData: FormData): Promise<DeleteState> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (formData.get("confirmation") !== DELETE_CONFIRMATION)
    return { error: `Type ${DELETE_CONFIRMATION} to confirm` };

  // Revoke the session while it still exists; the cascade below removes it anyway.
  await auth.signOut().catch(() => undefined);
  // AC-20.4: linked banks are revoked at Plaid before their rows go.
  await revokeBankItems(getDb(), plaidPort(), user.id).catch(() => undefined);
  const deleted = await deleteUserAndData(getDb(), user.id);
  if (!deleted) return { error: "We couldn't delete your account. Try again." };

  // The rows are gone, so a failure below must not undo the deletion: log it and continue.
  await deletePrefix(userBlobPrefix(blobEnv(), user.id)).catch((error: unknown) =>
    console.error(
      "[actions/deleteAccountAction] blob cleanup",
      error instanceof Error ? error.message : error,
    ),
  );
  await sendEmail({
    to: user.email,
    subject: "Your Budgety account was deleted",
    text: "Your Budgety account and all of its data have been deleted. If you didn't ask for this, reply to this email.",
  }).catch((error: unknown) =>
    console.error("[actions/deleteAccountAction] email", error instanceof Error ? error.message : error),
  );
  // Count the deletion without tying it to the user, then erase the user's analytics person and events.
  captureServerEvent(randomUUID(), "account_deleted", {}, { anonymous: true });
  deleteAnalyticsPerson(user.id);
  redirect("/?deleted=1");
}
