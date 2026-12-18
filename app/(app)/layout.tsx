import type { ReactNode } from "react";
import { AnalyticsIdentify } from "@/components/layout/AnalyticsIdentify";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopBar } from "@/components/layout/TopBar";
import { requireAppUser } from "@/lib/auth/session";
import { avatarSrc } from "@/lib/domain/avatar";

export default async function AppLayout({ children }: LayoutProps<"/">): Promise<ReactNode> {
  const { user, profile } = await requireAppUser();
  return (
    <div className="flex min-h-screen flex-col">
      <AnalyticsIdentify userId={user.id} />
      <TopBar email={user.email} imageUrl={avatarSrc(profile.avatarUrl, profile.updatedAt.toISOString())} />
      <div className="flex flex-1">
        <Sidebar />
        <main className="min-w-0 flex-1 p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}
