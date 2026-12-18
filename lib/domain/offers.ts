import { formatDate, type IsoDate } from "@/lib/domain/dates";

// F-26 (AG-06 Offer Scout): one offer as the S-24 Offers tab and the weekly digest show it.
export type OfferView = {
  id: string;
  provider: { id: string; name: string; domain: string | null } | null;
  // null provider: an opportunity found from the profile's routines, hobbies or family (D-057).
  title: string;
  summary: string;
  url: string;
  validUntil: IsoDate | null;
  foundOn: IsoDate;
  isNew: boolean;
};

export const NO_FAVORITES_MESSAGE = "Star providers to get offers";

export type DigestAlert = { title: string; href: string };

// AC-26.3 / D-123: one plain-text email a week with new offers and active alerts; nothing new → no email.
export function digestEmail(input: {
  firstName: string | null;
  appUrl: string;
  offers: OfferView[];
  alerts: DigestAlert[];
}): { subject: string; text: string } | null {
  const offers = input.offers.filter((offer) => offer.isNew);
  if (offers.length === 0 && input.alerts.length === 0) return null;
  const parts = [
    offers.length > 0 ? `${offers.length} new offer${offers.length === 1 ? "" : "s"}` : null,
    input.alerts.length > 0 ? `${input.alerts.length} alert${input.alerts.length === 1 ? "" : "s"}` : null,
  ].filter(Boolean);
  const lines = [`Hi ${input.firstName ?? "there"},`, "", "Here is your Budgety week.", ""];
  if (offers.length > 0) {
    lines.push("NEW OFFERS", "");
    for (const offer of offers) {
      lines.push(`- ${offer.provider ? `${offer.provider.name}: ` : ""}${offer.title}`);
      lines.push(`  ${offer.summary}`);
      if (offer.validUntil) lines.push(`  Valid until ${formatDate(offer.validUntil, "en-US")}`);
      lines.push(`  ${offer.url}`, "");
    }
  }
  if (input.alerts.length > 0) {
    lines.push("ALERTS", "");
    for (const alert of input.alerts) lines.push(`- ${alert.title}`, `  ${input.appUrl}${alert.href}`, "");
  }
  lines.push(
    `See everything in Budgety: ${input.appUrl}/advisor?tab=offers`,
    "",
    `You get this because "Weekly email digest" is on. Turn it off in Settings: ${input.appUrl}/settings`,
  );
  return { subject: `Your Budgety week: ${parts.join(" and ")}`, text: lines.join("\n") };
}

// F-20: the connected Sandbox bank on S-20.
export type BankConnectionView = {
  id: string;
  institution: string;
  accounts: { name: string; mask: string | null; kind: "checking" | "savings" | "credit" | "other" }[];
  lastSyncedAt: Date | null;
};

// AC-06.4 / D-124: app-wide voice minutes for the month.
export const VOICE_MINUTES_PER_MONTH = 15;
export const VOICE_SESSION_SECONDS = 60;
export type VoiceState = { available: boolean; minutesLeft: number };
