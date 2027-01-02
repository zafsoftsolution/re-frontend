import { beforeEach, describe, expect, it, vi } from "vitest";
import { clickEvent, leadFromLanding, looksLikeContact, pageContext, safeParams, type EventParams } from "@/lib/analytics";

type Analytics = typeof import("@/lib/analytics");
type Win = { location: { pathname: string }; sessionStorage: Storage; dataLayer?: Record<string, unknown>[]; gtag?: ReturnType<typeof vi.fn> };

function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as unknown as Storage;
}

/** A page load: new module state and window, same tab storage. */
async function load(pathname: string, storage = fakeStorage()): Promise<{ a: Analytics; w: Win }> {
  vi.resetModules();
  const w: Win = { location: { pathname }, sessionStorage: storage };
  vi.stubGlobal("window", w);
  return { a: await import("@/lib/analytics"), w };
}

beforeEach(() => vi.unstubAllGlobals());

describe("personal data", () => {
  it.each(["01711-123456", "+880 1711 123456", "০১৭১১১২৩৪৫৬", "call 01711 123 456 please", "02-91234567", "+86 138 0013 8000", "01711\u200b123456", "buyer@example.com", "0 1 7 1 1 1 2 3 4 5 6"])(
    "recognises %s",
    (v) => {
      expect(looksLikeContact(v)).toBe(true);
      expect(safeParams("search", { search_term: v, result_count: 0 })).toEqual({ result_count: 0 });
      expect(safeParams("add_to_quote", { part_number: v, product_slug: v })).toEqual({});
    },
  );

  it.each(["B1109-552-H00", "229-32506", "40023632", "DBx1 90/14", "juki ddl-8700 hook", "ববিন কেস"])("keeps %s", (v) => {
    expect(safeParams("search", { search_term: v })).toEqual({ search_term: v.toLowerCase() });
  });

  it("drops parameters that are not on the event's allowlist", () => {
    const extra = { name: "Rahim", phone: "x", email: "x", message: "x", product_slug: "hook", search_term: "hook", lead_type: "quote" } as EventParams;
    expect(safeParams("generate_lead", extra)).toEqual({ lead_type: "quote" });
    expect(safeParams("whatsapp_click", extra)).toEqual({ product_slug: "hook" });
  });

  it("drops long text, bad counts and unknown values", () => {
    expect(safeParams("search", { search_term: "a".repeat(61), result_count: -1 })).toEqual({});
    expect(safeParams("generate_lead", { lead_type: "Rahim" as never, page_type: "Rahim", locale: "Rahim", item_count: 1.5 })).toEqual({});
  });
});

describe("page context", () => {
  it("reads page type, language and product from the path", () => {
    expect(pageContext("/")).toEqual({ page_type: "home", locale: "en" });
    expect(pageContext("/bn")).toEqual({ page_type: "home", locale: "bn" });
    expect(pageContext("/bn/parts/rotary-hook")).toEqual({ page_type: "part", locale: "bn", product_slug: "rotary-hook" });
    expect(pageContext("/constructor")).toEqual({ page_type: "other", locale: "en" });
    expect(pageContext("/parts/%E0%A4%A")).toEqual({ page_type: "part", locale: "en" });
  });
});

describe("sending", () => {
  it("touches nothing when analytics is off", async () => {
    const { a, w } = await load("/rfq");
    const setItem = vi.spyOn(w.sessionStorage, "setItem");
    a.track("whatsapp_click");
    a.trackLead("quote", { reference: "RFQ-2026-0001" });
    expect(w.dataLayer).toBeUndefined();
    expect(setItem).not.toHaveBeenCalled();
  });

  it("does nothing on the server", () => {
    expect(typeof window).toBe("undefined");
    return import("@/lib/analytics").then((a) => expect(() => a.track("phone_click")).not.toThrow());
  });

  it("uses gtag for GA4, including events from before it was ready", async () => {
    const { a, w } = await load("/search");
    a.track("search", { search_term: "B1109", result_count: 2 });
    w.gtag = vi.fn();
    a.enableAnalytics("ga4");
    expect(w.gtag.mock.calls).toEqual([["event", "search", { page_type: "search", locale: "en", search_term: "b1109", result_count: 2 }]]);
    expect(w.dataLayer).toBeUndefined();
  });

  it("pushes to the dataLayer for GTM and clears values of earlier events", async () => {
    const { a, w } = await load("/parts/rotary-hook");
    a.enableAnalytics("gtm");
    a.track("whatsapp_click");
    w.location.pathname = "/contact";
    a.track("phone_click");
    expect(w.dataLayer![0]).toMatchObject({ event: "whatsapp_click", product_slug: "rotary-hook" });
    expect(w.dataLayer![1]).toMatchObject({ event: "phone_click", page_type: "contact" });
    expect(Object.hasOwn(w.dataLayer![1], "product_slug")).toBe(true);
    expect(w.dataLayer![1].product_slug).toBeUndefined();
  });

  it("counts one request once, also after a refresh, and never sends the reference", async () => {
    const storage = fakeStorage();
    const first = await load("/rfq", storage);
    first.a.enableAnalytics("gtm");
    first.a.trackLead("quote", { reference: "RFQ-2026-0001", itemCount: 3 });
    first.a.trackLead("quote", { reference: "RFQ-2026-0001" });
    first.a.trackLead("quote", { reference: "RFQ-2026-0002" });
    expect(first.w.dataLayer).toHaveLength(2);
    expect(first.w.dataLayer![0]).toMatchObject({ event: "generate_lead", lead_type: "quote", item_count: 3 });
    expect(JSON.stringify(first.w.dataLayer)).not.toContain("RFQ-");

    const second = await load("/rfq/sent", storage);
    second.a.enableAnalytics("gtm");
    second.a.trackLead("quote", { reference: "RFQ-2026-0001" });
    expect(second.w.dataLayer).toBeUndefined();
  });

  it("sends both events for a confirmed supplier inquiry", async () => {
    const { a, w } = await load("/supplier-partnership");
    a.enableAnalytics("gtm");
    a.trackLead("supplier", { reference: "x1" });
    a.trackLead("supplier", { reference: "x1" });
    expect(w.dataLayer!.map((e) => e.event)).toEqual(["generate_lead", "supplier_inquiry"]);
  });
});

