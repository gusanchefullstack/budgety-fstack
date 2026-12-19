import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/lib/data/db";
import { budget } from "@/db/schema";
import { createAuthUser, deleteAuthUser } from "./support";

const capture = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({ userId: null as string | null }));
const connection = vi.hoisted(() => ({ db: null as unknown }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/analytics/server", () => ({ captureServerEvent: capture }));
vi.mock("@/lib/i18n/locale", () => ({ requestLocale: async () => "en-US" }));
vi.mock("@/lib/auth/session", () => ({
  loadAppUser: async () =>
    session.userId ? { user: { id: session.userId }, profile: { timezone: "UTC" } } : null,
}));
vi.mock("@/lib/data/db", async (original) => ({
  ...(await original<typeof import("@/lib/data/db")>()),
  getDb: () => connection.db,
}));

const { GET } = await import("@/app/api/reports/[report]/pdf/route");
let db: Database;
let owner: string;
let budgetId: string;

beforeAll(async () => {
  const { createDb } = await import("@/lib/data/db");
  db = createDb(process.env.DATABASE_URL_TEST ?? "");
  connection.db = db;
  owner = await createAuthUser(db, true);
  const [row] = await db
    .insert(budget)
    .values({
      userId: owner,
      name: "Export",
      startDate: "2027-01-01",
      endDate: "2027-12-31",
      baseCurrency: "USD",
      mode: "manual",
    })
    .returning({ id: budget.id });
  budgetId = row!.id;
});
afterAll(async () => deleteAuthUser(db, owner));
beforeEach(() => {
  capture.mockClear();
  session.userId = owner;
});

const exportPdf = (report: string, query = `budget=${budgetId}`) =>
  GET(new Request(`http://localhost/api/reports/${report}/pdf?${query}`), {
    params: Promise.resolve({ report }),
  });

describe("AC-27.1 report_exported", () => {
  it.each([
    ["r1", "R1"],
    ["r7", "R7"],
  ])("exporting %s sends one event with only the report code", async (id, code) => {
    const response = await exportPdf(id);
    expect(response.status).toBe(200);
    expect(capture.mock.calls).toEqual([[owner, "report_exported", { report: code }]]);
  });

  it("sends nothing when no PDF is produced", async () => {
    expect((await exportPdf("r9")).status).toBe(404);
    expect((await exportPdf("r1", "budget=00000000-0000-4000-8000-000000000000")).status).toBe(404);
    session.userId = null;
    expect((await exportPdf("r1")).status).toBe(401);
    expect(capture).not.toHaveBeenCalled();
  });
});
