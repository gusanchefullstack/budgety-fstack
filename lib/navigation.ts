export type NavItem = { href: string; label: string };

export const topNavItems: readonly NavItem[] = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/analyzer", label: "Analyzer" },
  { href: "/forecast", label: "Forecast" },
  { href: "/advisor", label: "Advisor" },
];

export const sideNavItems: readonly NavItem[] = [
  { href: "/budgets", label: "Budgets" },
  { href: "/transactions", label: "Transactions" },
  { href: "/accounts", label: "Accounts" },
  { href: "/payors", label: "Payors" },
  { href: "/providers", label: "Providers" },
  { href: "/reports", label: "Reports" },
];

export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
