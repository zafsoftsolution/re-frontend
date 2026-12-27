import type { Locale } from "next-intl";
import { getPathname } from "./navigation";

/**
 * URL of the current page in another language. The query is left out when
 * empty: an empty object would print a bare "?", i.e. a second URL for every
 * page. The supplier page has no Bangla version, so it switches to the home
 * page instead of a redirect back to itself.
 */
export function switchHref(pathname: string, query: Record<string, string>, locale: Locale): string {
  if (locale === "bn" && /^\/supplier-partnership(\/|$)/.test(pathname)) return getPathname({ href: "/", locale });
  return getPathname({ href: Object.keys(query).length ? { pathname, query } : pathname, locale });
}
