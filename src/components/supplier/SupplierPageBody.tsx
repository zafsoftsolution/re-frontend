import type { ReactNode } from "react";
import { BUSINESS } from "@/config/business";
import { SUPPLIER_CATEGORIES, SUPPLIER_COPY, type SupplierLocale } from "@/content/supplier";
import type { SiteBootstrap } from "@/lib/api/types";
import { telHref } from "@/lib/format";
import { SUPPLIER_HONEYPOT, SUPPLIER_TYPES } from "@/lib/forms/supplier";
import { RFQ_ACCEPT, RFQ_FILE_EXTENSIONS, RFQ_MAX_FILE_BYTES, RFQ_MAX_FILES } from "@/lib/forms/schemas";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { buttonClass } from "@/components/ui/button-styles";
import { SupplierForm } from "./SupplierForm";

/** Lead paragraphs, jump link and language switch: the header's `lead` slot. */
export function SupplierLead({ locale }: { locale: SupplierLocale }) {
  const copy = SUPPLIER_COPY[locale];
  const other = copy.otherLanguage;
  return (
    <>
      {copy.lead.map((p) => (
        <p key={p} className="mt-3 first:mt-0">
          {p}
        </p>
      ))}
      <p className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
        <a href="#supplier-inquiry" className={buttonClass({ variant: "primary" })}>
          {copy.toForm}
        </a>
        {/* Plain link: the two versions have different root layouts. */}
        <a href={other.href} hrefLang={other.hrefLang} lang={other.lang} className="inline-flex min-h-11 items-center font-semibold text-re-blue hover:underline">
          {other.label}
        </a>
      </p>
    </>
  );
}

/**
 * Which part groups to show, and where each links. With a live catalogue a
 * group needs at least one of its categories to exist, and links to the first
 * one that has parts; without it, every group shows as plain text.
 */
export function supplierCategories(boot: Pick<SiteBootstrap, "categories" | "live">): { en: string; zh: string; href: string | null }[] {
  const counts = new Map<string, number>();
  for (const c of boot.categories) {
    counts.set(c.slug, c.productCount);
    for (const child of c.children) if (!counts.has(child.slug)) counts.set(child.slug, 0);
  }
  const usable = boot.live && counts.size > 0;
  return SUPPLIER_CATEGORIES.filter((g) => !usable || g.slugs.some((s) => counts.has(s))).map(({ slugs, en, zh }) => {
    const slug = slugs.find((s) => (counts.get(s) ?? 0) > 0);
    return { en, zh, href: slug ? `/categories/${slug}` : null };
  });
}

function Definitions({ items }: { items: { title: string; body: string }[] }) {
  return (
    <dl className="mt-5 grid gap-x-8 border-t border-re-steel-200 sm:grid-cols-2">
      {items.map((it) => (
        <div key={it.title} className="border-b border-re-steel-200 py-4">
          <dt className="font-semibold text-re-ink">{it.title}</dt>
          <dd className="mt-1 text-[0.9375rem] text-re-steel-600">{it.body}</dd>
        </div>
      ))}
    </dl>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5 border-b border-re-steel-200 py-2.5 last:border-b-0">
      <dt className="text-[0.8125rem] text-re-steel-600">{label}</dt>
      <dd className="[overflow-wrap:anywhere] text-re-ink">{children}</dd>
    </div>
  );
}

const lead = "mt-2 max-w-2xl text-re-steel-600";

/** Everything below the page header, for both languages. Addresses stay in
 *  English on the Chinese page: they are what a courier needs. */
