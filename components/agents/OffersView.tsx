import Link from "next/link";
import type { ReactNode } from "react";
import { ExternalLinkIcon, SparklesIcon, StarIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { BrandIcon } from "@/components/entities/BrandIcon";
import { formatDate } from "@/lib/domain/dates";
import { NO_FAVORITES_MESSAGE, type OfferView } from "@/lib/domain/offers";

// S-24 Offers tab (AC-26.2): each offer with its provider, title, summary, source, valid-until and found date.
export function OffersView({ offers, locale }: { offers: OfferView[]; locale: string }): ReactNode {
  const date = (iso: string) => formatDate(iso, locale);
  return (
    <ul aria-label="Offers" className="flex flex-col gap-3" data-testid="offers">
      {offers.map((offer) => (
        <li key={offer.id} className="flex gap-3 rounded-xl border p-4" data-testid="offer">
          {offer.provider ? (
            <BrandIcon name={offer.provider.name} domain={offer.provider.domain} />
          ) : (
            <span
              aria-hidden
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground"
            >
              <SparklesIcon className="size-4" />
            </span>
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{offer.provider?.name ?? "For you"}</span>
              {offer.isNew ? (
                <span className="rounded-full bg-primary px-2 py-0.5 font-medium text-primary-foreground">
                  New
                </span>
              ) : null}
            </div>
            <h3 className="font-medium">{offer.title}</h3>
            <p className="text-sm text-muted-foreground">{offer.summary}</p>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <a
                href={offer.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-2"
              >
                View offer
                <ExternalLinkIcon aria-hidden className="size-3" />
                <span className="sr-only">(opens {new URL(offer.url).hostname} in a new tab)</span>
              </a>
              {offer.validUntil ? <span>Valid until {date(offer.validUntil)}</span> : null}
              <span>Found {date(offer.foundOn)}</span>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

// AC-26.4: no favorite providers yet.
export function NoFavorites(): ReactNode {
  return (
    <section
      className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-10 text-center"
      data-testid="offers-no-favorites"
    >
      <StarIcon aria-hidden className="size-10 text-muted-foreground" />
      <h2 className="text-lg font-semibold">{NO_FAVORITES_MESSAGE}</h2>
      <p className="max-w-md text-sm text-muted-foreground">
        Each week Budgety checks your favorite providers for promotions and news, and looks for savings that
        fit your routines.
      </p>
      <Link href="/providers" className={buttonVariants({ variant: "outline" })}>
        Go to providers
      </Link>
    </section>
  );
}
