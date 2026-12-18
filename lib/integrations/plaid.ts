import "server-only";
import { randomUUID } from "node:crypto";
import { PlaidClient, PlaidEnvironment, PlaidError } from "plaid";
import { isFakeMode, requireEnv } from "@/lib/integrations/mode";
import { PLAID_DAYS_REQUESTED, type PlaidAccountInfo, type PlaidTxInfo } from "@/lib/domain/plaid";
import type { IsoDate } from "@/lib/domain/dates";

// F-20 adapter (D-005: Sandbox only). The access token reaches this module only; callers keep it sealed.

export type SyncStatus = "not_ready" | "initial" | "complete";
export type SyncPage = { added: PlaidTxInfo[]; nextCursor: string; hasMore: boolean; status: SyncStatus };

export interface PlaidPort {
  createLinkToken(userId: string): Promise<string>;
  exchange(publicToken: string): Promise<{ accessToken: string; itemId: string }>;
  item(accessToken: string): Promise<{ institution: string; accounts: PlaidAccountInfo[] }>;
  sync(accessToken: string, cursor: string | null): Promise<SyncPage>;
  remove(accessToken: string): Promise<void>;
}

// Plaid errors carry the request headers (with the secret): only the code goes on.
export class PlaidCallError extends Error {
  constructor(
    readonly code: string,
    readonly step: string,
  ) {
    super(`plaid ${step} failed: ${code}`);
  }
}

function plaidCode(error: unknown): string {
  if (error instanceof PlaidError) {
    const body = error.body as { error_code?: string } | undefined;
    return body?.error_code ?? `HTTP_${error.statusCode ?? "?"}`;
  }
  return error instanceof Error && error.name === "PlaidTimeoutError" ? "TIMEOUT" : "UNKNOWN";
}

async function call<T>(step: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    throw new PlaidCallError(plaidCode(error), step);
  }
}

function status(raw: string): SyncStatus {
  if (raw === "HISTORICAL_UPDATE_COMPLETE") return "complete";
  if (raw === "INITIAL_UPDATE_COMPLETE") return "initial";
  return "not_ready";
}

function realPlaid(): PlaidPort {
  if ((process.env.PLAID_ENV ?? "sandbox") !== "sandbox") throw new Error("[plaid] Sandbox only (D-005)");
  const client = new PlaidClient({
    environment: PlaidEnvironment.Sandbox,
    clientId: requireEnv("PLAID_CLIENT_ID"),
    secret: requireEnv("PLAID_SECRET"),
    timeoutInSeconds: 20,
  });
  return {
    async createLinkToken(userId) {
      const r = await call("link token", () =>
        client.link.createToken({
          user: { client_user_id: userId },
          client_name: "Budgety",
          products: ["transactions"],
          country_codes: ["US"],
          language: "en",
          transactions: { days_requested: PLAID_DAYS_REQUESTED },
        }),
      );
      return r.link_token;
    },
    async exchange(publicToken) {
      const r = await call("exchange", () => client.item.exchangePublicToken({ public_token: publicToken }));
      return { accessToken: r.access_token, itemId: r.item_id };
    },
    async item(accessToken) {
      const r = await call("accounts", () => client.accounts.get({ access_token: accessToken }));
      let institution = r.item.institution_name ?? null;
      if (!institution && r.item.institution_id) {
        const id = r.item.institution_id;
        const inst = await call("institution", () =>
          client.institutions.getById({ institution_id: id, country_codes: ["US"] }),
        ).catch(() => null);
        institution = inst?.institution.name ?? null;
      }
      return {
        institution: institution ?? "Bank",
        accounts: r.accounts.map((a) => ({
          accountId: a.account_id,
          name: a.name,
          mask: a.mask,
          type: String(a.type),
          subtype: a.subtype ? String(a.subtype) : null,
          currency: a.balances.iso_currency_code,
          current: a.balances.current,
        })),
      };
    },
    async sync(accessToken, cursor) {
      const r = await call("sync", () =>
        client.transactions.sync({ access_token: accessToken, cursor: cursor ?? undefined, count: 500 }),
      );
      return {
        added: r.added.map((t) => ({
          transactionId: t.transaction_id,
          accountId: t.account_id,
          date: t.date as IsoDate,
          amount: t.amount,
          name: t.name,
          merchantName: t.merchant_name ?? null,
          category: t.personal_finance_category?.primary ?? null,
          pending: t.pending,
          currency: t.iso_currency_code,
        })),
        nextCursor: r.next_cursor,
        hasMore: r.has_more,
        status: status(String(r.transactions_update_status)),
      };
    },
    async remove(accessToken) {
      await call("remove", () => client.item.remove({ access_token: accessToken }));
    },
  };
}

