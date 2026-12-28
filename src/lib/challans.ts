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

/** The challan's own page. */
export function challanHref(challanId: string): string {
  return `/admin/challans/${challanId}`;
}

/** API path of an invoice PDF (relative to /api). */
export function invoicePdfPath(orderId: string, mode: DocMode): string {
  return `/inventory/sales-orders/${orderId}/invoice-pdf/?mode=${mode}`;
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

export interface StockShortfall {
  key: string;
  name: string;
  available: number;
  quantity: number;
}

/** Catalogue lines asking for more than the recorded stock. Parts not in the
 *  catalogue have no stock record, so they are never "short". */
export function stockShortfalls(
  lines: ReadonlyArray<{
    key: string;
    line_type: "catalog" | "free_text";
    product_name: string;
    available: number;
    quantity: number;
  }>,
): StockShortfall[] {
  return lines
    .filter((l) => l.line_type === "catalog" && l.quantity > l.available)
    .map((l) => ({ key: l.key, name: l.product_name, available: Math.max(0, l.available), quantity: l.quantity }));
}

type Party = Pick<
  DeliveryChallanShape,
  "customer_id" | "customer_name" | "customer_company" | "customer_phone"
>;

/** Identity used to decide whether challans can share one invoice. */
export function challanPartyKey(c: Party): string {
  if (c.customer_id) return `id:${c.customer_id}`;
  const phone = (c.customer_phone ?? "").trim();
  if (phone) return `phone:${phone}`;
  return `name:${(c.customer_company || c.customer_name || "").trim().toLowerCase()}`;
}

/** Posted and not invoiced: can go on a new invoice. */
export function canInvoiceChallan(
  c: Pick<DeliveryChallanShape, "status" | "invoiced" | "invoice_number">,
): boolean {
  return c.status === "posted" && !isInvoiced(c);
}

export interface InvoiceMathLine {
  quantity: number;
  unit_price: number;
  discount_pct: number;
  tax_pct: number;
}

/** Live totals of the "make an invoice" form (same maths as the server). */
export function invoiceTotals(
  lines: readonly InvoiceMathLine[],
  extra: { discount: number; shipping: number; tax: number },
): { subtotal: number; total: number } {
  const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const subtotal = cents(
    lines.reduce(
      (s, l) =>
        s + cents(l.quantity * l.unit_price * (1 - l.discount_pct / 100) * (1 + l.tax_pct / 100)),
      0,
    ),
  );
  return { subtotal, total: cents(subtotal - extra.discount + extra.shipping + extra.tax) };
}
