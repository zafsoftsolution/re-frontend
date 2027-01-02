/**
 * Loyal Aura Insights on the public site. The key is a public store id (it is
 * in the page source by design). Only builds that talk to the live API load
 * it, so local work and browser tests never count as visitors. The admin has
 * its own root layout and never loads it: those screens show customer data.
 *
 * Insights accepts only its own event names and rejects the whole batch
 * otherwise, so our events are mapped here and the rest are left to its
 * autocapture (page views, clicks, forms). Forms report their `name`.
 */
import { DEFAULT_API_ROOT } from "@/lib/api/config";

export const INSIGHTS_SRC = "https://t.loyalaura.com/v1/insights.js";
export const INSIGHTS_KEY = "pk_live_ap_VvjLhCe7dPMuaXurQQRKjTfc";

/** Server-side: decided from the build's public API address. */
export const insightsEnabled = () =>
  process.env.NODE_ENV === "production" &&
  process.env.NEXT_PUBLIC_DJANGO_BACKEND?.trim().replace(/\/+$/, "") === DEFAULT_API_ROOT;

type Params = Record<string, string | number>;
type Ecommerce = Record<"productViewed" | "cartItemAdded" | "searchPerformed", (p: Params) => void>;
type InsightsWindow = Window & { LoyalAuraInsights?: { ecommerce: Ecommerce } };

const defined = (o: Record<string, string | number | undefined>) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Params;

/** `params` must already have passed `safeParams` (no personal data). */
export function sendToInsights(name: string, params: Params) {
  const e = (window as InsightsWindow).LoyalAuraInsights?.ecommerce;
  if (!e) return;
  const product = defined({ product_id: params.product_slug, sku: params.part_number });
  if (name === "search" && params.search_term !== undefined) {
    e.searchPerformed(defined({ query: params.search_term, results_count: params.result_count }));
  } else if (name === "add_to_quote" && product.product_id !== undefined) {
    e.cartItemAdded({ ...product, ...defined({ quantity: params.item_count }) });
  } else if (name === "view_part" && product.product_id !== undefined) {
    e.productViewed(product);
  }
}

/** Calls `ready` once the script has loaded; never when it is blocked. */
export function onInsightsReady(ready: () => void): () => void {
  if ((window as InsightsWindow).LoyalAuraInsights) {
    ready();
    return () => {};
  }
  const script = document.querySelector(`script[src="${INSIGHTS_SRC}"]`);
  script?.addEventListener("load", ready, { once: true });
  return () => script?.removeEventListener("load", ready);
}
