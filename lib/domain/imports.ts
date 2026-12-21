import type { BrandDetails } from "@/lib/domain/brandDetails";
import type { IsoDate } from "@/lib/domain/dates";
import type { PayorCategory } from "@/lib/domain/entities";
import type { ProviderCategory } from "@/lib/domain/providers";
import type { BlockedHalf, TransferOffer } from "@/lib/domain/transfers";

// F-19 statement import (S-20). The review is what the importer staged from one file; nothing is created
// until the user confirms it (AC-19.2, D-102).

export type ImportStatus = "extracting" | "review" | "done" | "failed";
export type AccountKind = "checking" | "savings" | "credit_card" | "other";

export type ImportAccount = {
  institution: string | null;
  last4: string | null;
  currency: string;
  kind: AccountKind;
  // Set when an account the user already has matches (last 4 + institution + currency).
  match: { id: string; name: string } | null;
  // The name a new account would get.
  suggestedName: string;
};

export type ImportTransaction = {
  id: string;
  date: IsoDate;
  description: string;
  // Positive; the direction gives the sign.
  amount: string;
  direction: "in" | "out";
  // The candidate payor (in) or provider (out) this row links to, by ImportEntity id.
  entityId: string | null;
  duplicate: boolean;
  // PL-01 / D-144: the saved other half it can join, or a hint that its text reads like a transfer.
  transfer: TransferOffer | null;
  // A transfer already recorded on the matched account covers it (it came in through the other side).
  recorded: boolean;
  // D-144: the other half saved in an account but counted in a budget; that account isn't offered.
  blocked: BlockedHalf | null;
};

export type ImportEntity = {
  id: string;
  kind: "payor" | "provider";
  name: string;
  category: PayorCategory | ProviderCategory;
  // Set when the user already has this payor/provider: then nothing new is created.
  match: { id: string; name: string } | null;
  transactionCount: number;
  // D-134: suggested website, country and city of a new one.
  details: BrandDetails | null;
};

export type ImportSummary = {
  id: string;
  fileName: string;
  source?: "statement" | "plaid";
  status: ImportStatus;
  createdAt: string;
  transactionCount: number;
};

export type ImportReview = ImportSummary & {
  account: ImportAccount | null;
  // The user's accounts in the statement's currency it can go into (the matched one first).
  accountOptions: { id: string; name: string }[];
  transactions: ImportTransaction[];
  // The user's open accounts in the statement's currency, to record a row as a transfer with.
  transferAccounts: { id: string; name: string }[];
  entities: ImportEntity[];
  // AC-19.7: some rows or pages couldn't be read.
  partial: boolean;
  // Rows dropped because they are more than 12 months older than the upload (AC-19.4).
  tooOld: number;
  // After confirming: how many were created, and how many were already there.
  imported: number;
  skipped: number;
  transfers: number;
  error: string | null;
  errorDetail: string | null;
};

// AC-19.6: checked in the browser before the upload, and again on the server.
export const STATEMENT_MAX_BYTES = 10 * 1024 * 1024;
export const STATEMENT_ACCEPT =
  ".pdf,.csv,.xlsx,application/pdf,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const STATEMENT_ERROR = "Upload a pdf, csv or xlsx up to 10 MB";
export type StatementKind = "pdf" | "csv" | "xlsx";

export function statementKind(fileName: string): StatementKind | null {
  const ext = fileName.toLowerCase().match(/\.(pdf|csv|xlsx)$/)?.[1];
  return (ext as StatementKind | undefined) ?? null;
}

export function validateStatement(fileName: string, size: number): string | null {
  if (!statementKind(fileName) || size <= 0 || size > STATEMENT_MAX_BYTES) return STATEMENT_ERROR;
  return null;
}

// The server also checks the first bytes, so a renamed file is refused: PDFs start with "%PDF-", XLSX is
// a zip ("PK\x03\x04"), and a CSV is text (no NUL bytes in the first 4 KB).
export function sniffStatement(kind: StatementKind, head: Uint8Array): boolean {
  if (kind === "pdf") return String.fromCharCode(...head.slice(0, 5)) === "%PDF-";
  if (kind === "xlsx") return head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;
  return head.length > 0 && !head.slice(0, 4096).includes(0);
}

export const accountKindLabels: Record<AccountKind, string> = {
  checking: "Checking",
  savings: "Savings",
  credit_card: "Credit card",
  other: "Other",
};

export type ImportActionState = { error?: string };

// Private Blob folder for a user's statements; deleted right after they are read (AC-19.5).
export function statementPrefix(env: string, userId: string): string {
  return `${env}/users/${userId}/statements/`;
}

export function isOwnStatementPath(pathname: string, prefix: string): boolean {
  if (!pathname.startsWith(prefix)) return false;
  return /^[a-z0-9-]{8,64}\.(pdf|csv|xlsx)$/.test(pathname.slice(prefix.length));
}

export const STATEMENT_CONTENT_TYPES: Record<StatementKind, string> = {
  pdf: "application/pdf",
  csv: "text/csv",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export const IMPORT_MESSAGES = {
  rateLimited: "You've uploaded 20 files in the last hour. Try again later",
  gone: "This import is no longer available",
} as const;
