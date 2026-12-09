import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["en", "bn"],
  defaultLocale: "en",
  // English lives at `/…`, Bangla at `/bn/…`.
  localePrefix: "as-needed",
  // Both locales have explicit URLs: never redirect `/…` to `/bn/…` from
  // Accept-Language or the NEXT_LOCALE cookie (an English URL stays English
  // after visiting /bn, and crawlers always get the URL they asked for).
  localeDetection: false,
  // No `Link: …rel="alternate"` response header. hreflang alternates are
  // already in every page's <head> (generateMetadata) and in the sitemaps.
  // With Cache Components the header was stored with the cached `/` response
  // and re-appended on every revalidation, growing to ~100 KB until Nginx
  // Proxy Manager refused it ("upstream sent too big header" → 502).
  alternateLinks: false,
});

export type Locale = (typeof routing.locales)[number];
