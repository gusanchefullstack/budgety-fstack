// P8 sample data for the screen check (D-037). Removed when the agents are wired.
import type {
  AdviceView,
  AgentBudgetRef,
  AlertView,
  AllocationSuggestion,
  AnalysisView,
  ForecastView,
  RefreshState,
} from "@/lib/domain/agentViews";

export type SampleState = "result" | "empty" | "paused" | "stopped" | "limit" | "failed";

export function sampleState(raw: string | string[] | undefined): SampleState {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === "empty" ||
    value === "paused" ||
    value === "stopped" ||
    value === "limit" ||
    value === "failed"
    ? value
    : "result";
}

export function sampleRefresh(state: SampleState): RefreshState {
  return {
    used: state === "limit" ? 5 : 2,
    limit: 5,
    ai: state === "paused" ? "paused" : state === "stopped" ? "stopped" : "ok",
  };
}

const budget: AgentBudgetRef = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Household 2027",
  currency: "USD",
  startDate: "2027-01-01",
  endDate: "2027-12-31",
};

const generatedAt = new Date("2027-03-15T09:12:00Z");
const elapsed = 0.2;

export const sampleAnalysis: AnalysisView = {
  generatedAt,
  trigger: "weekly",
  budget,
  asOf: "2027-03-15",
  elapsedShare: elapsed,
  totals: {
    income: { planned: "66000.00", actual: "13450.00" },
    expense: { planned: "54600.00", actual: "12180.40" },
    savings: { actual: "1269.60", target: "11400.00" },
    burnRate: { actualPerDay: "164.60", plannedPerDay: "149.59" },
  },
  summary:
    "Spending is running about 10% faster than planned, mostly groceries and dining out. Income is on track. At this pace you'd save about $9,600, short of the $11,400 goal.",
  warnings: [
    {
      id: "f-groceries",
      kind: "expense",
      category: "Groceries",
      item: "Supermarket",
      counterparty: { name: "Whole Foods", domain: "wholefoodsmarket.com" },
      planned: "7200.00",
      actual: "1980.35",
      spentShare: 0.275,
      elapsedShare: elapsed,
      level: "ahead",
      text: "Groceries are at 28% of the year's plan with 80% of the year left; weekend shops have grown since February.",
    },
    {
      id: "f-dining",
      kind: "expense",
      category: "Leisure",
      item: "Dining out",
      counterparty: null,
      planned: "1200.00",
      actual: "1310.00",
      spentShare: 1.09,
      elapsedShare: elapsed,
      level: "over",
      text: "Dining out has already passed the whole year's plan, by $110.",
    },
    {
      id: "f-freelance",
      kind: "income",
      category: "Freelance",
      item: "Design work",
      counterparty: null,
      planned: "6000.00",
      actual: "300.00",
      spentShare: 0.05,
      elapsedShare: elapsed,
      level: "behind",
      text: "Freelance income is behind: $300 received against $1,200 expected by now.",
    },
  ],
  categories: [
    {
      id: "c-salary",
      kind: "income",
      category: "Salary",
      item: null,
      counterparty: { name: "Acme Corp", domain: "acme.com" },
      planned: "60000.00",
      actual: "13150.00",
      spentShare: 0.219,
      elapsedShare: elapsed,
      level: "on_track",
      text: null,
    },
    {
      id: "c-freelance",
      kind: "income",
      category: "Freelance",
      item: null,
      counterparty: null,
      planned: "6000.00",
      actual: "300.00",
      spentShare: 0.05,
      elapsedShare: elapsed,
      level: "behind",
      text: null,
    },
    {
      id: "c-housing",
      kind: "expense",
      category: "Housing",
      item: null,
      counterparty: { name: "Greystar", domain: "greystar.com" },
      planned: "30000.00",
      actual: "6000.00",
      spentShare: 0.2,
      elapsedShare: elapsed,
      level: "on_track",
      text: null,
    },
    {
      id: "c-groceries",
      kind: "expense",
      category: "Groceries",
      item: null,
      counterparty: { name: "Whole Foods", domain: "wholefoodsmarket.com" },
      planned: "7200.00",
      actual: "1980.35",
      spentShare: 0.275,
      elapsedShare: elapsed,
      level: "ahead",
      text: null,
    },
    {
      id: "c-utilities",
      kind: "expense",
      category: "Utilities",
      item: null,
      counterparty: { name: "Con Edison", domain: "coned.com" },
      planned: "3600.00",
      actual: "690.05",
      spentShare: 0.192,
      elapsedShare: elapsed,
      level: "on_track",
      text: null,
    },
    {
      id: "c-transport",
      kind: "expense",
      category: "Transport",
      item: null,
      counterparty: { name: "Shell", domain: "shell.com" },
      planned: "4800.00",
      actual: "850.00",
      spentShare: 0.177,
      elapsedShare: elapsed,
      level: "on_track",
      text: null,
    },
    {
      id: "c-leisure",
      kind: "expense",
      category: "Leisure",
      item: null,
      counterparty: null,
      planned: "3000.00",
      actual: "1660.00",
      spentShare: 0.553,
      elapsedShare: elapsed,
      level: "ahead",
      text: null,
    },
    {
      id: "c-insurance",
      kind: "expense",
      category: "Insurance",
      item: null,
      counterparty: { name: "Geico", domain: "geico.com" },
      planned: "6000.00",
      actual: "1000.00",
      spentShare: 0.167,
      elapsedShare: elapsed,
      level: "on_track",
      text: null,
    },
  ],
  insights: [
    {
      id: "i-1",
      text: "Housing, utilities and insurance, your fixed costs, are exactly on plan: the gap comes from day-to-day spending.",
    },
    {
      id: "i-2",
      text: "Most grocery spending happens on Saturdays; weekday shops average $38, weekend shops $96.",
    },
    { id: "i-3", text: "Fuel is 12% under plan since you started commuting by train on Tuesdays." },
  ],
};

