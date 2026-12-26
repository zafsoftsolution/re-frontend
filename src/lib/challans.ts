/**
 * Pure helpers for delivery challans (no React, no fetch) so they can be
 * unit-tested. A challan never shows money: nothing here formats a price.
 */
import type {
  AutoChallanResult,
  ChallanStatus,
  DeliveryChallanListQuery,
  DeliveryChallanShape,
  DocMode,
} from "@/lib/django-admin";

/**
 * Toast for the `auto_challan` part of the sales-order create response.
 * `null` when no challan was requested.
 */
export function autoChallanToast(
  auto: AutoChallanResult | null | undefined,
): { tone: "success" | "info"; message: string } | null {
  if (!auto || !auto.requested) return null;
  if (!auto.created) {
    return { tone: "info", message: "No challan yet — nothing in stock to deliver" };
  }
  let message = `Challan ${auto.number ?? ""} created — ${auto.units} unit(s) delivered`;
  if (auto.pending_units > 0) message += ` · ${auto.pending_units} still to deliver`;
  return { tone: "success", message };
}

/** Units on a challan: the server's `units`, else the sum of its items. */
export function challanUnits(c: Pick<DeliveryChallanShape, "items" | "units">): number {
  if (typeof c.units === "number") return c.units;
  return c.items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
}

/** Units currently held for the order (what "Deliver everything" would ship). */
export function heldUnits(items: ReadonlyArray<{ qty_held: number }>): number {
  return items.reduce((s, l) => s + Math.max(0, Number(l.qty_held) || 0), 0);
}

export function postedChallans<T extends { status: ChallanStatus }>(challans: readonly T[]): T[] {
  return challans.filter((c) => c.status === "posted");
}

/** Whether the challan's order has an invoice. */
export function isInvoiced(c: Pick<DeliveryChallanShape, "invoiced" | "invoice_number">): boolean {
  return typeof c.invoiced === "boolean" ? c.invoiced : !!c.invoice_number;
}

/** "Invoice INV-…" / "Not invoiced" — shown on challan rows. */
export function challanInvoiceLabel(
  c: Pick<DeliveryChallanShape, "invoiced" | "invoice_number">,
): string {
  return isInvoiced(c) && c.invoice_number ? `Invoice ${c.invoice_number}` : "Not invoiced";
}

/** API path of a challan PDF (relative to /api). */
export function challanPdfPath(orderId: string, challanId: string, mode: DocMode): string {
  return `/inventory/sales-orders/${orderId}/challan-pdf/?challan=${encodeURIComponent(challanId)}&mode=${mode}`;
}

/** Sales-order detail, scrolled to its challans section. */
export function challanOrderHref(orderId: string): string {
  return `/admin/sales-orders/${orderId}#challans`;
}

/** Anchor id of a challan row on the sales-order detail page. */
export function challanAnchorId(challanId: string): string {
  return `challan-${challanId}`;
}

export type ChallanStatusFilter = ChallanStatus | "all";
export type InvoicedFilter = "all" | "yes" | "no";

export interface ChallanListFilters {
  search?: string;
  status?: ChallanStatusFilter;
  invoiced?: InvoicedFilter;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
}

/** UI filters → `GET /delivery-challans/` query ("all" and blanks dropped). */
export function challanListQuery(f: ChallanListFilters): DeliveryChallanListQuery {
  const q: DeliveryChallanListQuery = {};
  const search = f.search?.trim();
  if (search) q.search = search;
  if (f.status && f.status !== "all") q.status = f.status;
  if (f.invoiced === "yes" || f.invoiced === "no") q.invoiced = f.invoiced;
  if (f.dateFrom) q.date_from = f.dateFrom;
  if (f.dateTo) q.date_to = f.dateTo;
  if (f.page && f.page > 1) q.page = f.page;
  if (f.pageSize) q.page_size = f.pageSize;
  return q;
}

/** One-line "what was delivered", e.g. "Bobbin case × 4, Needle plate × 2". */
export function challanItemsSummary(
  c: Pick<DeliveryChallanShape, "items">,
  max = 3,
): string {
  const parts = c.items.slice(0, max).map((i) => `${i.product_name} × ${i.quantity}`);
  const more = c.items.length - max;
  return more > 0 ? `${parts.join(", ")} +${more} more` : parts.join(", ");
}
