import type { Metadata } from "next";
import { SUPPLIER_COPY } from "@/content/supplier";
import { getBootstrap } from "@/lib/api/site";
import { JsonLd } from "@/components/catalog/JsonLd";
import { SupplierLead, SupplierPageBody } from "@/components/supplier/SupplierPageBody";
import { ZhPageHeader } from "@/components/supplier/ZhShell";
import { supplierJsonLd, supplierMetadata } from "@/components/supplier/seo";

export function generateMetadata(): Metadata {
  return supplierMetadata("zh-cn");
}

/** Simplified Chinese version of /supplier-partnership. */
export default async function ZhSupplierPartnershipPage() {
  const copy = SUPPLIER_COPY["zh-cn"];
  const boot = await getBootstrap("en");
  return (
    <>
      <JsonLd data={supplierJsonLd("zh-cn")} />
      <ZhPageHeader crumbs={[{ label: copy.home, href: "/" }, { label: copy.crumb }]} eyebrow={copy.eyebrow} title={copy.h1} lead={<SupplierLead locale="zh-cn" />} />
      <SupplierPageBody locale="zh-cn" boot={boot} />
    </>
  );
}
