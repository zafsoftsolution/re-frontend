import { SUPPLIER_COPY, type SupplierLocale } from "@/content/supplier";
import { supplierPath, supplierResult } from "@/lib/forms/supplier";
import { buttonClass } from "@/components/ui/button-styles";

/** Result of a no-JS form post (the JS form confirms in place). */
export function SupplierThanks({ locale, query, email }: { locale: SupplierLocale; query: Parameters<typeof supplierResult>[0]; email: string }) {
  const { thanks, form } = SUPPLIER_COPY[locale];
  const result = supplierResult(query);
  return (
    <div className="re-shell py-10 md:py-14">
      <div className={`max-w-2xl border-t-[3px] pt-6 ${result.ok ? "border-re-stock-in" : "border-re-red"}`}>
        <h1 className="text-[1.75rem] font-bold">{result.ok ? thanks.title : thanks.failedTitle}</h1>
        <p className="mt-3 text-re-steel-600">{result.ok ? thanks.body : form.errors[result.code]}</p>
        {result.ok ? (
          <p className="mt-3">
            {thanks.reference} <span className="re-mono font-semibold">{result.reference}</span>
          </p>
        ) : (
          <p className="mt-3">
            {form.emailInstead}{" "}
            <a href={`mailto:${email}`} className="font-semibold break-all text-re-blue hover:underline">
              {email}
            </a>
          </p>
        )}
        <a href={result.ok ? "/categories" : `${supplierPath(locale)}#supplier-inquiry`} className={buttonClass({ variant: result.ok ? "secondary" : "primary" }, "mt-6")}>
          {result.ok ? thanks.catalogue : thanks.back}
        </a>
      </div>
    </div>
  );
}
