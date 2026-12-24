import { describe, expect, it } from "vitest";
import {
  inferAssisted,
  inferFrequency,
  monthsOfHistory,
  scheduleFor,
  type HistoryRow,
} from "@/lib/domain/assistedBudget";

const TODAY = "2026-12-17";
const row = (
  date: string,
  amount: string,
  name: string,
  kind: "income" | "expense" = "expense",
): HistoryRow => ({
  kind,
  date,
  amount,
  entity: { kind: kind === "income" ? "payor" : "provider", id: name.toLowerCase(), name },
  category: kind === "income" ? "Employer" : "Housing",
});

describe("AC-14.1 Assisted suggestion", () => {
  it("infers the frequency from the date pattern", () => {
    expect(inferFrequency(["2026-01-01", "2026-01-08", "2026-01-15"])).toBe("weekly");
    expect(inferFrequency(["2026-01-02", "2026-01-16", "2026-01-30"])).toBe("biweekly");
    expect(inferFrequency(["2026-01-05", "2026-02-05", "2026-03-04"])).toBe("monthly");
    expect(inferFrequency(["2025-01-10", "2026-01-12"])).toBe("yearly");
    expect(inferFrequency(["2026-01-10"])).toBe("one_time");
  });

  it("groups by payor/provider, uses the median amount and lists one-offs apart", () => {
    const draft = inferAssisted(
      [
        row("2026-09-01", "1000", "Landlord"),
        row("2026-10-01", "1000", "Landlord"),
        row("2026-11-01", "1300", "Landlord"),
        row("2026-12-01", "1100", "Landlord"),
        row("2026-11-15", "3000", "Acme", "income"),
        row("2026-12-15", "3000", "Acme", "income"),
        row("2026-06-20", "640", "IKEA"),
      ],
      TODAY,
      "USD",
    );
    expect(draft.currency).toBe("USD");
    expect(draft.months).toBe(6);
    expect(draft.recurring.map((l) => [l.entity.name, l.frequency, l.amount, l.occurrences])).toEqual([
      ["Acme", "monthly", "3000.00", 2],
      ["Landlord", "monthly", "1050.00", 4],
    ]);
    expect(draft.onceOnly.map((l) => l.entity.name)).toEqual(["IKEA"]);
    expect(draft.recurring[1]!.lastDate).toBe("2026-12-01");
  });

  it("caps history at 12 months", () => {
    expect(monthsOfHistory("2024-01-01", TODAY)).toBe(12);
    expect(monthsOfHistory(null, TODAY)).toBe(0);
  });

  it("keeps the day payments were made on, inside the budget", () => {
    const budget = { startDate: "2027-01-01", endDate: "2027-12-31" };
    expect(scheduleFor("monthly", "2026-12-05", budget)).toMatchObject({ dayOfMonth: 5 });
    expect(scheduleFor("weekly", "2026-12-14", budget)).toMatchObject({ weekday: 1 });
    expect(scheduleFor("yearly", "2026-03-20", budget)).toMatchObject({ month: 3, dayOfMonth: 20 });
    expect(scheduleFor("biweekly", "2026-12-25", budget).expectedDate).toBe("2027-01-08");
    expect(scheduleFor("one_time", "2026-06-20", budget).expectedDate).toBe("2027-06-20");
  });
});
