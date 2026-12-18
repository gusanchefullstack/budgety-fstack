import { describe, expect, it } from "vitest";
import { assertUnderTokenTier } from "@/lib/domain/aiBudget";
import { digestEmail, type OfferView } from "@/lib/domain/offers";
import {
  cleanOffers,
  cleanOffersPageUrl,
  MAX_SCOUT_SEARCHES,
  scoutPrompt,
  scoutToolUsd,
  type RawOffer,
  type ScoutFavorite,
} from "@/lib/domain/offerScout";

const favorites: ScoutFavorite[] = [
  {
    id: "p-tj",
    name: "Trader Joe's",
    domain: "traderjoes.com",
    pageUrl: "https://www.traderjoes.com/home/products",
  },
  { id: "p-cvs", name: "CVS Pharmacy", domain: "cvs.com", pageUrl: "https://www.cvs.com/deals" },
];
const raw = (over: Partial<RawOffer>): RawOffer => ({
  provider: "Trader Joe's",
  title: "Fearless Flyer deals",
  summary: "Seasonal items at lower prices.",
  url: "https://www.traderjoes.com/home/products",
  validUntil: null,
  ...over,
});

describe("Offer Scout rules (F-26)", () => {
  it("AC-26.1 matches offers to the favorites, keeps 'for you' opportunities, drops unknown providers", () => {
    const out = cleanOffers(
      [
        raw({ provider: "trader joe's" }),
        raw({ provider: null, title: "Free yoga class", url: "https://example.org/yoga" }),
        raw({ provider: "Some Other Shop", title: "x" }),
      ],
      favorites,
      "2026-12-18",
    );
    expect(out.map((o) => [o.providerId, o.title])).toEqual([
      ["p-tj", "Fearless Flyer deals"],
      [null, "Free yoga class"],
    ]);
  });

  it("AC-26.1 keeps only http(s) links and current offers, one per link and title", () => {
    const out = cleanOffers(
      [
        raw({}),
        raw({ title: "fearless flyer deals" }),
        raw({ title: "Old", validUntil: "2026-12-17" }),
        raw({ title: "Until Friday", validUntil: "2026-12-20" }),
        raw({ title: "Bad date", validUntil: "soon" }),
        raw({ title: "Script", url: "javascript:alert(1)" }),
        raw({ title: "No link", url: "not a url" }),
      ],
      favorites,
      "2026-12-18",
    );
    expect(out.map((o) => [o.title, o.validUntil])).toEqual([
      ["Fearless Flyer deals", null],
      ["Until Friday", "2026-12-20"],
      ["Bad date", null],
    ]);
    expect(cleanOffersPageUrl("ftp://x.com")).toBeNull();
    expect(cleanOffersPageUrl("https://www.cvs.com/deals")).toBe("https://www.cvs.com/deals");
  });

  it("AC-26.1 the weekly prompt lists each stored page, allows at most 2 searches and stays under the token tier", () => {
    const prompt = scoutPrompt({
      favorites,
      city: "New York",
      hobbies: ["Cycling"],
      routines: ["Weekdays I commute by train"],
      family: ["Partner and two kids"],
      today: "2026-12-18",
    });
    for (const f of favorites) expect(prompt).toContain(f.pageUrl);
    expect(prompt).toContain(`at most ${MAX_SCOUT_SEARCHES} web searches`);
    expect(prompt).toContain("Never put a person's name in a search");
    expect(() => assertUnderTokenTier(prompt)).not.toThrow();
    const noProfile = scoutPrompt({
      favorites,
      city: null,
      hobbies: [],
      routines: [],
      family: [],
      today: "2026-12-18",
    });
    expect(noProfile).not.toContain("web searches");
  });

  it("D-057 each web search adds $0.01 to the meter", () => {
    expect(scoutToolUsd({ tokensIn: 1, tokensOut: 1, searches: 2 })).toBeCloseTo(0.02);
  });
});

describe("weekly digest (AC-26.3, D-123)", () => {
  const offer = (over: Partial<OfferView>): OfferView => ({
    id: "o1",
    provider: { id: "p-tj", name: "Trader Joe's", domain: "traderjoes.com" },
    title: "Fearless Flyer deals",
    summary: "Seasonal items at lower prices.",
    url: "https://www.traderjoes.com/x",
    validUntil: "2026-12-31",
    foundOn: "2026-12-18",
    isNew: true,
    ...over,
  });

  it("AC-26.3 lists new offers and alerts with links and the way to turn it off", () => {
    const email = digestEmail({
      firstName: "Dana",
      appUrl: "https://budgety.app",
      offers: [offer({}), offer({ id: "o2", title: "Old one", isNew: false })],
      alerts: [{ title: "Groceries is over its plan", href: "/analyzer" }],
    });
    expect(email?.subject).toBe("Your Budgety week: 1 new offer and 1 alert");
    expect(email?.text).toContain("Hi Dana,");
    expect(email?.text).toContain("- Trader Joe's: Fearless Flyer deals");
    expect(email?.text).toContain("Valid until Dec 31, 2026");
    expect(email?.text).not.toContain("Old one");
    expect(email?.text).toContain("https://budgety.app/analyzer");
    expect(email?.text).toContain("Turn it off in Settings: https://budgety.app/settings");
  });

  it("D-123 nothing new and no alerts means no email", () => {
    expect(
      digestEmail({ firstName: null, appUrl: "", offers: [offer({ isNew: false })], alerts: [] }),
    ).toBeNull();
  });
});
