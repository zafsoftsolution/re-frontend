import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/supplier-inquiry/route";
import { supplierJsonLd, supplierMetadata, supplierThanksMetadata } from "@/components/supplier/seo";
import { supplierCategories } from "@/components/supplier/SupplierPageBody";
import { BUSINESS } from "@/config/business";
import { SUPPLIER_CATEGORIES, SUPPLIER_COPY } from "@/content/supplier";
import { fieldErrors } from "@/lib/forms/schemas";
import { supplierFieldsFromDjango, supplierResult, supplierSchema } from "@/lib/forms/supplier";
import { ORG_ID } from "@/lib/seo/jsonld";
import { parseSitemapFeed, sitemapEntries } from "@/lib/seo/sitemap";

const valid = {
  company_name: "Example  Parts Co.",
  contact_name: "李伟",
  country: "China",
  supplier_type: "manufacturer",
  email: "sales@example.com",
  phone: "",
  wechat_id: "",
  company_website: "",
  product_categories: "旋梭、针板",
  message: "",
};
const REF = "SUP-0123ABCDEF";

describe("supplier schema", () => {
  const codes = (over: Record<string, string>) => {
    const r = supplierSchema.safeParse({ ...valid, ...over });
    return r.success ? {} : fieldErrors(r.error);
  };

  it("accepts a minimal inquiry and tidies whitespace", () => {
    expect(supplierSchema.parse(valid).company_name).toBe("Example Parts Co.");
  });
  it("accepts foreign phones and bare domains", () => {
    expect(codes({ phone: "+86 138 0000 0000", company_website: "example.com" })).toEqual({});
  });
  it("reports one code per field", () => {
    expect(codes({ company_name: "  ", email: "", supplier_type: "", phone: "abc", company_website: "javascript:alert(1)", product_categories: "x".repeat(501) })).toEqual({
      company_name: "required",
      email: "required",
      supplier_type: "required",
      phone: "phone_invalid",
      company_website: "website_invalid",
      product_categories: "too_long",
    });
    expect(codes({ email: "nope" })).toEqual({ email: "email_invalid" });
  });
  it("maps backend errors to form fields", () => {
    expect(supplierFieldsFromDjango({ website: ["x"], attachments: ["x"], country: ["x"], locale: ["x"], detail: ["x"] })).toEqual({
      company_website: "website_invalid",
      attachments: "file_rejected",
      country: "invalid",
    });
  });
});

describe("thanks page result", () => {
  it("claims success only for a real reference", () => {
    expect(supplierResult({ ref: REF })).toEqual({ ok: true, reference: REF });
    expect(supplierResult({})).toEqual({ ok: false, code: "failed" });
    expect(supplierResult({ ref: "<b>" })).toEqual({ ok: false, code: "failed" });
    expect(supplierResult({ ref: REF, error: "throttled" })).toEqual({ ok: false, code: "throttled" });
    expect(supplierResult({ error: "constructor" })).toEqual({ ok: false, code: "failed" });
  });
});

describe("POST /api/supplier-inquiry", () => {
  afterEach(() => vi.unstubAllGlobals());

  async function post(fields: Record<string, string>, opts: { lang?: string; json?: boolean; file?: File; headers?: Record<string, string>; backend?: Response } = {}) {
    const backend = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => opts.backend ?? Response.json({ reference: REF }, { status: 201 }));
    vi.stubGlobal("fetch", backend);
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    if (opts.file) form.append("attachments", opts.file);
    const encoded = new Response(form);
    const body = await encoded.arrayBuffer();
    const res = await POST(
      new NextRequest(`https://rakibenterprise-bd.com/api/supplier-inquiry?lang=${opts.lang ?? "en"}`, {
        method: "POST",
        body,
        headers: {
          "content-type": encoded.headers.get("content-type")!,
          "content-length": String(body.byteLength),
          host: "rakibenterprise-bd.com",
          origin: "https://rakibenterprise-bd.com",
          "x-forwarded-for": "198.51.100.1, 203.0.113.7",
          ...(opts.json === false ? { accept: "text/html" } : { accept: "application/json" }),
          ...opts.headers,
        },
      }),
    );
    return { res, backend };
  }

  it("sends the inquiry to its own backend endpoint", async () => {
    const { res, backend } = await post({ ...valid, company_website: "example.com" }, { lang: "zh-cn", file: new File(["%PDF-1.4"], "c.pdf", { type: "application/pdf" }) });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, reference: REF });
    const [url, init] = backend.mock.calls[0];
    expect(url).toMatch(/\/api\/site\/supplier-inquiries\/$/);
    const sent = init.body as FormData;
    expect(sent.get("website")).toBe("example.com");
    expect(sent.get("locale")).toBe("zh-cn");
    expect((sent.get("attachments") as File).name).toBe("c.pdf");
    const headers = init.headers as Record<string, string>;
    expect(headers["X-Forwarded-For"]).toBe("203.0.113.7");
    expect(Object.keys(headers).join().toLowerCase()).not.toContain("secret");
  });

  it("redirects a plain form post to the page's own language", async () => {
    const ok = await post(valid, { json: false, lang: "zh-cn" });
    expect(ok.res.status).toBe(303);
    expect(ok.res.headers.get("location")).toBe(`/zh-cn/supplier-partnership/thanks?ref=${REF}`);
    const bad = await post({ ...valid, email: "x" }, { json: false });
    expect(bad.res.headers.get("location")).toBe("/supplier-partnership/thanks?error=validation");
  });

  it("refuses bad requests without calling the backend", async () => {
    const cases: [Awaited<ReturnType<typeof post>>, number][] = [
      [await post(valid, { headers: { origin: "https://evil.example" } }), 403],
      [await post({ ...valid, subject_line: "spam" }), 400],
      [await post(valid, { headers: { "content-length": String(56 * 1024 * 1024) } }), 413],
      [await post({ ...valid, country: "" }), 422],
      [await post(valid, { file: new File(["MZ"], "x.exe") }), 422],
    ];
    for (const [{ res, backend }, status] of cases) {
      expect(res.status).toBe(status);
      expect((await res.json()).ok).toBe(false);
      expect(backend).not.toHaveBeenCalled();
    }
  });

  it("never reports success for a backend failure", async () => {
    const throttled = await post(valid, { backend: Response.json({ detail: "slow down" }, { status: 429 }) });
    expect(await throttled.res.json()).toEqual({ ok: false, code: "throttled" });
    const noRef = await post(valid, { backend: Response.json({}, { status: 200 }) });
    expect(noRef.res.status).toBe(502);
    const down = await post(valid, { backend: new Response("oops", { status: 500 }) });
    expect(await down.res.json()).toEqual({ ok: false, code: "unavailable" });
  });
});

