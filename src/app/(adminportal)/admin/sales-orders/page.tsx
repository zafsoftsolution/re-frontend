"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loader2, Plus, RefreshCw, Truck } from "lucide-react";
import {
  djangoAdmin,
  type FulfilmentStatus,
  type SalesIssueCode,
  type SalesOrderListRow,
} from "@/lib/django-admin";
import PageHeader from "@/components/admin/PageHeader";
import DataTable, { type Column } from "@/components/admin/DataTable";
import { fmtMoney } from "@/components/admin/doc";
import {
  FulfilmentPill,
  ISSUE_LABEL,
  IssueBadges,
  PaymentPill,
} from "@/components/admin/sales/SalesBits";
import { cn } from "@/lib/utils";
import type { InvoicedFilter } from "@/lib/challans";

/** Issues that mean "someone has to fill something in". */
const NEEDS_INFO: SalesIssueCode[] = [
  "needs_product",
  "needs_supplier",
  "needs_cost",
  "needs_po",
  "short",
];

type Tab = {
  key: string;
  label: string;
  match: ((r: SalesOrderListRow) => boolean) | null;
};

const isOpen = (r: SalesOrderListRow) => r.status !== "cancelled";
const fulfil = (s: FulfilmentStatus) => (r: SalesOrderListRow) =>
  isOpen(r) && r.fulfilment_status === s;

const TABS: Tab[] = [
  { key: "all", label: "All", match: null },
  { key: "awaiting_stock", label: "Waiting stock", match: fulfil("awaiting_stock") },
  { key: "ready", label: "Ready", match: fulfil("ready") },
  { key: "partially_delivered", label: "Partly delivered", match: fulfil("partially_delivered") },
  { key: "delivered", label: "Delivered", match: fulfil("delivered") },
  {
    key: "needs_info",
    label: "Needs info",
    match: (r) => isOpen(r) && NEEDS_INFO.some((c) => (r.issues_summary?.[c] ?? 0) > 0),
  },
];

const columns: Column<SalesOrderListRow>[] = [
  {
    key: "order_number",
    header: "Order #",
    sortable: true,
    accessor: (r) => r.order_number,
    render: (r) => (
      <Link
        href={`/admin/sales-orders/${r.id}`}
        className="font-medium text-navy hover:underline tabular whitespace-nowrap"
      >
        {r.order_number}
      </Link>
    ),
  },
  {
    key: "invoice_number",
    header: "Invoice #",
    sortable: true,
    accessor: (r) => r.invoice_number ?? "",
    render: (r) => (
      <div className="whitespace-nowrap">
        {r.invoice_number ? (
          <span className="text-sm text-ink/80 tabular">{r.invoice_number}</span>
        ) : r.status === "cancelled" ? (
          <span className="text-ink/30">—</span>
        ) : (
          <span className="inline-flex items-center h-5 px-2 rounded-full bg-amber-50 ring-1 ring-amber-200 text-[10px] tracking-[0.14em] uppercase text-amber-800">
            Not invoiced
          </span>
        )}
        {(r.challan_count ?? 0) > 0 && (
          <p className="text-[11px] text-ink/45 tabular mt-0.5">
            {r.challan_count} challan{r.challan_count === 1 ? "" : "s"}
          </p>
        )}
      </div>
    ),
  },
  {
    key: "customer",
    header: "Customer",
    sortable: true,
    accessor: (r) => r.customer?.name || r.customer?.company || "",
    render: (r) => (
      <div className="min-w-0 max-w-[220px]">
        <p className="text-sm text-ink/85 truncate">{r.customer?.name || "Walk-in"}</p>
        {r.customer?.company && (
          <p className="text-[11px] text-ink/45 truncate">{r.customer.company}</p>
        )}
      </div>
    ),
  },
  {
    key: "units",
    header: "Lines / Units",
    align: "right",
    accessor: (r) => r.units,
    render: (r) => {
      const pct = r.units > 0 ? Math.round((r.units_delivered / r.units) * 100) : 0;
      return (
        <div className="text-right whitespace-nowrap">
          <p className="text-sm text-ink/80 tabular">
            {r.units_delivered}/{r.units}
            <span className="text-ink/45"> units</span>
          </p>
          <p className="text-[11px] text-ink/45 tabular">
            {r.lines_count} line{r.lines_count === 1 ? "" : "s"} · {pct}%
          </p>
        </div>
      );
    },
  },
  {
    key: "total",
    header: "Total",
    sortable: true,
    align: "right",
    accessor: (r) => Number(r.total),
    render: (r) => (
      <span className="font-medium text-navy tabular whitespace-nowrap">{fmtMoney(r.total)}</span>
    ),
  },
  {
    key: "fulfilment",
    header: "Fulfilment",
    sortable: true,
    accessor: (r) => r.fulfilment_status,
    render: (r) => (
      <FulfilmentPill status={r.fulfilment_status} cancelled={r.status === "cancelled"} />
    ),
  },
  {
    key: "payment",
    header: "Payment",
    sortable: true,
    accessor: (r) => r.payment_status,
    render: (r) => <PaymentPill status={r.payment_status} />,
  },
  {
    key: "issues",
    header: "Issues",
    render: (r) =>
      r.status === "cancelled" ? (
        <span className="text-ink/30">—</span>
      ) : (
        <IssueBadges summary={r.issues_summary} hide={["ready_to_deliver"]} />
      ),
  },
  {
    key: "created",
    header: "Created",
    sortable: true,
    accessor: (r) => r.created_at,
    render: (r) => (
      <span className="text-[11px] text-ink/55 tabular whitespace-nowrap">
        {new Date(r.created_at).toLocaleDateString()}
      </span>
    ),
  },
];

