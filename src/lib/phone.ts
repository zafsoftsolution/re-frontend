/**
 * Phone numbers, one format everywhere: E.164 (`+8801711000000`) is what we
 * store and send; people see national format for Bangladesh ("01711-000000")
 * and international for everyone else ("+86 138 0013 8000").
 *
 * Numbers typed without a country code are read as Bangladesh. Uses
 * libphonenumber-js (the same Google metadata as the backend's `phonenumbers`).
 */
import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/min";

export const DEFAULT_PHONE_COUNTRY: CountryCode = "BD";

/** Countries listed first in phone country pickers. */
export const PHONE_COUNTRIES_FIRST: CountryCode[] = ["BD", "IN", "CN"];

function parse(raw?: string | null) {
  const s = (raw ?? "").trim();
  if (!s || !/\d/.test(s)) return undefined;
  return parsePhoneNumberFromString(s, DEFAULT_PHONE_COUNTRY);
}

/** Any input → E.164, or the trimmed input when it isn't a possible number. */
export function toE164(raw?: string | null): string {
  const p = parse(raw);
  return p?.isPossible() ? p.number : (raw ?? "").trim();
}

/** True for a real, dialable number (any country; no code = Bangladesh). */
export function isValidPhone(raw?: string | null): boolean {
  return !!parse(raw)?.isValid();
}

/** For display. Falls back to the raw text when it can't be parsed. */
export function formatPhone(raw?: string | null): string {
  const p = parse(raw);
  if (!p || !p.isPossible()) return (raw ?? "").trim();
  return p.country === DEFAULT_PHONE_COUNTRY ? p.formatNational() : p.formatInternational();
}

/** `tel:` href. */
export function telHref(raw?: string | null): string {
  return `tel:${toE164(raw)}`;
}
