import { describe, expect, it } from "vitest";
import {
  dedupeAcrossCategories,
  domainFromWebsite,
  PLACES_QUERIES,
  placesQueryKey,
  roundPoint,
  SEARCHED_CATEGORIES,
  suggestionsFromPlaces,
  type PlaceResult,
} from "@/lib/domain/places";
import { fakePlaces } from "@/lib/mock/places";

const component = (types: string[], longText: string, shortText = longText) => ({
  types,
  longText,
  shortText,
});

// Shape recorded from a live Places (New) Nearby Search in Brooklyn (no "locality" component).
const brooklyn: PlaceResult = {
  id: "ChIJ-brooklyn",
  displayName: { text: "Trader Joe's" },
  addressComponents: [
    component(["street_number"], "445"),
    component(["route"], "Gold Street", "Gold St"),
    component(["neighborhood", "political"], "Downtown Brooklyn"),
    component(["sublocality_level_1", "sublocality", "political"], "Brooklyn"),
    component(["administrative_area_level_2", "political"], "Kings County"),
    component(["administrative_area_level_1", "political"], "New York", "NY"),
    component(["country", "political"], "United States", "US"),
    component(["postal_code"], "11201"),
  ],
  location: { latitude: 40.6912253, longitude: -73.9827655 },
  websiteUri: "https://locations.traderjoes.com/ny/brooklyn/",
};

describe("Places mapping (F-07)", () => {
  it("AC-07.1 maps a Places result to a suggestion with name, address and website domain", () => {
    expect(suggestionsFromPlaces("groceries", [brooklyn])).toEqual([
      {
        placeId: "ChIJ-brooklyn",
        name: "Trader Joe's",
        category: "groceries",
        domain: "locations.traderjoes.com",
        address: {
          street: "445 Gold Street",
          city: "Brooklyn",
          zip: "11201",
          state: "NY",
          country: "United States",
          lat: 40.6912253,
          lng: -73.9827655,
        },
      },
    ]);
  });

  it("AC-07.1 drops results without a name or address, repeats of one website, and keeps at most 10", () => {
    const many = Array.from({ length: 14 }, (_, index) => ({
      ...brooklyn,
      id: `p${index}`,
      displayName: { text: `Place ${index}` },
      websiteUri: undefined,
    }));
    const results = [
      { ...brooklyn, id: "no-name", displayName: undefined },
      { ...brooklyn, id: "no-address", addressComponents: undefined },
      {
        ...brooklyn,
        id: "a",
        displayName: { text: "National Grid" },
        websiteUri: "https://www.nationalgridus.com/",
      },
      {
        ...brooklyn,
        id: "b",
        displayName: { text: "National Grid Customer Service" },
        websiteUri: "https://nationalgridus.com/contact",
      },
      ...many,
    ];
    const out = suggestionsFromPlaces("utilities", results);
    expect(out).toHaveLength(10);
    expect(out.map((suggestion) => suggestion.placeId).slice(0, 2)).toEqual(["a", "p0"]);
  });

  it("keeps a result whose address parts lack types, and drops a second place with the same name", () => {
    const odd = {
      ...brooklyn,
      id: "odd",
      addressComponents: [...brooklyn.addressComponents!, { longText: "x" }],
    };
    const twin = { ...brooklyn, id: "twin", displayName: { text: "trader  joe's" }, websiteUri: undefined };
    expect(suggestionsFromPlaces("groceries", [odd, twin]).map((suggestion) => suggestion.placeId)).toEqual([
      "odd",
    ]);
  });

  it("reads the logo domain from the website, without www", () => {
    expect(domainFromWebsite("https://www1.nyc.gov/site/dep")).toBe("nyc.gov");
    expect(domainFromWebsite("http://WWW.ConEd.com/")).toBe("coned.com");
    expect(domainFromWebsite("not a url")).toBeNull();
    expect(domainFromWebsite(undefined)).toBeNull();
  });

  it("shows a place that matches two categories only in the first", () => {
    const [a] = suggestionsFromPlaces("healthcare", [{ ...brooklyn, id: "cvs" }]);
    const [b] = suggestionsFromPlaces("groceries", [{ ...brooklyn, id: "cvs" }]);
    expect(dedupeAcrossCategories([[a!], [b!]])).toEqual([a]);
  });

  it("the fake Places answers in the live shape and maps to the New York providers", () => {
    const [verizon] = suggestionsFromPlaces("telecom", fakePlaces("telecom"));
    expect(verizon).toMatchObject({ name: "Verizon", domain: "verizon.com" });
    expect(verizon?.address).toMatchObject({
      street: "140 West St",
      city: "New York",
      state: "NY",
      zip: "10001",
    });
  });
});

describe("Places cache key (AC-07.4)", () => {
  it("AC-07.4 nearby points within the rounding share a key; other points and categories do not", () => {
    const a = placesQueryKey({ lat: 40.74841, lng: -73.98572 }, "groceries");
    expect(placesQueryKey({ lat: 40.74839, lng: -73.98568 }, "groceries")).toBe(a);
    expect(placesQueryKey({ lat: 40.7494, lng: -73.98572 }, "groceries")).not.toBe(a);
    expect(placesQueryKey({ lat: 40.74841, lng: -73.98572 }, "telecom")).not.toBe(a);
    expect(roundPoint({ lat: -33.86882, lng: 151.20929 })).toEqual({ lat: -33.869, lng: 151.209 });
  });

  it("every searched category has a query, and Other is never searched", () => {
    expect(SEARCHED_CATEGORIES).not.toContain("other");
    for (const category of SEARCHED_CATEGORIES) expect(PLACES_QUERIES[category]).toBeDefined();
  });
});
