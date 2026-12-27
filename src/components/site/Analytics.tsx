import { GoogleAnalytics, GoogleTagManager } from "@next/third-parties/google";
import type { SiteSettings } from "@/lib/api/types";
import { AnalyticsEvents } from "./AnalyticsEvents";

/**
 * Google Tag Manager (preferred) or GA4, only when the admin set an id in
 * Settings → Analytics; renders nothing otherwise (no cookies, no banner
 * needed). Public site only — the admin has its own root layout. Both
 * components load their script with next/script `afterInteractive`, after
 * hydration, so they never block the first paint. Ids are shape-checked in
 * mapSettings before they reach a script URL. AnalyticsEvents must stay after
 * the tag: effects run in order, and it needs the tag's init script.
 */
export function Analytics({ analytics }: { analytics: SiteSettings["analytics"] }) {
  if (analytics.gtm) {
    return (
      <>
        <GoogleTagManager gtmId={analytics.gtm} />
        <AnalyticsEvents mode="gtm" />
      </>
    );
  }
  if (analytics.ga4) {
    return (
      <>
        <GoogleAnalytics gaId={analytics.ga4} />
        <AnalyticsEvents mode="ga4" />
      </>
    );
  }
  return null;
}