// CI and e2e (D-079): Plaid's Sandbox bank, offline. Ids are unique per item (the plaid id index is global).
// The first sync returns three months of history (plus a pending row, which is skipped); the next one returns
// two new rows and one already sent; after that, nothing.
export const FAKE_INSTITUTION = "First Platypus Bank";
const FAKE_ACCOUNTS = [
  {
    suffix: "chk",
    name: "Plaid Checking",
    mask: "0000",
    type: "depository",
    subtype: "checking",
    current: 110,
  },
  { suffix: "sav", name: "Plaid Saving", mask: "1111", type: "depository", subtype: "savings", current: 210 },
  {
    suffix: "cc",
    name: "Plaid Credit Card",
    mask: "3333",
    type: "credit",
    subtype: "credit card",
    current: 410,
  },
  // Not linked (D-127): a budget doesn't run on a mortgage.
  { suffix: "mtg", name: "Plaid Mortgage", mask: "8888", type: "loan", subtype: "mortgage", current: 56302 },
] as const;

const daysAgo = (n: number): IsoDate =>
  new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10) as IsoDate;

function fakeHistory(itemId: string): PlaidTxInfo[] {
  const acct = (suffix: string) => `${itemId}-${suffix}`;
  const tx = (
    n: number,
    suffix: string,
    days: number,
    amount: number,
    name: string,
    merchant: string | null,
    category: string | null,
    pending = false,
  ): PlaidTxInfo => ({
    transactionId: `${itemId}-tx-${n}`,
    accountId: acct(suffix),
    date: daysAgo(days),
    amount,
    name,
    merchantName: merchant,
    category,
    pending,
    currency: "USD",
  });
  return [
    tx(1, "chk", 75, -2500, "ACME PAYROLL", "Acme Corp", "INCOME"),
    tx(2, "chk", 70, 1200, "RENT PAYMENT", null, "RENT_AND_UTILITIES"),
    tx(3, "chk", 45, -2500, "ACME PAYROLL", "Acme Corp", "INCOME"),
    tx(4, "chk", 40, 64.2, "CON EDISON", "Con Edison", "RENT_AND_UTILITIES"),
    tx(5, "cc", 30, 89.4, "WHOLE FOODS #123", "Whole Foods", "FOOD_AND_DRINK"),
    tx(6, "cc", 20, 12.5, "UBER TRIP", "Uber", "TRANSPORTATION"),
    tx(7, "sav", 15, -0.42, "INTEREST", null, "INCOME"),
    tx(8, "cc", 1, 45, "STARBUCKS", "Starbucks", "FOOD_AND_DRINK", true),
  ];
}

function fakeNew(itemId: string): PlaidTxInfo[] {
  const [, , , repeated] = fakeHistory(itemId);
  return [
    { ...repeated! },
    {
      transactionId: `${itemId}-tx-9`,
      accountId: `${itemId}-chk`,
      date: daysAgo(0),
      amount: 18.75,
      name: "CORNER MARKET",
      merchantName: "Corner Market",
      category: "FOOD_AND_DRINK",
      pending: false,
      currency: "USD",
    },
    {
      transactionId: `${itemId}-tx-10`,
      accountId: `${itemId}-cc`,
      date: daysAgo(0),
      amount: 9.99,
      name: "NETFLIX",
      merchantName: "Netflix",
      category: "ENTERTAINMENT",
      pending: false,
      currency: "USD",
    },
  ];
}

