import type { Metadata } from "next";
import { permanentRedirect } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { resolveLocale } from "@/i18n/params";
import { SUPPLIER_COPY } from "@/content/supplier";
import { getBootstrap } from "@/lib/api/site";
import { SheetHeader } from "@/components/catalog/SheetHeader";
import { JsonLd } from "@/components/catalog/JsonLd";
import { SupplierLead, SupplierPageBody } from "@/components/supplier/SupplierPageBody";
import { supplierJsonLd, supplierMetadata } from "@/components/supplier/seo";

type Props = { params: Promise<{ locale: string }> };

export function generateMetadata(): Metadata {
  return supplierMetadata("en");
}

/**
 * Supplier partnership (overseas manufacturers and exporters). English here,
 * Simplified Chinese at /zh-cn/supplier-partnership (app/(zh)). There is no
 * Bangla version: the proxy redirects /bn/… before it gets here.
 */
export default async function SupplierPartnershipPage({ params }: Props) {
  const locale = await resolveLocale(params);
  if (locale !== "en") permanentRedirect("/supplier-partnership");
  setRequestLocale(locale);
  const copy = SUPPLIER_COPY.en;
  const boot = await getBootstrap(locale);
  return (
    <>
      <JsonLd data={supplierJsonLd("en")} />
      <SheetHeader crumbs={[{ label: copy.home, href: "/" }, { label: copy.crumb }]} eyebrow={copy.eyebrow} title={copy.h1} lead={<SupplierLead locale="en" />} />
      <SupplierPageBody locale="en" boot={boot} />
    </>
  );
}
