import { expect, test, type APIRequestContext } from "@playwright/test";

/**
 * Regressions found in the December 2026 SEO audit. Runs against any
 * catalogue: URLs come from the sitemaps and the category index page.
 */
const SITE = "https://rakibenterprise-bd.com";
const local = (absolute: string) => absolute.replace(SITE, "") || "/";
const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"');

async function sitemap(request: APIRequestContext, child: string) {
  const res = await request.get(`/sitemap/${child}.xml`);
  expect(res.status(), child).toBe(200);
  return [...(await res.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => decode(m[1]));
}

async function page(request: APIRequestContext, path: string) {
  const res = await request.get(path);
  expect(res.status(), path).toBe(200);
  const html = await res.text();
  return {
    html,
    title: decode(html.match(/<title>([^<]*)<\/title>/)?.[1] ?? ""),
    description: decode(html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? ""),
    canonical: html.match(/<link rel="canonical" href="([^"]+)"/)?.[1],
    noindex: /<meta name="robots" content="[^"]*noindex/.test(html),
    h1: (html.match(/<h1[\s>]/g) ?? []).length,
    hreflang: Object.fromEntries([...html.matchAll(/hrefLang="([^"]+)" href="([^"]+)"/g)].map((m) => [m[1], m[2]])),
  };
}

test("www redirects permanently to the one canonical host, path and query kept", async ({ request }) => {
  const res = await request.get("/parts?x=1", { maxRedirects: 0, headers: { host: "www.rakibenterprise-bd.com" } });
  expect(res.status()).toBe(301);
  expect(res.headers().location).toBe(`${SITE}/parts?x=1`);
});

test("sampled sitemap pages are indexable, self-canonical, with one h1 and usable titles", async ({ request }) => {
  const samples: string[] = [];
  for (const child of ["pages", "guides", "categories", "machine-brands", "brands", "parts-0"]) samples.push(...(await sitemap(request, child)).slice(0, 4));
  const titles = new Map<string, string>();
  for (const url of samples) {
    const p = await page(request, local(url));
    expect(p.noindex, url).toBe(false);
    expect(p.canonical?.replace(/\/$/, ""), url).toBe(url.replace(/\/$/, ""));
    expect(p.h1, url).toBe(1);
    expect(p.title.length, `${url}: ${p.title}`).toBeGreaterThan(10);
    expect(p.description.length, url).toBeGreaterThan(40);
    expect(titles.get(p.title), `same title on ${url}`).toBeUndefined();
    titles.set(p.title, url);
    // English lives at /, so /en/… links were redirects on every page.
    expect(p.html, url).not.toMatch(/<a[^>]+href="\/en(\/|")/);
    // A bare "?" is a duplicate URL.
    expect(p.html, url).not.toMatch(/<a[^>]+href="[^"]*\?"/);
  }
});

test("English and Bangla versions point at each other", async ({ request }) => {
  for (const path of ["/", "/about"]) {
    const en = await page(request, path);
    const bnPath = path === "/" ? "/bn" : `/bn${path}`;
    const bn = await page(request, bnPath);
    expect(en.hreflang).toEqual(bn.hreflang);
    expect(local(en.hreflang["bn-BD"])).toBe(bnPath);
    expect(en.hreflang["en-BD"]).toBe(en.hreflang["x-default"]);
  }
});

test("part types without parts are noindex and stay out of the sitemap", async ({ request }) => {
  const listed = new Set((await sitemap(request, "categories")).map(local));
  const { html } = await page(request, "/categories");
  const all = [...new Set([...html.matchAll(/href="(\/categories\/[a-z0-9-]+)"/g)].map((m) => m[1]))];
  const empty = all.filter((p) => !listed.has(p));
  test.skip(!empty.length, "every category has parts");
  for (const path of empty.slice(0, 3)) expect((await page(request, path)).noindex, path).toBe(true);
});

test("supplier page: English and Chinese are a reciprocal pair, no Bangla copy", async ({ request }) => {
  const en = await page(request, "/supplier-partnership");
  const zh = await page(request, "/zh-cn/supplier-partnership");
  const pair = { en: `${SITE}/supplier-partnership`, "zh-Hans": `${SITE}/zh-cn/supplier-partnership`, "x-default": `${SITE}/supplier-partnership` };
  expect(en.hreflang).toEqual(pair);
  expect(zh.hreflang).toEqual(pair);
  expect(en.canonical).toBe(pair.en);
  expect(zh.canonical).toBe(pair["zh-Hans"]);
  expect(zh.html).toMatch(/<html[^>]*lang="zh-(CN|Hans)"/);
  expect(await sitemap(request, "pages")).toEqual(expect.arrayContaining([pair.en, pair["zh-Hans"]]));
  const bn = await request.get("/bn/supplier-partnership", { maxRedirects: 0 });
  expect(bn.status()).toBe(308);
  for (const path of ["/supplier-partnership/thanks", "/zh-cn/supplier-partnership/thanks"]) expect((await page(request, path)).noindex, path).toBe(true);
});

test("product data never claims a price, rating or review the page does not show", async ({ request }) => {
  for (const url of (await sitemap(request, "parts-0")).slice(0, 6)) {
    const { html } = await page(request, local(url));
    const product = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).find((b) => b["@type"] === "Product");
    expect(product, url).toBeTruthy();
    expect(product.aggregateRating, url).toBeUndefined();
    expect(product.review, url).toBeUndefined();
    expect(JSON.stringify(product), url).not.toMatch(/"price":"?0(\.0+)?"?[,}]/);
  }
});
