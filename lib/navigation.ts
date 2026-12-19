export const topNavItems = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/analyzer", label: "Analyzer" },
  { href: "/forecast", label: "Forecast" },
  { href: "/advisor", label: "Advisor" },
] as const;

export const sideNavItems = [
  { href: "/budgets", label: "Budgets" },
  { href: "/transactions", label: "Transactions" },
  { href: "/accounts", label: "Accounts" },
  { href: "/payors", label: "Payors" },
  { href: "/providers", label: "Providers" },
  { href: "/reports", label: "Reports" },
] as const;

export type NavItem = (typeof topNavItems)[number] | (typeof sideNavItems)[number];
export type NavHref = NavItem["href"];

export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
