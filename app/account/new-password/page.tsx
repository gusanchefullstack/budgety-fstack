import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AuthCard } from "@/components/auth/AuthCard";
import { NewPasswordForm } from "@/components/auth/NewPasswordForm";
import { loadAppUser } from "@/lib/auth/session";
import { isPasswordExpired } from "@/lib/domain/passwordAge";

export default async function NewPasswordPage(): Promise<ReactNode> {
  const appUser = await loadAppUser();
  if (!appUser) redirect("/login");
  if (!isPasswordExpired(appUser.profile.passwordChangedAt, new Date())) redirect("/dashboard");
  return (
    <AuthCard
      title="Set a new password"
      description="Your password is more than 180 days old. Choose a new one to continue."
    >
      <NewPasswordForm />
    </AuthCard>
  );
}
