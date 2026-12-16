import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AuthCard } from "@/components/auth/AuthCard";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { OrDivider } from "@/components/auth/OrDivider";
import { SignUpForm } from "@/components/auth/SignUpForm";
import { getSessionUser } from "@/lib/auth/session";

export default async function SignUpPage(): Promise<ReactNode> {
  if (await getSessionUser()) redirect("/dashboard");
  return (
    <AuthCard
      title="Create your account"
      description="Start planning your savings in minutes."
      footer={
        <p>
          Already have an account?{" "}
          <Link href="/login" className="text-primary underline-offset-4 hover:underline">
            Log in
          </Link>
        </p>
      }
    >
      <GoogleButton label="Sign up with Google" returnTo={null} />
      <OrDivider />
      <SignUpForm />
    </AuthCard>
  );
}
