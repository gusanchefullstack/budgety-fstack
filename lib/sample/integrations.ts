import type { BankConnectionView } from "@/lib/domain/offers";

// P9 screens on sample data for the user's review (D-037). Removed when the integrations are wired.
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
