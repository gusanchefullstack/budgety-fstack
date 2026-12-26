export type HomepageItem = { title: string; description: string };

export const howItWorksSteps: readonly HomepageItem[] = [
  { title: "Set a goal", description: "Decide how much you want to save and by when." },
  {
    title: "Build a budget",
    description: "Plan income and expenses manually, from your history, or with AI.",
  },
  {
    title: "Track every transaction",
    description: "Record, scan or import transactions; they land in the right bucket.",
  },
  { title: "Get AI insights", description: "See warnings, forecasts and advice that keep you on track." },
];

export const features: readonly HomepageItem[] = [
  {
    title: "Any currency",
    description: "Accounts, payors and providers in their own currencies, converted for you.",
  },
  {
    title: "Statement import",
    description: "Upload a CSV, XLSX or PDF statement and review before anything is saved.",
  },
  { title: "Reports", description: "Seven reports on income, spending and savings, exportable to PDF." },
  {
    title: "Private by design",
    description: "Your financial data stays in Budgety and is deleted when you leave.",
  },
];
