/**
 * Analytics events for the public site (GA4 or Google Tag Manager, and Loyal
 * Aura Insights, see lib/insights).
 *
 * Does nothing unless <AnalyticsEvents> is mounted, which only happens when an
 * admin has set an id or Insights is on. Two rules keep it honest:
 *  - A click is not a lead. `generate_lead` is sent only after our server
 *    confirmed that the request was stored.
 *  - No personal data. Each event has its own parameter allowlist, every value
 *    is checked, and anything that looks like a phone number or an email is
 *    dropped (the event itself is still sent).
 */
import { sendToInsights } from "@/lib/insights";
import { toLatinDigits } from "@/lib/part-number";

export type AnalyticsMode = "ga4" | "gtm";
export type LeadType = "quote" | "contact" | "supplier";

export interface EventParams {
  lead_type?: LeadType;
  page_type?: string;
  locale?: string;
  product_slug?: string;
  part_number?: string;
  search_term?: string;
  /** Search hits. */
  result_count?: number;
  /** generate_lead: lines in the request. add_to_quote: units added. */
  item_count?: number;
}
type ParamName = keyof EventParams;

const PAGE = ["page_type", "locale"] as const;
const EVENTS = {
  generate_lead: [...PAGE, "lead_type", "item_count"],
  supplier_inquiry: [...PAGE],
  whatsapp_click: [...PAGE, "product_slug"],
  phone_click: [...PAGE, "product_slug"],
  add_to_quote: [...PAGE, "product_slug", "part_number", "item_count"],
  search: [...PAGE, "search_term", "result_count"],
} as const satisfies Record<string, readonly ParamName[]>;
export type EventName = keyof typeof EVENTS;

// ─── Values ──────────────────────────────────────────────────────────────────

/** Latin digits, no invisible characters, single spaces. */
const plain = (v: string) => toLatinDigits(v.normalize("NFKC")).replace(/\p{Cf}/gu, "").replace(/\s+/g, " ").trim();

/**
 * Could this text be, or contain, a phone number or an email? Any run of 10+
 * digits, or 9+ after a leading 0 or +, whatever separates them. Shorter runs
 * pass, because many real part numbers have 8 digits (229-32506).
 */
export function looksLikeContact(input: string): boolean {
  const v = plain(input);
  if (v.includes("@") || v.includes("://")) return true;
  return (v.match(/\+?\d(?:[^\p{L}\d]*\d)*/gu) ?? []).some((run) => {
    const digits = run.replace(/\D/g, "").length;
    return digits >= 10 || (digits >= 9 && /^[+0]/.test(run));
  });
}

const text = (v: unknown, max: number, shape?: RegExp) => {
  if (typeof v !== "string") return undefined;
  const s = plain(v);
  return s && s.length <= max && !looksLikeContact(s) && (!shape || shape.test(s)) ? s : undefined;
};
const count = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 1_000_000 ? v : undefined);
const oneOf = (v: unknown, values: readonly string[]) => (typeof v === "string" && values.includes(v) ? v : undefined);

const PAGE_TYPES: Record<string, string> = {
  "": "home",
  parts: "part",
  categories: "category",
  machines: "machine",
  brands: "brand",
  search: "search",
  rfq: "rfq",
  contact: "contact",
  guides: "guide",
  delivery: "delivery",
  about: "about",
  policies: "policy",
  cart: "cart",
  checkout: "checkout",
  "supplier-partnership": "supplier",
};

