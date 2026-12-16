import type { ReactNode } from "react";
import { AnalyticsIdentify } from "@/components/layout/AnalyticsIdentify";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopBar } from "@/components/layout/TopBar";
import { requireAppUser } from "@/lib/auth/session";

export default async function AppLayout({ children }: LayoutProps<"/">): Promise<ReactNode> {
  const { user, profile } = await requireAppUser();
  return (
    <div className="flex min-h-screen flex-col">
      <AnalyticsIdentify userId={user.id} />
      <TopBar email={user.email} imageUrl={profile.avatarUrl ?? user.image} />
      <div className="flex flex-1">
        <Sidebar />
        <main className="flex-1 p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}
