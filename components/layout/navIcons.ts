import {
  ArrowLeftRightIcon,
  ChartPieIcon,
  FileBarChartIcon,
  HandCoinsIcon,
  LandmarkIcon,
  LayoutDashboardIcon,
  LightbulbIcon,
  StoreIcon,
  TrendingUpIcon,
  WalletIcon,
  type LucideIcon,
} from "lucide-react";
import type { NavHref } from "@/lib/navigation";

// One icon per section (D-139), the same one its page uses when it is empty. Apart from lib/navigation because
// the top bar and sidebar are Server Components, which can't pass a component to the client NavLinks.
export const navIcons: Record<NavHref, LucideIcon> = {
  "/dashboard": LayoutDashboardIcon,
  "/analyzer": ChartPieIcon,
  "/forecast": TrendingUpIcon,
  "/advisor": LightbulbIcon,
  "/budgets": WalletIcon,
  "/transactions": ArrowLeftRightIcon,
  "/accounts": LandmarkIcon,
  "/payors": HandCoinsIcon,
  "/providers": StoreIcon,
  "/reports": FileBarChartIcon,
};
