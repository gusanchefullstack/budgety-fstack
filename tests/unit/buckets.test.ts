import { describe, expect, it } from "vitest";
import { bucketFor, generateBuckets, sumAmounts, type ItemSchedule } from "@/lib/domain/buckets";
import {
  BUDGET_MESSAGES,
  defaultBudgetDates,
  effectiveStatus,
  latestEnd,
  moveItemRange,
  overlaps,
  validateBudgetDates,
} from "@/lib/domain/budgets";
import { addMonths, isIsoDate, todayIn, weekdayOf } from "@/lib/domain/dates";

const periods = (item: ItemSchedule) =>
  generateBuckets(item).map((b) => [b.periodStart, b.periodEnd, b.expectedAmount, b.expectedDate]);

describe("dates", () => {
  it("validates ISO dates, weekdays and month clamping", () => {
    expect(isIsoDate("2027-02-29")).toBe(false);
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("2027-1-01")).toBe(false);
    expect(weekdayOf("2027-01-01")).toBe(5);
    expect(weekdayOf("2027-01-03")).toBe(7);
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2027-12-15", 1)).toBe("2028-01-15");
  });

  it("reads today in the user's timezone, not the server's", () => {
    const now = new Date("2027-01-01T03:00:00Z");
    expect(todayIn("America/New_York", now)).toBe("2026-12-31");
    expect(todayIn("Asia/Tokyo", now)).toBe("2027-01-01");
    expect(todayIn("Not/AZone", now)).toBe("2027-01-01");
  });
});

describe("F-13 budget rules", () => {
  it("AC-13.2 default dates: today → Dec 31 before Oct 1; next calendar year from Oct 1", () => {
    expect(defaultBudgetDates("2027-03-10")).toEqual({ start: "2027-03-10", end: "2027-12-31" });
    expect(defaultBudgetDates("2027-09-30")).toEqual({ start: "2027-09-30", end: "2027-12-31" });
    expect(defaultBudgetDates("2027-10-01")).toEqual({ start: "2028-01-01", end: "2028-12-31" });
  });

  it("AC-13.3 a start in the past is rejected, unless an existing budget keeps its start", () => {
    expect(validateBudgetDates("2027-03-09", "2027-12-31", "2027-03-10").startDate).toEqual([
      BUDGET_MESSAGES.startInPast,
    ]);
    expect(validateBudgetDates("2027-03-10", "2027-12-31", "2027-03-10")).toEqual({});
    expect(validateBudgetDates("2027-01-01", "2027-12-31", "2027-03-10", false)).toEqual({});
  });

  it("AC-13.4 one year inclusive is the longest budget (D-087)", () => {
    expect(latestEnd("2027-01-15")).toBe("2028-01-14");
    expect(latestEnd("2028-02-29")).toBe("2029-02-28");
    expect(latestEnd("2027-03-01")).toBe("2028-02-29");
    expect(validateBudgetDates("2027-01-15", "2028-01-14", "2027-01-01")).toEqual({});
    expect(validateBudgetDates("2027-01-15", "2028-01-15", "2027-01-01").endDate).toEqual([
      "A budget can't be longer than one year",
    ]);
    expect(validateBudgetDates("2028-02-29", "2029-02-28", "2027-01-01")).toEqual({});
    expect(validateBudgetDates("2027-05-01", "2027-04-30", "2027-01-01").endDate).toEqual([
      BUDGET_MESSAGES.endBeforeStart,
    ]);
    expect(validateBudgetDates("nope", "2027-04-30", "2027-01-01").startDate).toEqual([
      BUDGET_MESSAGES.invalidDate,
    ]);
  });

  it("AC-13.5 overlap: shared days overlap, adjacent periods don't", () => {
    const jan = { start: "2027-01-01", end: "2027-01-31" };
    expect(overlaps(jan, { start: "2027-01-31", end: "2027-03-01" })).toBe(true);
    expect(overlaps(jan, { start: "2027-02-01", end: "2027-03-01" })).toBe(false);
    expect(BUDGET_MESSAGES.overlaps("Household 2027")).toBe("This period overlaps budget Household 2027");
  });

  it("D-090 items follow, clip to, or fall outside new budget dates", () => {
    const old = { start: "2027-01-01", end: "2027-12-31" };
    const next = { start: "2027-03-01", end: "2027-12-31" };
    expect(moveItemRange(old, old, next)).toEqual(next);
    expect(moveItemRange({ start: "2027-02-01", end: "2027-06-30" }, old, next)).toEqual({
      start: "2027-03-01",
      end: "2027-06-30",
    });
    expect(moveItemRange({ start: "2027-01-01", end: "2027-02-15" }, old, next)).toBeNull();
  });

  it("closes an active budget the day after its end", () => {
    expect(effectiveStatus("active", "2027-12-31", "2028-01-01")).toBe("closed");
    expect(effectiveStatus("active", "2027-12-31", "2027-12-31")).toBe("active");
    expect(effectiveStatus("draft", "2027-12-31", "2028-01-01")).toBe("draft");
  });
});