const CHECK: Record<ParamName, (v: unknown) => string | number | undefined> = {
  lead_type: (v) => oneOf(v, ["quote", "contact", "supplier"]),
  page_type: (v) => oneOf(v, [...Object.values(PAGE_TYPES), "other"]),
  locale: (v) => oneOf(v, ["en", "bn", "zh"]),
  product_slug: (v) => text(v, 100, /^[\p{L}\p{M}\p{N}_-]+$/u),
  part_number: (v) => text(v, 60, /^(?=.*\d)[A-Za-z0-9 ._/#+()-]+$/),
  search_term: (v) => text(v, 60)?.toLowerCase(),
  result_count: count,
  item_count: count,
};

/** The parameters `name` may carry, with unsafe or unknown ones removed. */
export function safeParams(name: EventName, params: EventParams): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const key of EVENTS[name]) {
    const value = CHECK[key](params[key]);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

// ─── Page context ────────────────────────────────────────────────────────────

function splitPath(pathname: string): { locale: string; path: string[] } {
  const path = pathname.split("/").filter(Boolean);
  const locale = path[0] === "bn" || path[0] === "zh-cn" ? path.shift()! : "en";
  return { locale: locale === "zh-cn" ? "zh" : locale, path };
}

export function pageContext(pathname: string): Pick<EventParams, "page_type" | "locale" | "product_slug"> {
  const { locale, path } = splitPath(pathname);
  const first = path[0] ?? "";
  const page_type = locale === "zh" ? "supplier" : Object.hasOwn(PAGE_TYPES, first) ? PAGE_TYPES[first] : "other";
  if (page_type !== "part" || !path[1]) return { page_type, locale };
  try {
    return { page_type, locale, product_slug: decodeURIComponent(path[1]) };
  } catch {
    return { page_type, locale };
  }
}

// ─── Sending ─────────────────────────────────────────────────────────────────

type TagWindow = Window & { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void };
type Entry = { name: EventName | "view_part"; params: Record<string, string | number>; onceKey?: string };

const SENT_KEY = "re:analytics-sent";
const MAX_PENDING = 20;
let mode: AnalyticsMode | null = null;
let pending: Entry[] = [];
/** Insights loads on its own, later than the Google tag, so it has its own wait. */
let insights: "off" | "waiting" | "ready" = "off";
let insightsPending: Entry[] = [];
const sent = new Set<string>();

/** True the first time a key is seen in this tab (survives a refresh). */
function firstTime(key: string): boolean {
  try {
    const raw: unknown = JSON.parse(window.sessionStorage.getItem(SENT_KEY) ?? "[]");
    if (Array.isArray(raw)) raw.forEach((k) => sent.add(String(k)));
  } catch {
    /* storage blocked: this page load only */
  }
  if (sent.has(key)) return false;
  sent.add(key);
  try {
    window.sessionStorage.setItem(SENT_KEY, JSON.stringify([...sent].slice(-50)));
  } catch {
    /* as above */
  }
  return true;
}

function dispatch({ name, params, onceKey }: Entry) {
  if (onceKey && !firstTime(onceKey)) return;
  const w = window as TagWindow;
  if (mode === "ga4") {
    // Defined by the init script of <GoogleAnalytics>.
    w.gtag?.("event", name, params);
    return;
  }
  // GTM remembers dataLayer values between events, so clear the ones this
  // event does not carry (else a call from /contact reports the last product).
  const blank = Object.fromEntries(Object.keys(CHECK).map((k) => [k, undefined]));
  (w.dataLayer ??= []).push({ ...blank, event: name, ...params });
}

function toInsights(entry: Entry) {
  if (insights === "ready") sendToInsights(entry.name, entry.params);
  else if (insightsPending.length < MAX_PENDING) insightsPending.push(entry);
}

/** Called by <AnalyticsEvents> when Insights is on: first `false`, then `true` once its script has loaded. */
export function enableInsights(loaded: boolean) {
  if (insights === "ready") return;
  insights = loaded ? "ready" : "waiting";
  if (!loaded) return;
  const queued = insightsPending;
  insightsPending = [];
  queued.forEach(toInsights);
}

/** A part page was opened. Insights only: GA4 and GTM already have the page view. */
export function trackPartView(slug: string, partNumber: string) {
  if (typeof window === "undefined") return;
  toInsights({ name: "view_part", params: safeParams("add_to_quote", { product_slug: slug, part_number: partNumber }) });
}

/**
 * Called by <AnalyticsEvents> once the tag's init script has run. Events from
 * components whose effects ran earlier in the same page load were held in
 * memory and go out now.
 */
export function enableAnalytics(next: AnalyticsMode) {
  mode = next;
  const queued = pending;
  pending = [];
  queued.forEach(dispatch);
}

function send(name: EventName, params: EventParams, onceKey?: string) {
  if (typeof window === "undefined") return;
  const entry = { name, params: safeParams(name, { ...pageContext(window.location.pathname), ...params }), onceKey };
  toInsights(entry);
  if (mode) dispatch(entry);
  else if (pending.length < MAX_PENDING) pending.push(entry);
}

/** Everything except leads, which must go through `trackLead`. */
export function track(name: Exclude<EventName, "generate_lead" | "supplier_inquiry">, params: EventParams = {}) {
  send(name, params);
}

/**
 * A lead our server confirmed. Call it only after a success response. Pass
 * the server's reference as `reference` when there is one: it is never sent,
 * it only stops the same request being counted twice.
 */
export function trackLead(type: LeadType, opts: { reference?: string; itemCount?: number } = {}) {
  const key = opts.reference ? `${type}:${opts.reference}` : undefined;
  send("generate_lead", { lead_type: type, item_count: opts.itemCount }, key);
  if (type === "supplier") send("supplier_inquiry", {}, key && `inquiry:${key}`);
}

// ─── Clicks and landing pages (used by <AnalyticsEvents>) ────────────────────

export function clickEvent(href: string): "whatsapp_click" | "phone_click" | null {
  if (/^tel:/i.test(href)) return "phone_click";
  if (/^(?:whatsapp:|https?:\/\/(?:wa\.me|api\.whatsapp\.com)\/)/i.test(href)) return "whatsapp_click";
  return null;
}

/** Same shape as RFQ_REFERENCE in lib/forms/forward (server-side module). */
const REFERENCE = /^RFQ-\d{4}-\d{3,8}$/;
/** Same shape as SUPPLIER_REFERENCE in lib/forms/supplier. */
const SUPPLIER_REFERENCE = /^SUP-[0-9A-F]{10}$/;

/**
 * A form sent before the page's JavaScript was ready is a normal browser post
 * that ends on /rfq/sent, /contact/thanks or /supplier-partnership/thanks. That is a lead only when the
 * browser came straight from the form (not a refresh, Back, or a shared link)
 * and the server did not report an error.
 */
export function leadFromLanding(page: {
  url: string;
  referrer: string;
  navigationType: string | undefined;
}): { type: LeadType; reference?: string } | null {
  if (page.navigationType !== "navigate" || !page.referrer) return null;
  const url = new URL(page.url);
  const from = new URL(page.referrer);
  if (from.origin !== url.origin) return null;
  const at = splitPath(url.pathname).path.join("/");
  const form = splitPath(from.pathname).path.join("/");
  if (at === "rfq/sent" && form === "rfq") {
    const reference = (url.searchParams.get("ref") ?? "").trim().toUpperCase();
    return REFERENCE.test(reference) ? { type: "quote", reference } : null;
  }
  if (at === "contact/thanks" && form === "contact") return url.searchParams.has("status") ? null : { type: "contact" };
  if (at === "supplier-partnership/thanks" && form === "supplier-partnership") {
    const reference = url.searchParams.get("ref") ?? "";
    return SUPPLIER_REFERENCE.test(reference) ? { type: "supplier", reference } : null;
  }
  return null;
}
