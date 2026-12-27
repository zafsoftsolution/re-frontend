import Link from "next/link";
import { useTranslations } from "next-intl";

/** Footer link to the supplier page. next/link rather than the locale-aware
 *  one: the page has no Bangla version, so /bn pages link to the English URL. */
export function SupplierFooterLink({ className }: { className?: string }) {
  const t = useTranslations("supplier");
  return (
    <Link href="/supplier-partnership" hrefLang="en" className={className}>
      {t("footerCta")}
    </Link>
  );
}
