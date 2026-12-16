import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AuthCard } from "@/components/auth/AuthCard";
import { FormMessage } from "@/components/auth/FormMessage";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { LoginForm } from "@/components/auth/LoginForm";
import { OrDivider } from "@/components/auth/OrDivider";
import { getSessionUser } from "@/lib/auth/session";
import { safeReturnTo } from "@/lib/domain/returnTo";

export default async function LoginPage({ searchParams }: PageProps<"/login">): Promise<ReactNode> {
  const params = await searchParams;
  const returnTo = safeReturnTo(typeof params.returnTo === "string" ? params.returnTo : null);
  if (await getSessionUser()) redirect(returnTo ?? "/dashboard");

  return (
    <AuthCard
      title="Log in"
      description="Welcome back to Budgety."
      footer={
        <p>
          New to Budgety?{" "}
          <Link href="/signup" className="text-primary underline-offset-4 hover:underline">
            Create an account
          </Link>
        </p>
      }
    >
      {params.reset === "1" ? (
        <FormMessage tone="success" message="Your password was changed. Log in with your new password." />
      ) : null}
      <GoogleButton label="Log in with Google" returnTo={returnTo} />
      <OrDivider />
      <LoginForm returnTo={returnTo} />
    </AuthCard>
  );
}
