import { GoogleAnalytics, GoogleTagManager } from "@next/third-parties/google";
import type { SiteSettings } from "@/lib/api/types";
import { INSIGHTS_KEY, INSIGHTS_SRC, insightsEnabled } from "@/lib/insights";
import { AnalyticsEvents } from "./AnalyticsEvents";

/**
 * Google Tag Manager (preferred) or GA4, only when the admin set an id in
 * Settings → Analytics, plus Loyal Aura Insights on the live site (React puts
 * its async script in <head>). Renders nothing otherwise. Public site only —
 * the admin has its own root layout. Both Google components load their script
 * with next/script `afterInteractive`, after hydration, so they never block the first paint. Ids are shape-checked in
 * mapSettings before they reach a script URL. AnalyticsEvents must stay after
 * the tag: effects run in order, and it needs the tag's init script.
 */
export function Analytics({ analytics }: { analytics: SiteSettings["analytics"] }) {
  const insights = insightsEnabled();
  const mode = analytics.gtm ? "gtm" : analytics.ga4 ? "ga4" : undefined;
  if (!mode && !insights) return null;
  return (
    <>
      {insights && <script async src={INSIGHTS_SRC} data-key={INSIGHTS_KEY} />}
      {analytics.gtm ? (
        <GoogleTagManager gtmId={analytics.gtm} />
      ) : analytics.ga4 ? (
        <GoogleAnalytics gaId={analytics.ga4} />
      ) : null}
      <AnalyticsEvents mode={mode} insights={insights} />
    </>
  );
}
