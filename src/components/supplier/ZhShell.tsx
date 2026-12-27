/* eslint-disable @next/next/no-html-link-for-pages -- the English site has another root layout, so every link here is a full page load anyway; next/link would only add a wasted request first. */
import type { ReactNode } from "react";
import { SUPPLIER_COPY } from "@/content/supplier";

const copy = SUPPLIER_COPY["zh-cn"].layout;
const link = "inline-flex min-h-11 items-center hover:underline";

/**
 * Header and footer of the Chinese pages: small, static and without the site
 * navigation (which only exists in English and Bangla). Links open the
 * English site. In components/ because Tailwind scans this folder, not app/(zh).
 */
export function ZhShell({ year, email, children }: { year: number; email: string; children: ReactNode }) {
  return (
    <>
      <a
        href="#main"
        className="sr-only z-50 bg-re-ink px-4 py-3 font-semibold text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {copy.skip}
      </a>
      <header className="border-b border-re-steel-200 bg-re-paper">
        <div className="re-shell flex flex-wrap items-center justify-between gap-x-6 py-2">
          <a href="/" hrefLang="en" className="inline-flex min-h-11 items-center text-[1.125rem] font-extrabold tracking-[0.02em]">
            RAKIB ENTERPRISE
          </a>
          <nav aria-label={copy.footerNav} className="flex gap-5 text-[0.9375rem]">
            <a href="/categories" hrefLang="en" className={link}>
              {copy.catalogue}
            </a>
            <a href="/supplier-partnership" hrefLang="en" lang="en" className={link}>
              {copy.english}
            </a>
          </nav>
        </div>
      </header>
      <main id="main" className="flex-1">
        {children}
      </main>
      <footer className="mt-10 bg-re-ink text-[0.9375rem] text-white/80">
        <div className="re-shell flex flex-wrap justify-between gap-x-10 gap-y-4 py-8">
          <div>
            <p className="font-extrabold tracking-[0.02em] text-white">RAKIB ENTERPRISE</p>
            <p className="mt-1">{copy.tagline}</p>
            <a href={`mailto:${email}`} className={`${link} break-all text-white`}>
              {email}
            </a>
          </div>
          <ul className="flex flex-wrap gap-x-6">
            <li>
              <a href="/about" hrefLang="en" className={link}>
                {copy.aboutUs}
              </a>
            </li>
            <li>
              <a href="/contact" hrefLang="en" className={link}>
                {copy.contactUs}
              </a>
            </li>
          </ul>
          <p className="w-full text-[0.8125rem] text-white/60">© {year} Rakib Enterprise</p>
        </div>
      </footer>
    </>
  );
}

/** The site's SheetHeader without next-intl (its breadcrumb needs a locale). */
export function ZhPageHeader({ crumbs, eyebrow, title, lead }: { crumbs: { label: string; href?: string }[]; eyebrow: string; title: string; lead: ReactNode }) {
  return (
    <header className="re-grid-paper border-b border-re-steel-200">
      <div className="re-shell py-5 md:py-8">
        <nav aria-label="面包屑导航" className="text-[0.8125rem] text-re-steel-600">
          <ol className="flex flex-wrap items-center gap-x-2">
            {crumbs.map((c, i) => (
              <li key={c.label} className="inline-flex items-center gap-2">
                {i > 0 && <span aria-hidden>/</span>}
                {c.href ? (
                  <a href={c.href} className="py-1 hover:text-re-blue hover:underline">
                    {c.label}
                  </a>
                ) : (
                  <span aria-current="page" className="text-re-ink">
                    {c.label}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </nav>
        <p className="mt-6 flex items-center gap-2 text-[0.875rem] text-re-steel-600">
          <span aria-hidden className="inline-block size-2.5 shrink-0 bg-re-red" />
          {eyebrow}
        </p>
        <h1 className="mt-3 text-[1.875rem] font-bold text-re-ink sm:text-[2.5rem]">{title}</h1>
        <div className="mt-4 max-w-2xl text-[1.0625rem] text-re-steel-600">{lead}</div>
      </div>
    </header>
  );
}
