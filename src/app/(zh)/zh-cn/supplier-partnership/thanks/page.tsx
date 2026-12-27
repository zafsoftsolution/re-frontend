import type { Metadata } from "next";
import { getBootstrap } from "@/lib/api/site";
import { SupplierThanks } from "@/components/supplier/SupplierThanks";
import { supplierThanksMetadata } from "@/components/supplier/seo";

type Props = { searchParams: Promise<{ ref?: string | string[]; error?: string | string[] }> };

/** Landing page for the no-JS Chinese supplier form post. */
export const instant = false;

export function generateMetadata(): Metadata {
  return supplierThanksMetadata("zh-cn");
}

export default async function ZhSupplierThanksPage({ searchParams }: Props) {
  const [boot, query] = await Promise.all([getBootstrap("en"), searchParams]);
  return <SupplierThanks locale="zh-cn" query={query} email={boot.settings.contactEmail} />;
}
