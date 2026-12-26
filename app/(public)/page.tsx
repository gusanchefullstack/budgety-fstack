import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { getSessionUser } from "@/lib/auth/session";
import { FormMessage } from "@/components/auth/FormMessage";
import { DemoVideo } from "@/components/home/DemoVideo";
import { features, howItWorksSteps } from "@/lib/mock/homepage";

type HomePageProps = { searchParams: Promise<{ deleted?: string }> };

export default async function HomePage({ searchParams }: HomePageProps): Promise<ReactNode> {
  const user = await getSessionUser();
  if (user) redirect("/dashboard");
  const { deleted } = await searchParams;

  return (
    <>
      {deleted === "1" ? (
        <div className="mx-auto w-full max-w-2xl px-4 pt-6">
          <FormMessage message="Your account and all of its data were deleted." tone="success" />
        </div>
      ) : null}
      <section aria-labelledby="hero-title" className="mx-auto w-full max-w-6xl px-4 py-20 text-center">
        <h1 id="hero-title" className="text-4xl font-bold tracking-tight sm:text-5xl">
          Budgety
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-muted-foreground">
          Your AI-assisted personal budget: set a savings goal, plan every income and expense, and let Budgety
          keep you on track.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/signup" className={buttonVariants({ size: "lg" })}>
            Get started
          </Link>
          <Link href="/login" className={buttonVariants({ size: "lg", variant: "outline" })}>
            Log in
          </Link>
        </div>
        <div className="mx-auto mt-12 max-w-4xl">
          <DemoVideo />
        </div>
      </section>

      <section aria-labelledby="how-title" className="bg-muted/50 py-16">
        <div className="mx-auto w-full max-w-6xl px-4">
          <h2 id="how-title" className="text-2xl font-semibold">
            How it works
          </h2>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {howItWorksSteps.map((step, index) => (
              <li key={step.title}>
                <Card className="h-full">
                  <CardHeader>
                    <span className="text-sm font-medium text-primary">Step {index + 1}</span>
                    <CardTitle>{step.title}</CardTitle>
                    <CardDescription>{step.description}</CardDescription>
                  </CardHeader>
                </Card>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="features-title" className="mx-auto w-full max-w-6xl px-4 py-16">
        <h2 id="features-title" className="text-2xl font-semibold">
          Features
        </h2>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {features.map((feature) => (
            <li key={feature.title}>
              <Card className="h-full">
                <CardHeader>
                  <CardTitle>{feature.title}</CardTitle>
                  <CardDescription>{feature.description}</CardDescription>
                </CardHeader>
              </Card>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
