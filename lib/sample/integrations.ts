import type { BankConnectionView, OfferView } from "@/lib/domain/offers";

// P9 screens on sample data for the user's review (D-037). Removed when the integrations are wired.
export const sampleOffers: OfferView[] = [
  {
    id: "o1",
    provider: { id: "p1", name: "Trader Joe's", domain: "traderjoes.com" },
    title: "Fearless Flyer: winter savings on pantry staples",
    summary: "This month's Fearless Flyer lists lower prices on coffee, olive oil and frozen vegetables.",
    url: "https://www.traderjoes.com/home/discover/fearless-flyer",
    validUntil: "2027-01-31",
    foundOn: "2026-12-14",
    isNew: true,
  },
  {
    id: "o2",
    provider: { id: "p2", name: "Planet Fitness", domain: "planetfitness.com" },
    title: "$1 down to join in January",
    summary: "New members pay $1 down and $15 a month on the Classic plan when they join before January 31.",
    url: "https://www.planetfitness.com/offers",
    validUntil: "2027-01-31",
    foundOn: "2026-12-14",
    isNew: true,
  },
  {
    id: "o3",
    provider: null,
    title: "Free flu shots at CVS for insured adults",
    summary:
      "You mentioned two kids and regular pharmacy trips: most insurance plans cover the flu shot at $0.",
    url: "https://www.cvs.com/immunizations/flu",
    validUntil: null,
    foundOn: "2026-12-14",
    isNew: true,
  },
  {
    id: "o4",
    provider: { id: "p3", name: "Netflix", domain: "netflix.com" },
    title: "Standard with ads plan",
    summary: "Switching to the plan with ads costs $7.99 a month instead of $15.49.",
    url: "https://help.netflix.com/en/node/24926",
    validUntil: null,
    foundOn: "2026-12-07",
    isNew: false,
  },
];

export const sampleBank: BankConnectionView = {
  institution: "First Platypus Bank",
  accounts: [
    { name: "Plaid Checking", mask: "0000", kind: "checking" },
    { name: "Plaid Saving", mask: "1111", kind: "savings" },
    { name: "Plaid Credit Card", mask: "3333", kind: "credit" },
  ],
  lastSyncedAt: new Date("2026-12-18T14:05:00Z"),
};

export const sampleTranscript =
  "We have two kids, nine and twelve, and I swim three mornings a week before work.";