describe("Loyal Aura Insights", () => {
  const ecommerce = () => ({ productViewed: vi.fn(), cartItemAdded: vi.fn(), searchPerformed: vi.fn() });

  it("holds events until the script has loaded, and sends only names it accepts", async () => {
    const { a, w } = await load("/search");
    const e = ecommerce();
    a.trackPartView("rotary-hook", "B1109");
    a.enableInsights(false);
    a.track("search", { search_term: "B1109", result_count: 2 });
    a.track("whatsapp_click");
    a.trackLead("quote", { reference: "RFQ-2026-0001" });
    Object.assign(w, { LoyalAuraInsights: { ecommerce: e } });
    a.enableInsights(true);
    a.track("add_to_quote", { product_slug: "rotary-hook", part_number: "B1109", item_count: 3 });
    a.track("add_to_quote", { item_count: 1 });
    expect(e.productViewed.mock.calls).toEqual([[{ product_id: "rotary-hook", sku: "B1109" }]]);
    expect(e.searchPerformed.mock.calls).toEqual([[{ query: "b1109", results_count: 2 }]]);
    expect(e.cartItemAdded.mock.calls).toEqual([[{ product_id: "rotary-hook", sku: "B1109", quantity: 3 }]]);
    expect(w.dataLayer).toBeUndefined();
  });

  it("never passes on a search that looks like a phone number", async () => {
    const { a, w } = await load("/search");
    const e = ecommerce();
    Object.assign(w, { LoyalAuraInsights: { ecommerce: e } });
    a.enableInsights(true);
    a.track("search", { search_term: "01711-123456", result_count: 0 });
    expect(e.searchPerformed).not.toHaveBeenCalled();
  });

  it("loads only in a build for the live site", async () => {
    const { insightsEnabled } = await import("@/lib/insights");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_DJANGO_BACKEND", "http://127.0.0.1:8020");
    expect(insightsEnabled()).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_DJANGO_BACKEND", "https://api.rakibenterprise-bd.com/");
    expect(insightsEnabled()).toBe(true);
    vi.unstubAllEnvs();
  });
});

describe("clicks", () => {
  it("knows phone and WhatsApp links", () => {
    expect(clickEvent("tel:+8801711123456")).toBe("phone_click");
    expect(clickEvent("https://wa.me/8801711123456?text=x")).toBe("whatsapp_click");
    expect(clickEvent("https://example.com/?u=https://wa.me/1")).toBeNull();
    expect(clickEvent("/contact")).toBeNull();
  });
});

describe("lead landing pages", () => {
  const o = "https://rakibenterprise-bd.com";
  const at = (path: string, from: string, navigationType = "navigate") => leadFromLanding({ url: o + path, referrer: from && (from.startsWith("http") ? from : o + from), navigationType });

  it("accepts a page reached straight from the form", () => {
    expect(at("/rfq/sent?ref=RFQ-2026-0001", "/rfq")).toEqual({ type: "quote", reference: "RFQ-2026-0001" });
    expect(at("/bn/contact/thanks", "/bn/contact")).toEqual({ type: "contact" });
  });

  it("counts supplier inquiries on both language versions, only with a reference", () => {
    const lead = { type: "supplier", reference: "SUP-0123ABCDEF" };
    for (const page of ["/supplier-partnership", "/zh-cn/supplier-partnership"]) {
      expect(at(`${page}/thanks?ref=SUP-0123ABCDEF`, page)).toEqual(lead);
      expect(at(`${page}/thanks?ref=SUP-0123ABCDEF`, page, "reload")).toBeNull();
      expect(at(`${page}/thanks?error=throttled`, page)).toBeNull();
      expect(at(`${page}/thanks`, page)).toBeNull();
    }
    expect(pageContext("/zh-cn/supplier-partnership")).toEqual({ page_type: "supplier", locale: "zh" });
  });

  it("ignores errors, refreshes, Back, shared links and other pages", () => {
    expect(at("/rfq/sent?error=throttled", "/rfq")).toBeNull();
    expect(at("/rfq/sent?ref=nope", "/rfq")).toBeNull();
    expect(at("/contact/thanks?status=error", "/contact")).toBeNull();
    expect(at("/contact/thanks", "/contact", "reload")).toBeNull();
    expect(at("/contact/thanks", "/contact", "back_forward")).toBeNull();
    expect(at("/contact/thanks", "")).toBeNull();
    expect(at("/contact/thanks", "https://other.example/contact")).toBeNull();
    expect(at("/rfq", "/")).toBeNull();
  });
});
