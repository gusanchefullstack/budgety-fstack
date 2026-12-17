export function allTimezones(): string[] {
  return Intl.supportedValuesOf("timeZone");
}
