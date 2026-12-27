import type { Metadata } from "next";
import { SUPPLIER_COPY, type SupplierLocale } from "@/content/supplier";
import { supplierPath } from "@/lib/forms/supplier";
import { absoluteUrl, breadcrumbList, ORG_ID, WEBSITE_ID } from "@/lib/seo/jsonld";
import { SUPPLIER_PATHS } from "@/lib/seo/sitemap";

const LANG: Record<SupplierLocale, string> = { en: "en", "zh-cn": "zh-Hans" };

/**
 * Metadata of the supplier page. The pair is en + zh-Hans (no Bangla), so it
 * can't use catalogMetadata; the hreflang set is the one in the sitemap.
 */
export function supplierMetadata(locale: SupplierLocale): Metadata {
  const { meta } = SUPPLIER_COPY[locale];
  const canonical = supplierPath(locale);
  const title = `${meta.title} | Rakib Enterprise`;
  return {
    title: { absolute: title },
    description: meta.description,
    alternates: { canonical, languages: { ...SUPPLIER_PATHS, "x-default": SUPPLIER_PATHS.en } },
    openGraph: {
      type: "website",
      siteName: "Rakib Enterprise",
      title,
      description: meta.description,
      url: canonical,
      locale: meta.ogLocale,
      alternateLocale: [SUPPLIER_COPY[locale === "en" ? "zh-cn" : "en"].meta.ogLocale],
      images: [{ url: "/opengraph-image.png", width: 1200, height: 630, alt: "Rakib Enterprise" }],
    },
    twitter: { card: "summary_large_image", title, description: meta.description },
  };
}

/** Result page of the no-JS form post: never indexed. */
export function supplierThanksMetadata(locale: SupplierLocale): Metadata {
  return { title: { absolute: `${SUPPLIER_COPY[locale].crumb} | Rakib Enterprise` }, robots: { index: false, follow: true } };
}

export function supplierJsonLd(locale: SupplierLocale): object[] {
  const copy = SUPPLIER_COPY[locale];
  const url = absoluteUrl(supplierPath(locale));
  return [
    breadcrumbList([
      { name: copy.home, url: absoluteUrl("/") },
      { name: copy.crumb, url },
    ]),
    {
      "@context": "https://schema.org",
      "@type": "ContactPage",
      "@id": url,
      url,
      name: copy.meta.title,
      description: copy.meta.description,
      inLanguage: LANG[locale],
      isPartOf: { "@id": WEBSITE_ID },
      about: { "@id": ORG_ID },
    },
  ];
}