export const sampleForecast: ForecastView = {
  generatedAt,
  trigger: "on_demand",
  budget,
  asOf: "2027-03-15",
  projected: { income: "65100.00", expense: "55480.00", savings: "9620.00" },
  goal: { savingsTarget: "11400.00", minIncome: "60000.00", maxExpense: "56000.00" },
  lines: [
    {
      id: "l-salary",
      kind: "income",
      category: "Salary",
      planned: "60000.00",
      actualToDate: "13150.00",
      projected: "60000.00",
      pace: 1,
    },
    {
      id: "l-freelance",
      kind: "income",
      category: "Freelance",
      planned: "6000.00",
      actualToDate: "300.00",
      projected: "5100.00",
      pace: 0.85,
    },
    {
      id: "l-housing",
      kind: "expense",
      category: "Housing",
      planned: "30000.00",
      actualToDate: "6000.00",
      projected: "30000.00",
      pace: 1,
    },
    {
      id: "l-groceries",
      kind: "expense",
      category: "Groceries",
      planned: "7200.00",
      actualToDate: "1980.35",
      projected: "7920.00",
      pace: 1.1,
    },
    {
      id: "l-utilities",
      kind: "expense",
      category: "Utilities",
      planned: "3600.00",
      actualToDate: "690.05",
      projected: "3560.00",
      pace: 0.99,
    },
    {
      id: "l-transport",
      kind: "expense",
      category: "Transport",
      planned: "4800.00",
      actualToDate: "850.00",
      projected: "4220.00",
      pace: 0.88,
    },
    {
      id: "l-leisure",
      kind: "expense",
      category: "Leisure",
      planned: "3000.00",
      actualToDate: "1660.00",
      projected: "3780.00",
      pace: 1.26,
    },
    {
      id: "l-insurance",
      kind: "expense",
      category: "Insurance",
      planned: "6000.00",
      actualToDate: "1000.00",
      projected: "6000.00",
      pace: 1,
    },
  ],
  method:
    "Months already past use what really happened. Each future month uses the plan, scaled by how that item has run so far: groceries have run 10% over plan, so the rest of the year's groceries are projected 10% higher. Fixed bills stay as planned.",
};

export const sampleAdvice: AdviceView = {
  generatedAt,
  trigger: "weekly",
  budget,
  projectedSavings: "9620.00",
  savingsTarget: "11400.00",
  actions: [
    {
      id: "a-dining",
      title: "Cap dining out at $80 a month",
      detail:
        "Dining out has used its whole year already. Holding it to $80 a month for the rest of the year brings Leisure back near plan.",
      impact: "760.00",
      category: "Leisure",
      item: "Dining out",
      href: "/budgets/00000000-0000-4000-8000-000000000001",
    },
    {
      id: "a-groceries",
      title: "Plan one weekend grocery shop instead of two",
      detail:
        "Weekend shops cost about 2.5× weekday ones. Bringing groceries back to plan pace saves the projected overrun.",
      impact: "720.00",
      category: "Groceries",
      item: "Supermarket",
      href: "/budgets/00000000-0000-4000-8000-000000000001",
    },
    {
      id: "a-freelance",
      title: "Lower the freelance plan or book one more project",
      detail:
        "Freelance is running at 85% of plan. One extra $900 project by June closes that gap; otherwise lower the plan so the forecast stays honest.",
      impact: "900.00",
      category: "Freelance",
      item: "Design work",
      href: "/budgets/00000000-0000-4000-8000-000000000001",
    },
  ],
};

