import type { Address } from "@/db/schema/profile";

export const emptyAddress: Address = {
  street: "",
  city: "",
  zip: "",
  state: "",
  country: "",
  lat: null,
  lng: null,
};

export type GeocodeComponent = { long_name: string; short_name: string; types: string[] };

function pick(components: GeocodeComponent[], type: string, short = false): string {
  const found = components.find((component) => component.types.includes(type));
  if (!found) return "";
  return short ? found.short_name : found.long_name;
}

// AC-05.3: a Geocoding result becomes the five editable fields plus the pin's coordinates.
export function addressFromGeocode(components: GeocodeComponent[], lat: number, lng: number): Address {
  const number = pick(components, "street_number");
  const route = pick(components, "route");
  const street = [number, route].filter(Boolean).join(" ");
  const city =
    pick(components, "locality") ||
    pick(components, "postal_town") ||
    pick(components, "sublocality_level_1") ||
    pick(components, "administrative_area_level_2");
  return {
    street,
    city,
    zip: pick(components, "postal_code"),
    state: pick(components, "administrative_area_level_1", true),
    country: pick(components, "country"),
    lat,
    lng,
  };
}

export function isAddressEmpty(address: Address | null | undefined): boolean {
  if (!address) return true;
  return [address.street, address.city, address.zip, address.state, address.country].every(
    (part) => part.trim() === "",
  );
}

export function formatAddress(address: Address | null | undefined): string {
  if (!address) return "";
  return [
    address.street,
    address.city,
    [address.state, address.zip].filter(Boolean).join(" "),
    address.country,
  ]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(", ");
}

export function isValidTimezone(value: string): boolean {
  if (value.trim() === "") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