describe("F-13 bucket generation", () => {
  it("AC-13.8 monthly item due on day 1, budget 2027-01-15 → 2027-12-31: 12 buckets, $22,000", () => {
    const buckets = generateBuckets({
      frequency: "monthly",
      amount: "2000",
      startDate: "2027-01-15",
      endDate: "2027-12-31",
      dayOfMonth: 1,
    });
    expect(buckets).toHaveLength(12);
    expect(buckets[0]).toEqual({
      periodStart: "2027-01-15",
      periodEnd: "2027-01-31",
      expectedAmount: "0",
      expectedDate: null,
    });
    expect(buckets[1]).toEqual({
      periodStart: "2027-02-01",
      periodEnd: "2027-02-28",
      expectedAmount: "2000",
      expectedDate: "2027-02-01",
    });
    expect(buckets.slice(1).every((b) => b.expectedAmount === "2000")).toBe(true);
    expect(buckets[11]?.periodEnd).toBe("2027-12-31");
    expect(sumAmounts(buckets.map((b) => b.expectedAmount))).toBe("22000");
  });

  it("AC-13.9 weekly item due Monday, 2027-01-01 (Fri) → 2027-01-31 (Sun): 5 buckets, the first expects 0", () => {
    expect(
      periods({
        frequency: "weekly",
        amount: "100",
        startDate: "2027-01-01",
        endDate: "2027-01-31",
        weekday: 1,
      }),
    ).toEqual([
      ["2027-01-01", "2027-01-03", "0", null],
      ["2027-01-04", "2027-01-10", "100", "2027-01-04"],
      ["2027-01-11", "2027-01-17", "100", "2027-01-11"],
      ["2027-01-18", "2027-01-24", "100", "2027-01-18"],
      ["2027-01-25", "2027-01-31", "100", "2027-01-25"],
    ]);
  });

  it("AC-13.10 a monthly item due on day 31 is due Feb 28, or Feb 29 in leap years", () => {
    const feb = (year: number) =>
      generateBuckets({
        frequency: "monthly",
        amount: "50",
        startDate: `${year}-01-01`,
        endDate: `${year}-03-31`,
        dayOfMonth: 31,
      })[1];
    expect(feb(2027)).toMatchObject({
      periodEnd: "2027-02-28",
      expectedDate: "2027-02-28",
      expectedAmount: "50",
    });
    expect(feb(2028)).toMatchObject({
      periodEnd: "2028-02-29",
      expectedDate: "2028-02-29",
      expectedAmount: "50",
    });
  });

  it("AC-13.11 biweekly: a leading 0 bucket, then one bucket per occurrence until the day before the next", () => {
    expect(
      periods({
        frequency: "biweekly",
        amount: "1500",
        startDate: "2027-01-01",
        endDate: "2027-02-10",
        expectedDate: "2027-01-08",
      }),
    ).toEqual([
      ["2027-01-01", "2027-01-07", "0", null],
      ["2027-01-08", "2027-01-21", "1500", "2027-01-08"],
      ["2027-01-22", "2027-02-04", "1500", "2027-01-22"],
      ["2027-02-05", "2027-02-10", "1500", "2027-02-05"],
    ]);
  });

  it("AC-13.11 biweekly anchored before the item's start counts on from the anchor", () => {
    expect(
      periods({
        frequency: "biweekly",
        amount: "10",
        startDate: "2027-01-10",
        endDate: "2027-01-31",
        expectedDate: "2027-01-01",
      }),
    ).toEqual([
      ["2027-01-10", "2027-01-14", "0", null],
      ["2027-01-15", "2027-01-28", "10", "2027-01-15"],
      ["2027-01-29", "2027-01-31", "10", "2027-01-29"],
    ]);
  });

  it("AC-13.11 custom every N days, weeks or months; months keep a day 31", () => {
    expect(
      periods({
        frequency: "custom",
        amount: "5",
        startDate: "2027-01-01",
        endDate: "2027-01-10",
        expectedDate: "2027-01-01",
        intervalN: 4,
        intervalUnit: "day",
      }),
    ).toEqual([
      ["2027-01-01", "2027-01-04", "5", "2027-01-01"],
      ["2027-01-05", "2027-01-08", "5", "2027-01-05"],
      ["2027-01-09", "2027-01-10", "5", "2027-01-09"],
    ]);
    expect(
      generateBuckets({
        frequency: "custom",
        amount: "90",
        startDate: "2027-01-01",
        endDate: "2027-12-31",
        expectedDate: "2027-01-31",
        intervalN: 1,
        intervalUnit: "month",
      })
        .filter((b) => b.expectedDate)
        .map((b) => b.expectedDate)
        .slice(0, 4),
    ).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
    expect(
      generateBuckets({
        frequency: "custom",
        amount: "300",
        startDate: "2027-01-01",
        endDate: "2027-12-31",
        expectedDate: "2027-02-15",
        intervalN: 3,
        intervalUnit: "month",
      }).map((b) => b.periodStart),
    ).toEqual(["2027-01-01", "2027-02-15", "2027-05-15", "2027-08-15", "2027-11-15"]);
    expect(
      generateBuckets({
        frequency: "custom",
        amount: "1",
        startDate: "2027-01-01",
        endDate: "2027-01-31",
        expectedDate: "2027-01-04",
        intervalN: 2,
        intervalUnit: "week",
      }).map((b) => b.periodStart),
    ).toEqual(["2027-01-01", "2027-01-04", "2027-01-18"]);
  });

  it("AC-13.11 a first due date after the item's end leaves one bucket expecting 0", () => {
    expect(
      periods({
        frequency: "biweekly",
        amount: "10",
        startDate: "2027-01-01",
        endDate: "2027-01-31",
        expectedDate: "2027-03-01",
      }),
    ).toEqual([["2027-01-01", "2027-01-31", "0", null]]);
  });

  it("AC-13.11 yearly and one-time items get one bucket for the item's range", () => {
    expect(
      periods({
        frequency: "yearly",
        amount: "600",
        startDate: "2027-03-01",
        endDate: "2028-02-29",
        month: 1,
        dayOfMonth: 20,
      }),
    ).toEqual([["2027-03-01", "2028-02-29", "600", "2028-01-20"]]);
    expect(
      periods({
        frequency: "yearly",
        amount: "600",
        startDate: "2027-03-01",
        endDate: "2027-12-31",
        month: 2,
        dayOfMonth: 1,
      }),
    ).toEqual([["2027-03-01", "2027-12-31", "0", null]]);
    expect(
      periods({
        frequency: "one_time",
        amount: "250.5",
        startDate: "2027-01-01",
        endDate: "2027-12-31",
        expectedDate: "2027-07-04",
      }),
    ).toEqual([["2027-01-01", "2027-12-31", "250.5", "2027-07-04"]]);
  });

  it("AC-13.12 an item narrower than its budget only gets buckets inside its own range", () => {
    expect(
      periods({
        frequency: "monthly",
        amount: "80",
        startDate: "2027-03-10",
        endDate: "2027-05-05",
        dayOfMonth: 15,
      }),
    ).toEqual([
      ["2027-03-10", "2027-03-31", "80", "2027-03-15"],
      ["2027-04-01", "2027-04-30", "80", "2027-04-15"],
      ["2027-05-01", "2027-05-05", "0", null],
    ]);
  });

  it("a range ending before it starts has no buckets", () => {
    expect(
      generateBuckets({ frequency: "monthly", amount: "1", startDate: "2027-02-01", endDate: "2027-01-01" }),
    ).toEqual([]);
  });

  it("AC-13.14 a transaction date finds its new bucket; outside every bucket finds none", () => {
    const buckets = generateBuckets({
      frequency: "monthly",
      amount: "1",
      startDate: "2027-03-01",
      endDate: "2027-04-30",
      dayOfMonth: 1,
    });
    expect(bucketFor(buckets, "2027-04-12")?.periodStart).toBe("2027-04-01");
    expect(bucketFor(buckets, "2027-02-12")).toBeUndefined();
  });

  it("sums decimal amounts exactly", () => {
    expect(sumAmounts(["0.1", "0.2"])).toBe("0.3");
    expect(sumAmounts(["2000", "-150.25", "0"])).toBe("1849.75");
    expect(sumAmounts(["-1", "0.5"])).toBe("-0.5");
    expect(sumAmounts([])).toBe("0");
  });
});