export default function AdminSalesOrders() {
  const [rows, setRows] = useState<SalesOrderListRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(true);
  const [activeTab, setActiveTab] = useState("all");
  // Server-side `issue` filter, used by the "Needs info" tab.
  const [issue, setIssue] = useState<SalesIssueCode | "">("");
  const [issueRows, setIssueRows] = useState<{ code: string; rows: SalesOrderListRow[] } | null>(null);
  // Server-side `invoiced` filter (all / invoiced / not invoiced).
  const [invoiced, setInvoiced] = useState<InvoicedFilter>("all");
  // Challan-only bookings live on the challans page; the server hides them here.
  const [showChallanOnly, setShowChallanOnly] = useState(false);
  const challanOnlyQuery = showChallanOnly ? ("yes" as const) : undefined;
  const invoicedQuery = invoiced === "all" ? undefined : invoiced;

  // State is only set in promise callbacks (react-hooks/set-state-in-effect).
  function fetchRows() {
    return djangoAdmin.salesOrders
      .list({
        page_size: 200,
        ordering: "-created_at",
        invoiced: invoicedQuery,
        include_challan_only: challanOnlyQuery,
      })
      .then(
        (data) => {
          setError(null);
          setRows(Array.isArray(data) ? data : data.results);
        },
        (e) => setError((e as Error).message),
      )
      .finally(() => setRefreshing(false));
  }

  function load() {
    setRefreshing(true);
    return fetchRows();
  }

  useEffect(() => {
    fetchRows();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoiced, showChallanOnly]);

  useEffect(() => {
    if (!issue) return;
    let cancelled = false;
    djangoAdmin.salesOrders.list({
      issue,
      page_size: 200,
      ordering: "-created_at",
      invoiced: invoicedQuery,
      include_challan_only: challanOnlyQuery,
    }).then(
      (data) => {
        if (!cancelled) setIssueRows({ code: issue, rows: Array.isArray(data) ? data : data.results });
      },
      (e) => {
        if (!cancelled) setError((e as Error).message);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [issue, invoicedQuery, challanOnlyQuery]);

  const tab = TABS.find((t) => t.key === activeTab) ?? TABS[0];
  let filtered: SalesOrderListRow[] = rows ?? [];
  if (tab.key === "needs_info" && issue) {
    filtered = issueRows?.code === issue ? issueRows.rows : [];
  } else if (tab.match) {
    filtered = filtered.filter(tab.match);
  }

  return (
    <>
      <PageHeader
        eyebrow="Sales"
        title="Sales orders"
        description="Book a customer order, hold what's in stock, source the rest, then deliver on challans."
        actions={
          <>
            <button
              type="button"
              onClick={load}
              disabled={refreshing}
              className="inline-flex items-center gap-2 h-9 px-3 rounded-md text-sm border border-[var(--jmn-line)] hover:bg-[#FAFAFA] disabled:opacity-50"
            >
              <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
              Refresh
            </button>
            <Link
              href="/admin/challans/new"
              className="inline-flex items-center gap-2 h-9 px-3 rounded-md text-sm border border-[var(--jmn-line)] hover:bg-[#FAFAFA]"
            >
              <Truck size={14} />
              New challan
            </Link>
            <Link
              href="/admin/sales-orders/new"
              className="inline-flex items-center gap-2 h-9 px-4 rounded-md bg-navy text-cream text-sm hover:opacity-90"
            >
              <Plus size={14} />
              New sales order
            </Link>
          </>
        }
      />

      {error && (
        <div role="alert" className="mb-4 px-4 py-3 rounded-md bg-rose-50 ring-1 ring-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-1" role="tablist" aria-label="Filter sales orders">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={t.key === activeTab}
            onClick={() => setActiveTab(t.key)}
            className={cn(
              "px-3 h-8 rounded-full text-[11px] tracking-[0.18em] uppercase ring-1",
              t.key === activeTab
                ? "bg-navy text-cream ring-navy"
                : "bg-white text-ink/65 ring-[var(--jmn-line)] hover:text-navy",
            )}
          >
            {t.label}
            {rows && t.match && (
              <span className="ml-2 tabular text-[10px] opacity-75">
                {rows.filter(t.match).length}
              </span>
            )}
          </button>
        ))}
        {activeTab === "needs_info" && (
          <label className="ml-2 inline-flex items-center gap-2 text-[11px] tracking-[0.18em] uppercase text-ink/55">
            Issue
            <select
              value={issue}
              onChange={(e) => setIssue(e.target.value as SalesIssueCode | "")}
              className="h-8 px-2 rounded-md border border-[var(--jmn-line)] bg-white text-xs normal-case tracking-normal text-navy"
            >
              <option value="">Any missing info</option>
              {NEEDS_INFO.map((c) => (
                <option key={c} value={c}>
                  {ISSUE_LABEL[c]}
                </option>
              ))}
              <option value="awaiting_receipt">{ISSUE_LABEL.awaiting_receipt}</option>
              <option value="negative_margin">{ISSUE_LABEL.negative_margin}</option>
            </select>
          </label>
        )}
      </div>

      {rows === null ? (
        <div className="bg-white border border-[var(--jmn-line)] rounded-lg p-12 grid place-items-center text-ink/45">
          {error ? <span className="text-sm">Couldn&apos;t load sales orders.</span> : <Loader2 size={20} className="animate-spin" />}
        </div>
      ) : (
        <DataTable
          rows={filtered}
          columns={columns}
          rowKey={(r) => r.id}
          searchPlaceholder="Search by order #, invoice #, customer…"
          searchAccessor={(r) =>
            `${r.order_number} ${r.invoice_number ?? ""} ${r.customer?.name ?? ""} ${r.customer?.company ?? ""}`
          }
          pageSize={20}
          toolbar={
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="inline-flex items-center gap-2 text-xs text-ink/65 cursor-pointer">
              <input
                type="checkbox"
                checked={showChallanOnly}
                onChange={(e) => setShowChallanOnly(e.target.checked)}
                className="h-4 w-4"
              />
              Show challan-only
            </label>
            <label className="inline-flex items-center gap-2 text-[11px] tracking-[0.18em] uppercase text-ink/55">
              Invoice
              <select
                value={invoiced}
                onChange={(e) => setInvoiced(e.target.value as InvoicedFilter)}
                aria-label="Filter by invoice"
                className="h-9 px-2 rounded-md border border-[var(--jmn-line)] bg-white text-xs normal-case tracking-normal text-navy"
              >
                <option value="all">All</option>
                <option value="yes">Invoiced</option>
                <option value="no">Not invoiced</option>
              </select>
            </label>
            </div>
          }
          emptyTitle="No sales orders here."
          emptyDescription="Create one to book a customer order."
          emptyAction={
            <Link
              href="/admin/sales-orders/new"
              className="inline-flex items-center gap-2 h-9 px-4 rounded-md bg-navy text-cream text-sm hover:opacity-90"
            >
              <Plus size={14} />
              New sales order
            </Link>
          }
        />
      )}
    </>
  );
}
