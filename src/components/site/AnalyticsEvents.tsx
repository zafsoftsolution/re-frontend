"use client";

import { useEffect } from "react";
import { clickEvent, enableAnalytics, enableInsights, leadFromLanding, track, trackLead, type AnalyticsMode } from "@/lib/analytics";
import { onInsightsReady } from "@/lib/insights";

/** The landing check belongs to the document, not to this mount (a language switch remounts the layout). */
let landingChecked = false;

/**
 * Mounted by <Analytics> only when a tag id is set or Insights is on, and after the tag itself so
 * its init script has already run. One listener covers every tel: and WhatsApp
 * link, so those links can stay server-rendered.
 */
export function AnalyticsEvents({ mode, insights = false }: { mode?: AnalyticsMode; insights?: boolean }) {
  useEffect(() => {
    if (mode) enableAnalytics(mode);

    if (!landingChecked) {
      landingChecked = true;
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      const lead = leadFromLanding({ url: window.location.href, referrer: document.referrer, navigationType: nav?.type });
      if (lead) trackLead(lead.type, { reference: lead.reference });
    }

    const onClick = (e: MouseEvent) => {
      if (e.type === "auxclick" && e.button !== 1) return; // middle click opens the link, right click does not
      const link = e.target instanceof Element ? e.target.closest("a[href]") : null;
      const name = link && clickEvent(link.getAttribute("href") ?? "");
      if (name) track(name);
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("auxclick", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("auxclick", onClick, true);
    };
  }, [mode]);

  useEffect(() => {
    if (!insights) return;
    enableInsights(false);
    return onInsightsReady(() => enableInsights(true));
  }, [insights]);

  return null;
}