// A second fake bank (public token "fake-public-…-2"), with eight accounts, for connecting several banks (D-126).
export const FAKE_INSTITUTION_2 = "First Gingham Credit Union";
const GINGHAM_ACCOUNTS = [
  ["chk", "Everyday Checking", "1010", "depository", "checking", 820],
  ["sav", "Rainy Day Savings", "2020", "depository", "savings", 3400],
  ["cd", "12-Month CD", "3030", "depository", "cd", 5000],
  ["mm", "Money Market", "4040", "depository", "money market", 12000],
  ["hsa", "Health Savings", "5050", "depository", "hsa", 950],
  ["kid", "Kids Savings", "6060", "depository", "savings", 310],
  ["visa", "Gingham Visa", "7070", "credit", "credit card", 260],
  ["rew", "Rewards Card", "8080", "credit", "credit card", 75],
  ["auto", "Auto Loan", "9090", "loan", "auto", 14200],
] as const;

const itemOf = (accessToken: string) => accessToken.replace(/^fake-access-/, "fake-item-");
const isGingham = (accessToken: string) => accessToken.startsWith("fake-access-b-");

function ginghamHistory(itemId: string): PlaidTxInfo[] {
  return [
    {
      transactionId: `${itemId}-tx-1`,
      accountId: `${itemId}-chk`,
      date: daysAgo(12),
      amount: 54.3,
      name: "TRADER JOES",
      merchantName: "Trader Joe's",
      category: "FOOD_AND_DRINK",
      pending: false,
      currency: "USD",
    },
    {
      transactionId: `${itemId}-tx-2`,
      accountId: `${itemId}-visa`,
      date: daysAgo(6),
      amount: 39.99,
      name: "COMCAST",
      merchantName: "Comcast",
      category: "RENT_AND_UTILITIES",
      pending: false,
      currency: "USD",
    },
  ];
}

export const fakePlaid: PlaidPort = {
  async createLinkToken() {
    return "link-sandbox-fake";
  },
  async exchange(publicToken) {
    if (!publicToken.startsWith("fake-public")) throw new PlaidCallError("INVALID_PUBLIC_TOKEN", "exchange");
    const id = (publicToken.endsWith("-2") ? "b-" : "") + randomUUID();
    return { accessToken: `fake-access-${id}`, itemId: `fake-item-${id}` };
  },
  async item(accessToken) {
    const itemId = itemOf(accessToken);
    if (isGingham(accessToken))
      return {
        institution: FAKE_INSTITUTION_2,
        accounts: GINGHAM_ACCOUNTS.map(([suffix, name, mask, type, subtype, current]) => ({
          accountId: `${itemId}-${suffix}`,
          name,
          mask,
          type,
          subtype,
          currency: "USD",
          current,
        })),
      };
    return {
      institution: FAKE_INSTITUTION,
      accounts: FAKE_ACCOUNTS.map((a) => ({
        accountId: `${itemId}-${a.suffix}`,
        name: a.name,
        mask: a.mask,
        type: a.type,
        subtype: a.subtype,
        currency: "USD",
        current: a.current,
      })),
    };
  },
  async sync(accessToken, cursor) {
    const itemId = itemOf(accessToken);
    if (cursor === null)
      return {
        added: isGingham(accessToken) ? ginghamHistory(itemId) : fakeHistory(itemId),
        nextCursor: "c1",
        hasMore: false,
        status: "complete",
      };
    if (cursor === "c1" && !isGingham(accessToken))
      return { added: fakeNew(itemId), nextCursor: "c2", hasMore: false, status: "complete" };
    return { added: [], nextCursor: cursor, hasMore: false, status: "complete" };
  },
  async remove() {},
};

export function plaidPort(): PlaidPort {
  return isFakeMode() ? fakePlaid : realPlaid();
}