export function SupplierPageBody({ locale, boot }: { locale: SupplierLocale; boot: SiteBootstrap }) {
  const copy = SUPPLIER_COPY[locale];
  const { facts } = copy.about;
  const s = boot.settings;
  const tel = telHref(s.contactPhone);
  const tel2 = telHref(s.contactPhoneSecondary ?? "");

  return (
    <div className="re-shell space-y-12 py-8 md:space-y-16 md:py-12">
      <section aria-labelledby="supplier-about" className="grid gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div>
          <SectionHeader id="supplier-about" title={copy.about.title} />
          {copy.about.paragraphs.map((p) => (
            <p key={p} className="mt-4 max-w-[68ch]">
              {p}
            </p>
          ))}
        </div>
        <dl className="self-start border border-re-steel-200 px-4 py-1.5 text-[0.9375rem]">
          <Fact label={facts.type}>{facts.typeValue}</Fact>
          <Fact label={facts.experience}>{facts.experienceValue}</Fact>
          <Fact label={facts.licence}>
            <span className="re-mono">{BUSINESS.tradeLicence.number}</span> ({facts.authority})
          </Fact>
          <Fact label={facts.bin}>
            <span className="re-mono">{BUSINESS.vatBin}</span>
          </Fact>
          <Fact label={facts.sales}>
            <address lang="en" className="not-italic">{s.businessAddress}</address>
          </Fact>
          <Fact label={facts.office}>
            <address lang="en" className="not-italic">{BUSINESS.corporateOffice.address.en}</address>
          </Fact>
        </dl>
      </section>

      <section aria-labelledby="supplier-categories">
        <SectionHeader id="supplier-categories" title={copy.categories.title} />
        <p className={lead}>{copy.categories.lead}</p>
        <ul className="mt-5 grid gap-px border border-re-steel-200 bg-re-steel-200 sm:grid-cols-2 lg:grid-cols-3">
          {supplierCategories(boot).map((c) => {
            const label = locale === "zh-cn" ? c.zh : c.en;
            return (
              <li key={c.en} className="flex min-h-12 items-center bg-re-paper px-4 py-2">
                {c.href ? (
                  <a href={c.href} hrefLang={locale === "zh-cn" ? "en" : undefined} className="font-semibold text-re-blue hover:underline">
                    {label}
                  </a>
                ) : (
                  <span className="font-semibold">{label}</span>
                )}
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-[0.9375rem] text-re-steel-600">{copy.categories.note}</p>
      </section>

      <section aria-labelledby="supplier-interests">
        <SectionHeader id="supplier-interests" title={copy.interests.title} />
        <p className={lead}>{copy.interests.lead}</p>
        <Definitions items={copy.interests.items} />
      </section>

      <section aria-labelledby="supplier-send">
        <SectionHeader id="supplier-send" title={copy.send.title} />
        <p className={lead}>{copy.send.lead}</p>
        <Definitions items={copy.send.items} />
      </section>

      <div className="grid gap-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <section id="supplier-inquiry" aria-labelledby="supplier-form-title" className="min-w-0 scroll-mt-16">
          <SectionHeader id="supplier-form-title" title={copy.form.title} />
          <p className={`${lead} mb-6`}>{copy.form.lead}</p>
          <SupplierForm
            locale={locale}
            copy={copy.form}
            thanks={copy.thanks}
            email={s.contactEmail}
            types={SUPPLIER_TYPES}
            honeypot={SUPPLIER_HONEYPOT}
            files={{ accept: RFQ_ACCEPT, extensions: RFQ_FILE_EXTENSIONS, max: RFQ_MAX_FILES, maxBytes: RFQ_MAX_FILE_BYTES }}
          />
        </section>

        <div className="min-w-0 space-y-12">
          <section aria-labelledby="supplier-review">
            <SectionHeader id="supplier-review" title={copy.review.title} />
            <ol className="mt-4 list-decimal space-y-2 pl-5">
              {copy.review.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <p className="mt-4 text-[0.9375rem] text-re-steel-600">{copy.review.note}</p>
          </section>

          <section aria-labelledby="supplier-contact">
            <SectionHeader id="supplier-contact" title={copy.contact.title} />
            <p className="mt-2 text-re-steel-600">{copy.contact.lead}</p>
            <dl className="mt-4 border border-re-steel-200 px-4 py-1.5">
              <Fact label={copy.contact.email}>
                <a href={`mailto:${s.contactEmail}`} className="inline-flex min-h-11 items-center font-semibold text-re-blue hover:underline">
                  {s.contactEmail}
                </a>
              </Fact>
              {tel && (
                <Fact label={copy.contact.mobile}>
                  <a href={tel} className="re-mono inline-flex min-h-11 items-center font-semibold hover:text-re-blue">
                    {s.contactPhone}
                  </a>
                </Fact>
              )}
              {tel2 && (
                <Fact label={copy.contact.landline}>
                  <a href={tel2} className="re-mono inline-flex min-h-11 items-center font-semibold hover:text-re-blue">
                    {s.contactPhoneSecondary}
                  </a>
                </Fact>
              )}
              <Fact label={copy.contact.hours}>{copy.contact.hoursValue}</Fact>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