describe("supplier SEO", () => {
  it("gives each version its own canonical and the same hreflang set", () => {
    const en = supplierMetadata("en");
    const zh = supplierMetadata("zh-cn");
    expect(en.alternates?.canonical).toBe("/supplier-partnership");
    expect(zh.alternates?.canonical).toBe("/zh-cn/supplier-partnership");
    expect(en.alternates?.languages).toEqual({ en: "/supplier-partnership", "zh-Hans": "/zh-cn/supplier-partnership", "x-default": "/supplier-partnership" });
    expect(zh.alternates?.languages).toEqual(en.alternates?.languages);
    expect(en.title).not.toEqual(zh.title);
    expect(en.description).not.toEqual(zh.description);
    expect(en.robots).toBeUndefined();
    expect((en.title as { absolute: string }).absolute.length).toBeLessThanOrEqual(65);
    expect(en.description!.length).toBeLessThanOrEqual(160);
    expect(supplierThanksMetadata("zh-cn").robots).toEqual({ index: false, follow: true });
  });

  it("matches the hreflang set in the sitemap", () => {
    const feed = parseSitemapFeed({ products: [], categories: [], brands: [], machine_brands: [], machine_models: [], model_categories: [] })!;
    const entries = sitemapEntries("pages", feed, { siteUrl: "https://rakibenterprise-bd.com", guides: [] })!.filter((e) => e.url.includes("supplier-partnership"));
    expect(entries).toHaveLength(2);
    for (const e of entries) {
      expect(Object.fromEntries(Object.entries(e.alternates!.languages!).map(([k, v]) => [k, new URL(v as string).pathname]))).toEqual(supplierMetadata("en").alternates?.languages);
    }
  });

  it("references the organisation in JSON-LD", () => {
    const [crumbs, page] = supplierJsonLd("zh-cn") as Record<string, unknown>[];
    expect(crumbs["@type"]).toBe("BreadcrumbList");
    expect(page).toMatchObject({ "@type": "ContactPage", inLanguage: "zh-Hans", about: { "@id": ORG_ID } });
  });
});

describe("supplier content", () => {
  it("links groups to live categories that have parts", () => {
    const cat = (slug: string, productCount: number) => ({ id: slug, slug, name: slug, image: "", description: "", productCount, isFeatured: false, parentId: "", children: [] });
    expect(supplierCategories({ live: true, categories: [cat("hooks-loopers", 0), cat("looper", 4), cat("presser-feet", 0)] })).toEqual([
      expect.objectContaining({ href: "/categories/looper" }),
      expect.objectContaining({ href: null }),
    ]);
    expect(supplierCategories({ live: false, categories: [] })).toHaveLength(SUPPLIER_CATEGORIES.length);
  });

  it("covers the search intents and stays within the verified facts", () => {
    const en = JSON.stringify(SUPPLIER_COPY.en);
    const zh = JSON.stringify(SUPPLIER_COPY["zh-cn"]);
    expect(en).toContain("industrial sewing machine parts importer in Bangladesh");
    expect(en).toContain("sewing machine spare parts distributor in Bangladesh");
    for (const phrase of ["孟加拉国工业缝纫机配件进口商", "孟加拉国缝纫机零配件经销商", "孟加拉国服装机械配件"]) expect(zh).toContain(phrase);
    expect(en + zh).not.toMatch(/sole agent|exclusive|独家|总代理/i);
    expect(en).toContain(`${BUSINESS.experienceYears}+ years`);
  });
});
