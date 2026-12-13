/**
 * Country of origin + quality grade for spare parts.
 *
 * Many parts carry no parts brand; the trade names them by where they were
 * made. Products store an ISO 3166-1 alpha-2 code (`origin_country`), names
 * come from Intl.DisplayNames (en / bn).
 *
 * Customer-facing rule (owner): never call a part "unbranded" / "generic".
 * With no brand the origin itself is the label ("Taiwan made" /
 * "তাইওয়ানের তৈরি"); with neither, show nothing. Grades shown publicly are
 * Genuine and OEM only — "Aftermarket" is admin wording.
 */

export type QualityGrade = "genuine" | "oem" | "aftermarket" | "";

export const QUALITY_GRADES: readonly Exclude<QualityGrade, "">[] = ["genuine", "oem", "aftermarket"];

/** Admin labels (English admin). */
export const GRADE_LABEL: Record<QualityGrade, string> = {
  "": "Not set",
  genuine: "Genuine",
  oem: "OEM",
  aftermarket: "Aftermarket",
};

/** What the trade buys from most — listed first in pickers. */
export const COMMON_ORIGINS = ["JP", "TW", "CN", "US", "KR", "DE", "IT", "IN", "VN", "BD"] as const;

/** Every ISO 3166-1 alpha-2 code (+ XK) — same set the backend accepts. */
export const COUNTRY_CODES: readonly string[] = (
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ " +
  "CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO " +
  "FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE " +
  "JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO " +
  "MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW " +
  "PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM " +
  "TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW"
).split(" ");

const CODE_SET = new Set(COUNTRY_CODES);

/** Short English forms the trade uses ("USA made", "Korea made"). */
const SHORT_EN: Record<string, string> = { US: "USA", GB: "UK", KR: "Korea" };

const isBn = (locale: string) => locale.toLowerCase().startsWith("bn");

const displayNames = new Map<string, Intl.DisplayNames | null>();
function namesFor(locale: string): Intl.DisplayNames | null {
  const key = isBn(locale) ? "bn" : "en";
  if (!displayNames.has(key)) {
    try {
      displayNames.set(key, new Intl.DisplayNames([key], { type: "region" }));
    } catch {
      displayNames.set(key, null);
    }
  }
  return displayNames.get(key) ?? null;
}

export function isCountryCode(code: string | null | undefined): code is string {
  return !!code && CODE_SET.has(code.toUpperCase());
}

/** "Taiwan" / "তাইওয়ান" ("" for blank / unknown codes). */
export function countryName(code: string | null | undefined, locale = "en", opts: { short?: boolean } = {}): string {
  const c = (code ?? "").toUpperCase();
  if (!c) return "";
  if (!isBn(locale) && opts.short && SHORT_EN[c]) return SHORT_EN[c];
  let name = "";
  try {
    name = namesFor(locale)?.of(c) ?? "";
  } catch {
    name = "";
  }
  return name && name !== c ? name : c;
}

const BN_VOWEL_SIGNS = new Set(["া", "ি", "ী", "ু", "ূ", "ৃ", "ে", "ৈ", "ো", "ৌ", "আ", "ই", "ঈ", "উ", "ঊ", "এ", "ঐ", "ও", "ঔ"]);

/** Bangla possessive: জাপান → জাপানের, জার্মানি → জার্মানির, হংকং → হংকংয়ের. */
export function bnGenitive(name: string): string {
  if (!name) return "";
  const last = name.at(-1) ?? "";
  if (BN_VOWEL_SIGNS.has(last)) return `${name}র`;
  if (last === "ং") return `${name}য়ের`;
  return `${name}ের`;
}

/** "Taiwan made" / "তাইওয়ানের তৈরি" ("" when unknown). */
export function madeIn(code: string | null | undefined, locale = "en"): string {
  if (!code) return "";
  if (isBn(locale)) return `${bnGenitive(countryName(code, locale))} তৈরি`;
  return `${countryName(code, locale, { short: true })} made`;
}

/** "Made in Japan" / "জাপানের তৈরি" — used next to a brand name. */
export function madeInLong(code: string | null | undefined, locale = "en"): string {
  if (!code) return "";
  if (isBn(locale)) return madeIn(code, locale);
  return `Made in ${countryName(code, locale, { short: true })}`;
}

/**
 * A part's maker label: "Organ · Made in Japan", "Organ", "Taiwan made"
 * ("তাইওয়ানের তৈরি"), or "" when neither brand nor origin is known.
 */
export function makerLabel(brandName: string | null | undefined, originCode: string | null | undefined, locale = "en"): string {
  const brand = (brandName ?? "").trim();
  if (brand && originCode) return `${brand} · ${madeInLong(originCode, locale)}`;
  if (brand) return brand;
  return madeIn(originCode, locale);
}

export type PublicGrade = "genuine" | "oem";

/**
 * Grade to badge on the storefront: Genuine / OEM only. When the grade is
 * not set, a genuine (OEM-label) parts brand still reads as Genuine.
 */
export function publicGrade(grade: QualityGrade | string | null | undefined, brandIsOem: boolean | null = null): PublicGrade | null {
  if (grade === "genuine" || grade === "oem") return grade;
  if (grade === "aftermarket") return null;
  return brandIsOem ? "genuine" : null;
}

export function toQualityGrade(v: unknown): QualityGrade {
  return v === "genuine" || v === "oem" || v === "aftermarket" ? v : "";
}

/** Upper-cased ISO code, or "" when not a known code. */
export function toCountryCode(v: unknown): string {
  return typeof v === "string" && isCountryCode(v.trim()) ? v.trim().toUpperCase() : "";
}

/** Country picker options: the common ones, then every country A–Z. */
export function countryOptions(locale = "en"): { common: { code: string; name: string }[]; all: { code: string; name: string }[] } {
  const common = COMMON_ORIGINS.map((code) => ({ code, name: countryName(code, locale) }));
  const all = COUNTRY_CODES.map((code) => ({ code, name: countryName(code, locale) })).sort((a, b) =>
    a.name.localeCompare(b.name, locale),
  );
  return { common, all };
}
