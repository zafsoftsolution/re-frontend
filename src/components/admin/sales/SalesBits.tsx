"use client";

/** Pills and badges for the sales-order screens. */

import type { FulfilmentStatus, SalesIssueCode } from "@/lib/django-admin";
import { cn } from "@/lib/utils";

const PILL =
  "inline-flex items-center text-[10px] tracking-[0.18em] uppercase px-2 py-0.5 rounded-full ring-1 whitespace-nowrap";

export const FULFILMENT_LABEL: Record<FulfilmentStatus, string> = {
  "": "New",
  awaiting_stock: "Waiting stock",
  ready: "Ready",
  partially_delivered: "Partly delivered",
  delivered: "Delivered",
};

const FULFILMENT_TONE: Record<FulfilmentStatus, string> = {
  "": "bg-ink/5 text-ink/65 ring-ink/15",
  awaiting_stock: "bg-amber-50 text-amber-800 ring-amber-200",
  ready: "bg-blue-50 text-blue-700 ring-blue-200",
  partially_delivered: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  delivered: "bg-emerald-50 text-emerald-700 ring-emerald-200",
};

export function FulfilmentPill({
  status,
  cancelled,
}: {
  status: FulfilmentStatus;
  cancelled?: boolean;
}) {
  if (cancelled) {
    return <span className={cn(PILL, "bg-rose-50 text-rose-700 ring-rose-200")}>Cancelled</span>;
  }
  return (
    <span className={cn(PILL, FULFILMENT_TONE[status] ?? FULFILMENT_TONE[""])}>
      {FULFILMENT_LABEL[status] ?? status}
    </span>
  );
}

const PAYMENT_TONE: Record<string, string> = {
  pending: "bg-amber-50 text-amber-800 ring-amber-200",
  authorized: "bg-blue-50 text-blue-700 ring-blue-200",
  paid: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  partially_paid: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  failed: "bg-rose-50 text-rose-700 ring-rose-200",
  refunded: "bg-ink/5 text-ink/65 ring-ink/15",
  partially_refunded: "bg-ink/5 text-ink/65 ring-ink/15",
};

export function PaymentPill({ status }: { status: string }) {
  return (
    <span className={cn(PILL, PAYMENT_TONE[status] ?? "bg-ink/5 text-ink/65 ring-ink/15")}>
      {status === "pending" ? "Unpaid" : status.replace(/_/g, " ")}
    </span>
  );
}

export function OrderStatusPill({ status }: { status: string }) {
  const tone =
    status === "cancelled"
      ? "bg-rose-50 text-rose-700 ring-rose-200"
      : status === "delivered"
      ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
      : "bg-ink/5 text-ink/65 ring-ink/15";
  return <span className={cn(PILL, tone)}>{status.replace(/_/g, " ")}</span>;
}

export const ISSUE_LABEL: Record<SalesIssueCode, string> = {
  needs_product: "Needs product",
  needs_supplier: "Needs supplier",
  needs_cost: "Needs cost",
  needs_po: "Needs PO",
  awaiting_receipt: "Awaiting receipt",
  ready_to_deliver: "Ready",
  negative_margin: "Cost > price",
  short: "Short",
};

/** Ordered for display: blockers first, good news last. */
export const ISSUE_ORDER: SalesIssueCode[] = [
  "short",
  "negative_margin",
  "needs_product",
  "needs_supplier",
  "needs_po",
  "needs_cost",
  "awaiting_receipt",
  "ready_to_deliver",
];

const ISSUE_TONE: Record<SalesIssueCode, string> = {
  needs_product: "bg-amber-50 text-amber-800 ring-amber-200",
  needs_supplier: "bg-amber-50 text-amber-800 ring-amber-200",
  needs_cost: "bg-amber-50 text-amber-800 ring-amber-200",
  needs_po: "bg-amber-50 text-amber-800 ring-amber-200",
  awaiting_receipt: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  ready_to_deliver: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  negative_margin: "bg-rose-50 text-rose-700 ring-rose-200",
  short: "bg-rose-50 text-rose-700 ring-rose-200",
};

export function IssueBadge({
  code,
  count,
}: {
  code: SalesIssueCode;
  count?: number;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-[10px] tracking-[0.12em] uppercase px-1.5 py-0.5 rounded ring-1 whitespace-nowrap",
        ISSUE_TONE[code] ?? "bg-ink/5 text-ink/65 ring-ink/15",
      )}
    >
      {ISSUE_LABEL[code] ?? code.replace(/_/g, " ")}
      {count != null && count > 1 && <span className="tabular opacity-75">×{count}</span>}
    </span>
  );
}

/** Badges for a list of codes, or a `{code: count}` summary. */
export function IssueBadges({
  codes,
  summary,
  hide,
}: {
  codes?: SalesIssueCode[];
  summary?: Partial<Record<SalesIssueCode, number>>;
  /** Codes not worth showing in this context. */
  hide?: SalesIssueCode[];
}) {
  const present = new Set<SalesIssueCode>(
    codes ?? (Object.keys(summary ?? {}) as SalesIssueCode[]).filter((c) => (summary?.[c] ?? 0) > 0),
  );
  const ordered = [
    ...ISSUE_ORDER.filter((c) => present.has(c)),
    ...[...present].filter((c) => !ISSUE_ORDER.includes(c)),
  ].filter((c) => !hide?.includes(c));
  if (ordered.length === 0) return <span className="text-ink/30">—</span>;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {ordered.map((c) => (
        <IssueBadge key={c} code={c} count={summary?.[c]} />
      ))}
    </span>
  );
}

/** Human-readable Bangladesh payment method labels (backend choices). */
export const SALES_PAYMENT_METHODS = [
  { value: "cod", label: "Cash" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "card", label: "Card" },
];

export function paymentMethodLabel(v: string): string {
  return SALES_PAYMENT_METHODS.find((m) => m.value === v)?.label ?? (v ? v.replace(/_/g, " ") : "—");
}
