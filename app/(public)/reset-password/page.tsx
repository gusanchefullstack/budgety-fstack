import Link from "next/link";
import type { ReactNode } from "react";
import { AuthCard } from "@/components/auth/AuthCard";
import { FormMessage } from "@/components/auth/FormMessage";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";
import { AUTH_MESSAGES } from "@/lib/domain/authErrors";

export default async function ResetPasswordPage({
  searchParams,
}: PageProps<"/reset-password">): Promise<ReactNode> {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : "";
  const linkError = typeof params.error === "string" || !token;

  return (
    <AuthCard
      title="Set a new password"
      description="Choose a password you haven't used here before."
      footer={
        <Link href="/forgot-password" className="text-primary underline-offset-4 hover:underline">
          Request a new link
        </Link>
      }
    >
      {linkError ? (
        <FormMessage tone="error" message={AUTH_MESSAGES.invalidResetLink} />
      ) : (
        <ResetPasswordForm token={token} />
      )}
    </AuthCard>
  );
}
