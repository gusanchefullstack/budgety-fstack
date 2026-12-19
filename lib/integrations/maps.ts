import "server-only";
import type { Address } from "@/db/schema/profile";
import { addressFromGeocode, formatAddress, type GeocodeComponent } from "@/lib/domain/address";
import { isFakeMode, requireEnv } from "@/lib/integrations/mode";

const GEOCODE_URL = "https://maps.googleapis.com/maps/api/geocode/json";
const TIMEZONE_URL = "https://maps.googleapis.com/maps/api/timezone/json";

// Fixed answers for tests: every pin lands on the Empire State Building.
const FAKE_ADDRESS: Omit<Address, "lat" | "lng"> = {
  street: "20 W 34th St.",
  city: "New York",
  zip: "10001",
  state: "NY",
  country: "United States",
};
export const FAKE_TIMEZONE = "America/New_York";
const FAKE_POINT = { lat: 40.7484, lng: -73.9857 };

type GeocodeResponse = {
  status: string;
  error_message?: string;
  results: { address_components: GeocodeComponent[]; geometry: { location: { lat: number; lng: number } } }[];
};

// ZERO_RESULTS is a normal "nothing there"; any other non-OK status (REQUEST_DENIED for a refused key,
// OVER_QUERY_LIMIT, …) is a setup or quota problem and goes to the server logs, without the key.
function logIfFailed(api: string, status: string, message?: string): void {
  if (status !== "OK" && status !== "ZERO_RESULTS")
    console.error(`[maps] ${api} ${status}: ${message ?? ""}`);
}

async function getJson<T>(url: URL): Promise<T> {
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`[maps] HTTP ${response.status}`);
  return (await response.json()) as T;
}

export async function reverseGeocode(lat: number, lng: number): Promise<Address | null> {
  if (isFakeMode()) return { ...FAKE_ADDRESS, lat, lng };
  const url = new URL(GEOCODE_URL);
  url.searchParams.set("latlng", `${lat},${lng}`);
  url.searchParams.set("key", requireEnv("GOOGLE_MAPS_SERVER_KEY"));
  const data = await getJson<GeocodeResponse>(url);
  logIfFailed("reverse geocode", data.status, data.error_message);
  const first = data.results[0];
  if (data.status !== "OK" || !first) return null;
  return addressFromGeocode(first.address_components, lat, lng);
}

export async function geocodeAddress(address: Address): Promise<Address | null> {
  if (isFakeMode()) return { ...address, ...FAKE_POINT };
  const query = formatAddress(address);
  if (!query) return null;
  const url = new URL(GEOCODE_URL);
  url.searchParams.set("address", query);
  url.searchParams.set("key", requireEnv("GOOGLE_MAPS_SERVER_KEY"));
  const data = await getJson<GeocodeResponse>(url);
  logIfFailed("geocode", data.status, data.error_message);
  const first = data.results[0];
  if (data.status !== "OK" || !first) return null;
  // Keep what the user typed; only add the coordinates.
  return { ...address, lat: first.geometry.location.lat, lng: first.geometry.location.lng };
}

export async function timezoneAt(lat: number, lng: number, now: Date): Promise<string | null> {
  if (isFakeMode()) return FAKE_TIMEZONE;
  const url = new URL(TIMEZONE_URL);
  url.searchParams.set("location", `${lat},${lng}`);
  url.searchParams.set("timestamp", String(Math.floor(now.getTime() / 1000)));
  url.searchParams.set("key", requireEnv("GOOGLE_MAPS_SERVER_KEY"));
  const data = await getJson<{ status: string; timeZoneId?: string; errorMessage?: string }>(url);
  logIfFailed("timezone", data.status, data.errorMessage);
  return data.status === "OK" && data.timeZoneId ? data.timeZoneId : null;
}
