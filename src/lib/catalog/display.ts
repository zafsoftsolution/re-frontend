/**
 * Catalogue display names. Listings are typed quickly on the shop floor
 * ("F/L YAMATO M/C PRESSURE FOOT SPRING."), and those strings are the H1,
 * <title>, alt text and JSON-LD name. This turns them into readable names
 * WITHOUT adding facts: it fixes case, spacing, trade shorthand and known
 * misspellings, and leaves anything it doesn't recognise alone.
 *
 * Applied in lib/api/mappers.ts, so new products get it automatically. The
 * database is not changed; a clean name passes through untouched.
 * Pure — unit-tested in tests/unit/display.test.ts.
 */

type L10n = { en: string; bn: string };

/** Unambiguous shorthand and misspellings seen in the catalogue. */
const FIXES: [RegExp, string][] = [
  [/_/g, " "],
  [/\bF\/L\b/gi, "Flatlock"],
  [/\bO\/L\b/gi, "Overlock"],
  [/\bM\/C\b/gi, "Machine"],
  [/\bC\/B\b/gi, "Cylinder Bed"],
  [/\bF\/B\b/gi, "Flat Bed"],
  [/\b(?:FLAT|FLAL) ?LOCK?\b/gi, "Flatlock"],
  [/\bOVER ?LOCK?\b/gi, "Overlock"],
  [/\bFLAT SEMMER\b/gi, "Flat Seamer"],
  [/\bMACHINEF-SET\b/gi, "Machine F-Set"],
  [/\b(?:MACHIINE|MACHIEN|MAHCINE|MAACHINE)\b/gi, "Machine"],
  [/\bYAMTAO\b/gi, "Yamato"],
  [/\bSPACIAL\b/gi, "Special"],
  [/\bLOOEPRTHREAD\b/gi, "Looper Thread"],
  [/\bLOPER\b/gi, "Looper"],
  [/\bGUAGE\b/gi, "Gauge"],
  [/\bWE?AST BA?R?ND\b/gi, "Waistband"],
  [/\bUVIVERSAL\b/gi, "Universal"],
  [/\bSUPERME\b/gi, "Supreme"],
  [/\bPNUMATIC\b/gi, "Pneumatic"],
  [/\bSPAIR\b/gi, "Spare"],
  [/\bS[EI]LICON BELT\b/gi, "Silicone Belt"],
  [/\bPRESSURE (FOOT|FEET)\b/gi, "Presser $1"],
  [/\bOIL CIL\b/gi, "Oil Seal"],
  [/\bFORONT\b/gi, "Front"],
  [/\bCONNECTIGN\b/gi, "Connecting"],
  [/\bASSY\b/gi, "Assembly"],
  [/\bTAP BINDING\b/gi, "Tape Binding"],
  [/\bGMS CUTTING\b/gi, "GSM Cutting"],
  [/\bUSE FORE\b/gi, "Use for"],
  [/(\d) ?MM\b/gi, "$1mm"],
  [/(\d)\s*[*xX]\s*(?=\d)/g, "$1×"],
];

/** Written as-is whatever the surrounding case. */
const ACRONYMS = new Set(["GSM", "NPN", "PNP", "HTD", "LED", "PCB", "UT", "VB", "XL", "RP", "MD", "VT", "NB", "USA", "OEM", "MEISDA"]);
const SMALL = new Set(["and", "of", "for", "with", "to", "by", "in"]);
const MACHINE_BRANDS = ["Juki", "Brother", "Jack", "Yamato", "Pegasus", "Siruba", "Kansai Special", "Kansai", "Typical", "Union Special", "Zoje", "SunStar", "Gemsy", "Hikari"];

const letters = (v: string) => v.replace(/[^A-Za-z]/g, "");

/** Typed in capitals: ≥ 60 % of the letters are upper-case. */
export function isShouting(v: string): boolean {
  const l = letters(v);
  return l.length >= 4 && l.replace(/[^A-Z]/g, "").length / l.length >= 0.6;
}

