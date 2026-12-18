import { getCountries, getCountryCallingCode, isValidPhoneNumber, type CountryCode } from "libphonenumber-js";

export const PHONE_MESSAGE = "Enter a valid phone number";

export type CountryDialCode = { country: CountryCode; dial: string };

export const countryDialCodes: CountryDialCode[] = getCountries()
  .map((country) => ({ country, dial: `+${getCountryCallingCode(country)}` }))
  .sort((a, b) => a.country.localeCompare(b.country));

export function isCountryCode(value: string): value is CountryCode {
  return (getCountries() as string[]).includes(value);
}

// AC-05.6: the number is checked against the chosen country code. An empty phone is allowed (optional field).
export function validatePhone(country: string, number: string): string | null {
  const trimmed = number.trim();
  if (trimmed === "") return null;
  if (!isCountryCode(country)) return PHONE_MESSAGE;
  return isValidPhoneNumber(trimmed, country) ? null : PHONE_MESSAGE;
}
