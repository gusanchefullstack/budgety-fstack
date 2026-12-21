"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { requireAppUser } from "@/lib/auth/session";
import { captureServerEvent } from "@/lib/analytics/server";
import { getDb } from "@/lib/data/db";
import { confirmImport, createImportJob, discardImport, getImportJob } from "@/lib/data/imports";
import { todayIn } from "@/lib/domain/dates";
import { normalizeDomain } from "@/lib/domain/entities";
import { isUuid } from "@/lib/domain/ids";
import { isOnboarding } from "@/lib/domain/onboarding";
import {
  IMPORT_MESSAGES,
  isOwnStatementPath,
  statementKind,
  statementPrefix,
  validateStatement,
  type ImportActionState,
} from "@/lib/domain/imports";
import { parseTransferChoice, type TransferChoice } from "@/lib/domain/transfers";
import { runImport } from "@/lib/imports/runImport";
import { blobEnv, deletePathname } from "@/lib/integrations/blob";

// S-20 actions (F-19). The file is already in the user's private statements folder; reading it runs after
// the response, and the import page polls until the review is ready.
export async function startImportAction(file: {
  fileName: string;
  size: number;
  pathname: string | null;
}): Promise<{ id: string } | { error: string }> {
  const { user, profile } = await requireAppUser();
  const invalid = validateStatement(file.fileName, file.size);
  if (invalid) return { error: invalid };
  const prefix = statementPrefix(blobEnv(), user.id);
  const pathname = file.pathname ?? "";
  if (!isOwnStatementPath(pathname, prefix) || !pathname.endsWith(`.${statementKind(file.fileName)}`))
    return { error: invalid ?? "Upload the file again" };
  const db = getDb();
  const job = await createImportJob(db, user.id, { fileName: file.fileName, blobPathname: pathname });
  if (job === "rate_limited") {
    await deletePathname(pathname).catch(() => undefined);
    return { error: IMPORT_MESSAGES.rateLimited };
  }
  const today = todayIn(profile.timezone);
  after(() => runImport(db, user.id, job.id, today));
  return { id: job.id };
}

const MAX_SELECTED = 2000;

export async function confirmImportAction(
  _state: ImportActionState,
  formData: FormData,
): Promise<ImportActionState> {
  const { user } = await requireAppUser();
  const id = String(formData.get("id") ?? "");
  if (!isUuid(id)) return { error: IMPORT_MESSAGES.gone };
  const choice = String(formData.get("account") ?? "");
  const account =
    choice === "new"
      ? { kind: "new" as const, name: String(formData.get("accountName") ?? "").trim() }
      : isUuid(choice)
        ? { kind: "existing" as const, id: choice }
        : null;
  if (!account) return { error: "Choose the account these transactions belong to" };
  const transactionIds = formData.getAll("tx").map(String).filter(isUuid).slice(0, MAX_SELECTED);
  if (transactionIds.length === 0) return { error: "Select at least one transaction" };
  const create = formData
    .getAll("entity")
    .map(String)
    .filter(isUuid)
    .map((entityId) => ({
      id: entityId,
      name: String(formData.get(`entity-name-${entityId}`) ?? "").trim(),
      category: String(formData.get(`entity-category-${entityId}`) ?? "other"),
      website: String(formData.get(`entity-website-${entityId}`) ?? "").trim(),
    }))
    .map(({ website, ...c }) => ({ ...c, website, domain: normalizeDomain(website) }));
  if (create.some((c) => !c.name)) return { error: "Give every new payor and provider a name" };
  const badWebsite = create.find((c) => c.website && !c.domain);
  if (badWebsite) return { error: `Enter a website like example.com for ${badWebsite.name}` };

  // D-144: per row, "match:<transaction id>" joins a saved half; an account id records it as a transfer.
  const transfers: Record<string, TransferChoice> = {};
  for (const rowId of transactionIds) {
    const choice = parseTransferChoice(String(formData.get(`transfer-${rowId}`) ?? ""), isUuid);
    if (choice) transfers[rowId] = choice;
  }

  const db = getDb();
  const job = await getImportJob(db, user.id, id);
  const result = await confirmImport(db, user.id, id, { account, transactionIds, create, transfers });
  if (result.kind === "not_found") return { error: IMPORT_MESSAGES.gone };
  if (result.kind === "invalid") return { error: result.message };
  const format = statementKind(job?.fileName ?? "") ?? "pdf";
  captureServerEvent(user.id, "import_completed", { source: "statement", format });
  revalidatePath("/", "layout");
  redirect(`/import/${id}`);
}

export async function discardImportAction(
  _state: ImportActionState,
  formData: FormData,
): Promise<ImportActionState> {
  const { user, profile } = await requireAppUser();
  const id = String(formData.get("id") ?? "");
  if (isUuid(id)) {
    const pathname = await discardImport(getDb(), user.id, id);
    if (pathname) await deletePathname(pathname).catch(() => undefined);
  }
  redirect(isOnboarding(profile.onboardingStep) ? "/onboarding/import" : "/import");
}