function titleCase(v: string): string {
  return v
    .split(" ")
    .map((w, i, all) => {
      const bare = w.replace(/[^A-Za-z]/g, "");
      // Codes (490-5M, W-200, CO2) keep the way they are printed.
      // "NPN NO" = normally open.
      if (bare === "NO" && /^(?:NPN|PNP)$/.test(all[i - 1] ?? "")) return w;
      if (!bare || /\d/.test(w) || ACRONYMS.has(bare.toUpperCase())) return w;
      if (i > 0 && SMALL.has(w.toLowerCase())) return w.toLowerCase();
      return w.toLowerCase().replace(/(^|[-/(&,])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
    })
    .join(" ");
}

const escapeRe = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "4TH gauge set": the thread count of the machine. */
const NTH_THREAD = /\b([3-6])TH(?= (?:Machine |Gauge|Needle|Feed))/gi;

/** Fix shorthand, spelling, spacing and case. Empty in → empty out. */
export function cleanText(raw: string): string {
  if (!raw || !/[A-Za-z]/.test(raw)) return raw;
  let v = raw.replace(/\s+/g, " ").trim();
  const shout = isShouting(v);
  for (const [re, to] of FIXES) {
    v = v.replace(re, (...m: string[]) => {
      const fixed = to.replace("$1", m[1] ?? "");
      // Mid-sentence words keep their case ("for Yamato overlock machines").
      return /^[a-z ]+$/.test(m[0]) ? fixed.toLowerCase() : fixed;
    });
  }
  v = v
    .replace(/([A-Za-z)])\.(?=\d)/g, "$1 ") // "PLATE.4.0M"
    .replace(/\s+([.,])/g, "$1")
    .replace(/([a-z)]{2}|[A-Z]{2})\.(?=[A-Za-z])/g, "$1. ") // "SPRING.PART NO"
    .replace(/,(?=[A-Za-z])/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
  return (shout ? titleCase(v) : v).replace(NTH_THREAD, "$1-Thread");
}

/**
 * Readable part name. The part number is shown next to the name everywhere,
 * so a copy of it inside the name is dropped (unless nothing else is left).
 */
export function cleanPartName(raw: string, partNumber = ""): string {
  if (!raw || !/[A-Za-z]/.test(raw)) return raw;
  let v = raw.replace(/\s+/g, " ").trim();
  // "… NEEDLE PLATE. 4.8M  PART NO: 3108133. MODEL: …" — both have own fields.
  v = v.replace(/[\s(.]*\bpart no\b.*$/i, "");
  if (partNumber && !isSizeList(partNumber)) {
    const loose = partNumber.replace(/[^A-Za-z0-9]/g, "").split("").map(escapeRe).join("[\\s-]?");
    const without = v
      .replace(new RegExp(`(^|\\s)${loose}(?=\\s|$)`, "i"), " ")
      .replace(/\s+/g, " ")
      .replace(/^[\s\-–.,]+/, "")
      .trim();
    if (letters(without).length >= 4) v = without;
  }
  v = cleanText(v).replace(/(\D)\. /g, "$1 ").replace(/[\s.,]+$/, "");

  // "Flatlock Yamato Machine Upper Knife" → "Yamato Flatlock Upper Knife":
  // we sell the part, not the machine, and buyers search brand first.
  const brand = MACHINE_BRANDS.find((b) => new RegExp(`\\b${b}\\b`, "i").test(v));
  if (brand) {
    v = v.replace(new RegExp(`\\b${brand}\\b`, "i"), brand);
    v = v.replace(new RegExp(`^((?:(?:Flatlock|Overlock|Flat Seamer|Cylinder Bed|Flat Bed|VT|[3-6]-Thread),? ?)+)${brand} `), `${brand} $1`);
    v = v.replace(/\b(Flatlock|Overlock|Flat Seamer|Cylinder Bed|Flat Bed|VT|Cutter|[3-6]-Thread) Machine (?=\S)/g, "$1 ");
    v = v.replace(new RegExp(`\\b${brand} Machine (?=\\S+ \\S)`), `${brand} `);
  }
  return v.replace(/,(?= Cylinder Bed)/g, "").replace(/\s+/g, " ").trim();
}

/** "3MM,5MM", "1/4,1/2", "350*38.1*2.8mm" typed in the part-number field:
 *  sizes, not a manufacturer part number (never sent to search engines as an MPN). */
export function isSizeList(v: string): boolean {
  const s = v.trim();
  if (!s) return false;
  const onlySizes = /^(?:[\d\s.,/*x×"()=-]|mm|cm)+$/i.test(s);
  return onlySizes && (/mm|cm|"/i.test(s) || /^\d{1,2}\/\d{1,2}(?!\d)/.test(s));
}

/** The individual numbers in a part-number field ("2109201/6209201" → 2). */
export function partNumbers(field: string): string[] {
  const s = field.trim().replace(/=.*$/, ""); // "384-3M=10MM": number = width
  if (!s || isSizeList(s)) return [];
  const bits = s.split("/").map((x) => x.trim());
  return bits.length > 1 && bits.every((b) => b.length >= 5) ? bits : [s];
}

/** Name + number, as people search for it: "Yamato Flatlock Upper Knife Guide 3100507". */
export function partHeading(p: { name: string; partNumber: string }): string {
  const nums = partNumbers(p.partNumber);
  const shown = nums.length > 2 ? nums.slice(0, 1) : nums;
  const n = shown.join(" / ");
  const has = n && p.name.toLowerCase().replace(/[^a-z0-9]/g, "").includes(n.toLowerCase().replace(/[^a-z0-9]/g, ""));
  return n && !has ? `${p.name} ${n}` : p.name;
}

type Listed = { slug: string; name: string; partNumber: string; brandName: string; sku: string };

/** Listings that share this part's number (other size, maker or use). */
export function sameNumber<T extends Listed>(part: Listed, pool: T[]): T[] {
  const nums = new Set(partNumbers(part.partNumber));
  return nums.size ? pool.filter((p) => p.slug !== part.slug && partNumbers(p.partNumber).some((n) => nums.has(n))) : [];
}

/** partHeading, plus the maker or our SKU when another listing has the very
 *  same heading — two pages must not share a title. */
export function uniqueHeading(part: Listed, pool: Listed[]): string {
  const h = partHeading(part);
  const twins = pool.filter((p) => p.slug !== part.slug && partHeading(p) === h);
  if (!twins.length) return h;
  if (part.brandName && !twins.some((p) => p.brandName === part.brandName)) return `${h} (${part.brandName})`;
  return part.sku ? `${h} (${part.sku})` : h;
}

/** "YAMATO AZ7600G" listed under Yamato → "AZ7600G". */
export function cleanModelName(name: string, brandName: string): string {
  const rest = brandName && name.toLowerCase().startsWith(`${brandName.toLowerCase()} `) ? name.slice(brandName.length).trim() : name;
  return rest || name;
}

/**
 * Category names to show while the stored one is still the raw shop-floor
 * entry. Keyed by slug AND the raw name: as soon as someone edits the name
 * in the admin, the admin's version is used. Slugs (URLs) never change.
 */
const CATEGORY_NAMES: Record<string, { raw: string } & L10n> = {
  "all-item-bar-bush": { raw: "ALL ITEM BAR BUSH.", en: "Bar Bushes", bn: "বার বুশ" },
  "all-item-block": { raw: "ALL ITEM BLOCK", en: "Blocks", bn: "ব্লক" },
  "all-item-folder": { raw: "All Item Folder", en: "Folders", bn: "ফোল্ডার" },
  "connecting-rod": { raw: "Connecting Rod", en: "Connecting Rods", bn: "কানেক্টিং রড" },
  "electrical-electronics": { raw: "Electrical & Electronics", en: "Electrical & Electronics", bn: "ইলেকট্রিক্যাল ও ইলেকট্রনিক্স" },
  "gauge-set": { raw: "Gauge Set", en: "Gauge Sets", bn: "গেজ সেট" },
  "guide-guder-thread-guide-link": { raw: "GUIDE,GUDER, THREAD GUIDE,LINK", en: "Thread Guides, Needle Guards & Links", bn: "থ্রেড গাইড, নিডল গার্ড ও লিংক" },
  holder: { raw: "HOLDER", en: "Holders", bn: "হোল্ডার" },
  knife: { raw: "Knife", en: "Knives", bn: "নাইফ (ছুরি)" },
  "laser-machine-parts": { raw: "Laser Machine Parts", en: "Laser Machine Parts", bn: "লেজার মেশিনের পার্টস" },
  looper: { raw: "LOOPER", en: "Loopers", bn: "লুপার" },
  "motor-switch": { raw: "Motor Switch", en: "Motor Switches", bn: "মোটর সুইচ" },
  "oil-seal": { raw: "Oil Seal", en: "Oil Seals", bn: "অয়েল সিল" },
  "putty-screw-oil-seal-o-ring-washer": { raw: "PUTTY, SCREW, OIL SEAL, O RING, WASHER", en: "Putty, Screws, O-Rings & Washers", bn: "পাটি, স্ক্রু, ও-রিং ও ওয়াশার" },
  rollar: { raw: "Roller", en: "Rollers", bn: "রোলার" },
  "sewing-machine-parts": { raw: "Sewing Machine Parts", en: "Bushings, Holders & Other Machine Parts", bn: "বুশ, হোল্ডার ও মেশিনের অন্যান্য পার্টস" },
  "suction-pipe-oil-tube": { raw: "SUCTION, PIPE & OIL TUBE", en: "Suction Pipes & Oil Tubes", bn: "সাকশন পাইপ ও অয়েল টিউব" },
  "templet-machine-parts": { raw: "Templet Machine Parts", en: "Template Machine Parts", bn: "টেমপ্লেট মেশিনের পার্টস" },
  "thread-trimmer-device-ut": { raw: "THREAD TRIMMER DEVICE (UT)", en: "Thread Trimmer Devices (UT)", bn: "থ্রেড ট্রিমার ডিভাইস (UT)" },
  "timing-belt": { raw: "TIMING BELT", en: "Timing Belts", bn: "টাইমিং বেল্ট" },
  wiper: { raw: "WIPER", en: "Wipers", bn: "ওয়াইপার" },
};

const isBn = (locale: string) => locale.toLowerCase().startsWith("bn");

export function categoryName(slug: string, raw: string, locale = "en"): string {
  const known = CATEGORY_NAMES[slug];
  if (known && raw.trim() === known.raw) return isBn(locale) ? known.bn : known.en;
  if (raw === slug) return titleCase(raw.replace(/-/g, " ")); // slug typed as the name
  return isShouting(raw) ? cleanText(raw).replace(/\.$/, "") : raw;
}

/** Parts brands stored as an origin ("JAPAN", "Taiwan", "ORIGINAL"): not a
 *  manufacturer, so never published as schema.org Brand. */
const NOT_A_MAKER = new Set(["japan", "korea", "koria", "taiwan", "usa", "china", "chian", "germany", "original"]);
export const isMakerBrand = (name: string) => Boolean(name.trim()) && !NOT_A_MAKER.has(name.trim().toLowerCase());

export function partsBrandName(raw: string): string {
  const v = raw.trim();
  if (v === "KORIA") return "Korea";
  // "CHIAN" is probably China, but that is for the owner to confirm: shown as stored.
  return NOT_A_MAKER.has(v.toLowerCase()) && v !== "USA" && v !== "CHIAN" ? titleCase(v) : v;
}

/** An admin SEO title worth using: not keyword-stuffed capitals, and short
 *  enough to show in results. Otherwise the generated title is better. */
export const usableSeoTitle = (v: string) => (v && v.length <= 80 && !isShouting(v) ? v : "");

/** Admin SEO description / short description that is a real sentence. */
export const usableSeoDescription = (v: string) => (v.trim().length >= 50 && !isShouting(v) ? v.trim() : "");
