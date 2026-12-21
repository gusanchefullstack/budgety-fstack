import { describe, expect, it } from "vitest";
import { addressFromGeocode, formatAddress, isAddressEmpty, isValidTimezone } from "@/lib/domain/address";
import { PHONE_MESSAGE, validatePhone } from "@/lib/domain/phone";
import { landingPath, onboardingRedirect } from "@/lib/domain/onboarding";

describe("contact info (F-05)", () => {
  it("AC-05.6 rejects a phone number that isn't valid for the chosen country code", () => {
    expect(validatePhone("US", "12")).toBe(PHONE_MESSAGE);
    expect(validatePhone("ES", "212 555 0101")).toBe(PHONE_MESSAGE);
    expect(validatePhone("XX", "2125550101")).toBe(PHONE_MESSAGE);
  });

  it("AC-05.6 accepts a valid number for the country, and an empty optional phone", () => {
    expect(validatePhone("US", "(212) 555-0101")).toBeNull();
    expect(validatePhone("ES", "612 345 678")).toBeNull();
    expect(validatePhone("US", "  ")).toBeNull();
  });

  it("AC-05.3 fills street, city, ZIP, state and country from a dropped pin", () => {
    const components = [
      { long_name: "20", short_name: "20", types: ["street_number"] },
      { long_name: "West 34th Street", short_name: "W 34th St.", types: ["route"] },
      { long_name: "New York", short_name: "New York", types: ["locality", "political"] },
      { long_name: "New York", short_name: "NY", types: ["administrative_area_level_1", "political"] },
      { long_name: "United States", short_name: "US", types: ["country", "political"] },
      { long_name: "10001", short_name: "10001", types: ["postal_code"] },
    ];
    expect(addressFromGeocode(components, 40.7484, -73.9857)).toEqual({
      street: "20 West 34th Street",
      city: "New York",
      zip: "10001",
      state: "NY",
      country: "United States",
      lat: 40.7484,
      lng: -73.9857,
    });
  });

  it("AC-05.3 uses the postal town when there is no locality (e.g. the UK)", () => {
    const components = [{ long_name: "Bath", short_name: "Bath", types: ["postal_town"] }];
    expect(addressFromGeocode(components, 51.38, -2.36).city).toBe("Bath");
  });

  it("treats an address with every field blank as no address", () => {
    expect(isAddressEmpty(null)).toBe(true);
    expect(isAddressEmpty({ street: " ", city: "", zip: "", state: "", country: "", lat: 1, lng: 2 })).toBe(
      true,
    );
    expect(
      formatAddress({
        street: "1 Main St",
        city: "Austin",
        zip: "78701",
        state: "TX",
        country: "US",
        lat: null,
        lng: null,
      }),
    ).toBe("1 Main St, Austin, TX 78701, US");
  });

  it("AC-05.2 accepts only real IANA timezones", () => {
    expect(isValidTimezone("America/New_York")).toBe(true);
    expect(isValidTimezone("")).toBe(false);
    expect(isValidTimezone("Mars/Olympus")).toBe(false);
  });

  it("AC-05.5 sends users back to their saved step, never ahead of it", () => {
    expect(onboardingRedirect("accounts", "providers")).toBe("/onboarding/accounts");
    expect(onboardingRedirect("accounts", "contact")).toBeNull();
    expect(onboardingRedirect("accounts", "import")).toBeNull();
    expect(onboardingRedirect("accounts", "accounts")).toBeNull();
    expect(onboardingRedirect("done", "contact")).toBe("/dashboard");
    // A user saved at the retired assistant step continues at the import (D-147).
    expect(onboardingRedirect("assistant", "accounts")).toBe("/onboarding/import");
    expect(landingPath("assistant", null)).toBe("/onboarding/import");
  });
});
