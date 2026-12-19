import { describe, expect, it } from "vitest";
import { cleanDetails, parseDetails, placeAddress, placeLabel } from "@/lib/domain/brandDetails";
import { newEntityItems, stage } from "@/lib/domain/statements";

const raw = { website: null, country: null, city: null, state: null };

describe("D-134 checking suggested details", () => {
  it("keeps a valid website and country, and drops anything else", () => {
    expect(cleanDetails({ ...raw, website: "https://www.Starbucks.com/menu", country: "us" }, [])).toEqual({
      domain: "starbucks.com",
      country: "US",
      city: null,
      state: null,
    });
    expect(cleanDetails({ ...raw, website: "not a site", country: "ZZ" }, [])).toEqual({
      domain: null,
      country: null,
      city: null,
      state: null,
    });
  });

  it("keeps a city only when it is printed on every line", () => {
    const place = { ...raw, city: "Seattle", state: "WA" };
    expect(cleanDetails(place, ["COFFEE 12 SEATTLE WA", "COFFEE 9 SEATTLE  WA 98101"])).toMatchObject({
      city: "Seattle",
      state: "WA",
    });
    // Two cities, or one the agent made up.
    expect(cleanDetails(place, ["COFFEE SEATTLE WA", "COFFEE PORTLAND OR"]).city).toBeNull();
    expect(cleanDetails(place, ["COFFEE HOUSE"]).city).toBeNull();
    expect(cleanDetails(place, []).city).toBeNull();
    // Part of another word is not the city.
    expect(cleanDetails({ ...raw, city: "Erie", state: "PA" }, ["GROCERIES PA"]).city).toBeNull();
  });

  it("reads a joined state, and leaves a state that isn't printed blank", () => {
    const sf = { ...raw, city: "SAN FRANCISCO", state: "ca" };
    expect(cleanDetails(sf, ["RIDE SAN FRANCISCOCA"])).toMatchObject({ city: "San Francisco", state: "CA" });
    expect(cleanDetails(sf, ["RIDE SAN FRANCISCO"])).toMatchObject({ city: "San Francisco", state: null });
    // A state alone makes no address.
    expect(cleanDetails({ ...raw, state: "CA" }, ["TRIP 8005928996 CA"])).toMatchObject({ state: null });
  });

  it("checks what the browser sends back", () => {
    expect(parseDetails({ domain: "nope", country: "US" })).toBe("bad_website");
    expect(parseDetails({ domain: "", country: "xx", city: "Seattle", state: "wa" })).toEqual({
      domain: null,
      country: null,
      city: "Seattle",
      state: "WA",
    });
    expect(parseDetails(null)).toMatchObject({ domain: null, city: null });
  });

  it("builds the address and its label", () => {
    expect(placeAddress({ city: null, state: "WA" })).toBeNull();
    expect(placeAddress({ city: "Seattle", state: "WA" })).toMatchObject({
      street: "",
      city: "Seattle",
      state: "WA",
    });
    expect(placeLabel({ city: "Seattle", state: "WA", country: "US" }, () => "United States")).toBe(
      "Seattle, WA, United States",
    );
  });

  it("asks only about new payors and providers, once each, with their distinct lines", () => {
    const row = (description: string, counterparty: string) => ({
      date: "2026-12-01",
      cents: -100,
      description,
      counterparty,
      category: null,
    });
    const staged = stage(
      {
        rows: [
          row("NS 1", "Northstar"),
          row("NS 2", "Northstar"),
          row("NS 2", "Northstar"),
          row("CP", "City Power"),
        ],
      },
      {
        uploadDate: "2026-12-19",
        payors: [],
        providers: [{ id: "p1", name: "City Power" }],
        existingKeys: new Set(),
      },
    );
    expect(newEntityItems(staged)).toMatchObject([
      { kind: "provider", name: "Northstar", descriptions: ["NS 1", "NS 2"] },
    ]);
  });
});
