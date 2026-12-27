import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { resolveLocale } from "@/i18n/params";
import { getBootstrap } from "@/lib/api/site";
import { SupplierThanks } from "@/components/supplier/SupplierThanks";
import { supplierThanksMetadata } from "@/components/supplier/seo";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ ref?: string | string[]; error?: string | string[] }> };

/** Landing page for the no-JS supplier form post (the JS form confirms in place). */
export const instant = false;

export function generateMetadata(): Metadata {
  return supplierThanksMetadata("en");
}

export default async function SupplierThanksPage({ params, searchParams }: Props) {
  const locale = await resolveLocale(params);
  setRequestLocale(locale);
  const [boot, query] = await Promise.all([getBootstrap("en"), searchParams]);
  return <SupplierThanks locale="en" query={query} email={boot.settings.contactEmail} />;
}