// Suggestions for whatever rows the Needs review tab shows: the first is still being worked out, the third
// has no good match, the rest have one (AC-18.3).
export function sampleSuggestion(index: number, date: string): AllocationSuggestion {
  if (index === 0) return { state: "pending" };
  if (index === 2) return { state: "none" };
  const month = date.slice(0, 7);
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const options = [
    {
      itemId: "s-1",
      item: "Supermarket",
      category: "Groceries",
      counterparty: { name: "Whole Foods", domain: "wholefoodsmarket.com" },
      reason: "Same store as your other grocery purchases, and the amount is close to a usual weekly shop.",
    },
    {
      itemId: "s-2",
      item: "Dining out",
      category: "Leisure",
      counterparty: null,
      reason: "A restaurant on a Friday evening, like most of your dining-out transactions.",
    },
  ];
  const pick = options[index % 2]!;
  return {
    state: "ready",
    ...pick,
    periodStart: `${month}-01`,
    periodEnd: `${month}-${String(last).padStart(2, "0")}`,
  };
}

export function sampleAlerts(): AlertView[] {
  return [
    {
      id: "al-1",
      kind: "warning",
      level: "warning",
      title: "Dining out is over its yearly plan",
      body: "$1,310 spent of $1,200 planned for the year.",
      href: "/analyzer",
      createdAt: generatedAt,
    },
    {
      id: "al-2",
      kind: "warning",
      level: "info",
      title: "Groceries at 28% with 80% of the year left",
      body: "Running about 10% faster than planned.",
      href: "/analyzer",
      createdAt: generatedAt,
    },
  ];
}

// AC-15.1: the Automatic draft shown on the sample preview (rationale per category).
export const sampleDraft = {
  name: "Household 2027",
  startDate: "2027-01-01",
  endDate: "2027-12-31",
  currency: "USD",
  savingsTarget: "11400.00",
  summary:
    "Built from 11 months of your transactions: 2 income sources and 14 regular payments, grouped into 7 categories. One-off purchases were left out.",
  categories: [
    {
      kind: "income" as const,
      name: "Salary",
      rationale: "Paid by Acme Corp twice a month, $2,500 each time, every month since February.",
      items: [
        {
          name: "Acme Corp payroll",
          frequency: "Twice a month",
          amount: "2500.00",
          counterparty: { name: "Acme Corp", domain: "acme.com" },
        },
      ],
    },
    {
      kind: "income" as const,
      name: "Freelance",
      rationale: "Irregular design payments, about $500 a month on average; planned monthly at the median.",
      items: [{ name: "Design work", frequency: "Monthly", amount: "500.00", counterparty: null }],
    },
    {
      kind: "expense" as const,
      name: "Housing",
      rationale: "Rent to Greystar on the 1st, unchanged for 11 months.",
      items: [
        {
          name: "Rent",
          frequency: "Monthly on day 1",
          amount: "2500.00",
          counterparty: { name: "Greystar", domain: "greystar.com" },
        },
      ],
    },
    {
      kind: "expense" as const,
      name: "Groceries",
      rationale: "Weekly shops at two stores; the median week is $138.",
      items: [
        {
          name: "Supermarket",
          frequency: "Weekly on Saturday",
          amount: "138.00",
          counterparty: { name: "Whole Foods", domain: "wholefoodsmarket.com" },
        },
      ],
    },
    {
      kind: "expense" as const,
      name: "Utilities",
      rationale: "Electricity and internet bills arrive monthly; amounts vary less than 10%.",
      items: [
        {
          name: "Electricity",
          frequency: "Monthly on day 12",
          amount: "180.00",
          counterparty: { name: "Con Edison", domain: "coned.com" },
        },
        {
          name: "Internet",
          frequency: "Monthly on day 20",
          amount: "120.00",
          counterparty: { name: "Verizon", domain: "verizon.com" },
        },
      ],
    },
    {
      kind: "expense" as const,
      name: "Insurance",
      rationale: "Car insurance renews every year in March.",
      items: [
        {
          name: "Car insurance",
          frequency: "Yearly in March",
          amount: "1440.00",
          counterparty: { name: "Geico", domain: "geico.com" },
        },
      ],
    },
    {
      kind: "expense" as const,
      name: "Leisure",
      rationale: "Restaurants and streaming; dining out is planned at your median month, $100.",
      items: [
        { name: "Dining out", frequency: "Monthly", amount: "100.00", counterparty: null },
        {
          name: "Streaming",
          frequency: "Monthly on day 5",
          amount: "25.00",
          counterparty: { name: "Netflix", domain: "netflix.com" },
        },
      ],
    },
  ],
};
