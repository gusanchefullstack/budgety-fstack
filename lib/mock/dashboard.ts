// P1 sample data for the dashboard layout; replaced by live budget data in P5.
export type MockActivity = {
  id: string;
  date: string;
  description: string;
  amount: number;
  kind: "income" | "expense";
};

export const mockDashboard = {
  currency: "USD",
  budgetName: "2027 Household budget",
  goal: { target: 6000, saved: 2150 },
  income: { planned: 18000, actual: 17250 },
  expenses: { planned: 14500, actual: 15100 },
  overBudget: [
    { id: "o1", item: "Groceries", planned: 1800, actual: 2040 },
    { id: "o2", item: "Dining out", planned: 600, actual: 790 },
  ],
  alerts: [
    { id: "a1", text: "Groceries are 13% over plan this month." },
    { id: "a2", text: "Electricity bill is due in 3 days." },
  ],
  needsReview: 4,
  recentActivity: [
    { id: "t1", date: "2027-03-14", description: "Salary", amount: 4500, kind: "income" },
    { id: "t2", date: "2027-03-13", description: "Supermarket", amount: 182.4, kind: "expense" },
    { id: "t3", date: "2027-03-12", description: "Electricity", amount: 96.1, kind: "expense" },
    { id: "t4", date: "2027-03-11", description: "Freelance project", amount: 750, kind: "income" },
    { id: "t5", date: "2027-03-10", description: "Gym", amount: 45, kind: "expense" },
  ] satisfies MockActivity[],
} as const;
