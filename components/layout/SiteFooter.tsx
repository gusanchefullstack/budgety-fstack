import type { ReactNode } from "react";

export function SiteFooter(): ReactNode {
  return (
    <footer className="mt-auto border-t border-border" data-testid="site-footer">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>© {new Date().getFullYear()} Budgety. Plan, track and grow your savings.</p>
        <p>
          <a href="https://logo.dev" className="underline underline-offset-4 hover:text-foreground">
            Logos by Logo.dev
          </a>
        </p>
      </div>
    </footer>
  );
}
