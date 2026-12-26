"use client";

/**
 * Delivery challans register. A challan never shows money: no price,
 * amount or currency anywhere on this page (the API sends none either).
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type MouseEvent } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  PackageCheck,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import { djangoAdmin, type ChallanStatus, type DeliveryChallanShape } from "@/lib/django-admin";
import PageHeader from "@/components/admin/PageHeader";
import EmptyState from "@/components/admin/EmptyState";
import { DocumentActions } from "@/components/admin/doc";
import {
  challanItemsSummary,
  challanListQuery,
  challanOrderHref,
  challanPdfPath,
  challanUnits,
  isInvoiced,
  type ChallanStatusFilter,
  type InvoicedFilter,
} from "@/lib/challans";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 25;

const STATUS_TONE: Record<ChallanStatus, string> = {
  posted: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  draft: "bg-ink/5 text-ink/65 ring-ink/15",
  cancelled: "bg-rose-50 text-rose-700 ring-rose-200",
};

const PILL =
  "inline-flex items-center text-[10px] tracking-[0.18em] uppercase px-2 py-0.5 rounded-full ring-1 whitespace-nowrap";

function StatusPill({ status }: { status: ChallanStatus }) {
  return <span className={cn(PILL, STATUS_TONE[status] ?? STATUS_TONE.draft)}>{status}</span>;
}

function NotInvoicedBadge() {
  return <span className={cn(PILL, "bg-amber-50 text-amber-800 ring-amber-200")}>Not invoiced</span>;
}

function fmtDay(s: string | null | undefined): string {
  if (!s) return "—";
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString();
}

const selectCls =
  "h-9 px-2 rounded-md border border-[var(--jmn-line)] bg-white text-xs normal-case tracking-normal text-navy";
const labelCls =
  "inline-flex items-center gap-2 text-[11px] tracking-[0.18em] uppercase text-ink/55";

export default function AdminChallans() {
  const router = useRouter();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ChallanStatusFilter>("all");
  const [invoiced, setInvoiced] = useState<InvoicedFilter>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);

  const [data, setData] = useState<{ key: string; rows: DeliveryChallanShape[]; count: number } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  // Debounce typing into the search box.
  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const query = challanListQuery({
    search,
    status,
    invoiced,
    dateFrom,
    dateTo,
    page,
    pageSize: PAGE_SIZE,
  });
  const queryKey = JSON.stringify(query);
  const key = `${queryKey}#${reloadKey}`;

  // State is only set in promise callbacks (react-hooks/set-state-in-effect).
  useEffect(() => {
    let alive = true;
    const fetchedKey = `${queryKey}#${reloadKey}`;
    djangoAdmin.challans.list(JSON.parse(queryKey)).then(
      (res) => {
        if (!alive) return;
        setError(null);
        const rows = Array.isArray(res) ? res : res.results;
        setData({ key: fetchedKey, rows, count: Array.isArray(res) ? res.length : res.count });
      },
      (e) => {
        if (alive) setError((e as Error).message);
      },
    );
    return () => {
      alive = false;
    };
  }, [queryKey, reloadKey]);

  const loading = data?.key !== key;
  const rows = data?.rows ?? [];
  const count = data?.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const filtered = !!(search || status !== "all" || invoiced !== "all" || dateFrom || dateTo);

  function openOrder(c: DeliveryChallanShape) {
    if (c.order_id) router.push(challanOrderHref(c.order_id));
  }

  /** Links / buttons inside a clickable row must not also open the order. */
  const stop = (e: MouseEvent) => e.stopPropagation();

  const newChallan = (
    <Link
      href="/admin/sales-orders/new?type=challan"
      className="inline-flex items-center gap-2 h-9 px-4 rounded-md bg-navy text-cream text-sm hover:opacity-90"
    >
      <Plus size={14} />
      New challan
    </Link>
  );

  const actions = (c: DeliveryChallanShape) =>
    c.status === "posted" && c.order_id ? (
      <DocumentActions
        variant="icon"
        docType="challan"
        id={c.id}
        number={c.number}
        customerEmail={c.customer_email || undefined}
        pdfUrl={(mode) => challanPdfPath(c.order_id!, c.id, mode)}
      />
    ) : null;

  const invoiceCell = (c: DeliveryChallanShape) =>
    isInvoiced(c) && c.invoice_number ? (
      c.order_id ? (
        <Link
          href={`/admin/sales-orders/${c.order_id}`}
          onClick={stop}
          className="text-sm text-navy hover:underline tabular whitespace-nowrap"
        >
          {c.invoice_number}
        </Link>
      ) : (
        <span className="text-sm tabular">{c.invoice_number}</span>
      )
    ) : (
      <NotInvoicedBadge />
    );

  const customerName = (c: DeliveryChallanShape) =>
    c.customer_company || c.customer_name || c.delivered_to || "Walk-in";

  return (
    <>
      <PageHeader
        eyebrow="Sales"
        title="Delivery challans"
        description="Every challan, invoiced or not. Click a row to open its sales order. Challans never show prices."
        actions={
          <>
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              disabled={loading}
              className="inline-flex items-center gap-2 h-9 px-3 rounded-md text-sm border border-[var(--jmn-line)] hover:bg-[#FAFAFA] disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
              Refresh
            </button>
            {newChallan}
          </>
        }
      />

      {error && (
        <div role="alert" className="mb-4 px-4 py-3 rounded-md bg-rose-50 ring-1 ring-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      <div className="bg-white border border-[var(--jmn-line)] rounded-lg overflow-hidden">
        {/* Filters */}
        <div className="px-4 py-3 border-b border-[var(--jmn-line)] flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-0 basis-full sm:basis-auto sm:min-w-[220px] flex items-center gap-2 px-3 h-9 rounded-md bg-[#F4F5F7]">
            <Search size={14} className="text-ink/45 shrink-0" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search challan #, order #, invoice #, customer, phone…"
              aria-label="Search challans"
              className="flex-1 min-w-0 bg-transparent outline-none text-sm placeholder:text-ink/40"
            />
          </div>
          <label className={labelCls}>
            Status
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as ChallanStatusFilter);
                setPage(1);
              }}
              aria-label="Filter by status"
              className={selectCls}
            >
              <option value="all">All</option>
              <option value="posted">Posted</option>
              <option value="draft">Draft</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
          <label className={labelCls}>
            Invoice
            <select
              value={invoiced}
              onChange={(e) => {
                setInvoiced(e.target.value as InvoicedFilter);
                setPage(1);
              }}
              aria-label="Filter by invoice"
              className={selectCls}
            >
              <option value="all">All</option>
              <option value="yes">Invoiced</option>
              <option value="no">Not invoiced</option>
            </select>
          </label>
          <label className={labelCls}>
            From
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              aria-label="From date"
              className={cn(selectCls, "w-[140px]")}
            />
          </label>
          <label className={labelCls}>
            To
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              aria-label="To date"
              className={cn(selectCls, "w-[140px]")}
            />
          </label>
        </div>

        {data === null ? (
          <div className="p-12 grid place-items-center text-ink/45">
            {error ? (
              <span className="text-sm">Couldn&apos;t load challans.</span>
            ) : (
              <Loader2 size={20} className="animate-spin" />
            )}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            title={filtered ? "No matches." : "No delivery challans yet."}
            description={
              filtered
                ? undefined
                : "Challans are made when you deliver a sales order, or book a challan-only order."
            }
            action={filtered ? undefined : newChallan}
          />
        ) : (
          <div className={cn(loading && "opacity-60 transition-opacity")}>
            {/* Desktop / tablet: table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm" data-testid="challans-table">
                <thead className="bg-[#FAFAFA] text-[11px] tracking-[0.18em] uppercase text-ink/55">
                  <tr>
                    <th className="text-left font-medium px-4 py-3">Challan No</th>
                    <th className="text-left font-medium px-4 py-3">Date</th>
                    <th className="text-left font-medium px-4 py-3">Customer</th>
                    <th className="text-left font-medium px-4 py-3">Invoice</th>
                    <th className="text-left font-medium px-4 py-3">Order</th>
                    <th className="text-right font-medium px-4 py-3">Units</th>
                    <th className="text-left font-medium px-4 py-3">Status</th>
                    <th className="text-right font-medium px-4 py-3">
                      <span className="sr-only">Documents</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => (
                    <tr
                      key={c.id}
                      data-testid="challan-row"
                      onClick={() => openOrder(c)}
                      className="border-t border-[var(--jmn-line)] cursor-pointer hover:bg-[#FAFAFA] transition-colors"
                    >
                      <td className="px-4 py-3 align-middle">
                        <p
                          className={cn(
                            "font-medium text-navy tabular whitespace-nowrap",
                            c.status === "cancelled" && "line-through opacity-60",
                          )}
                        >
                          {c.number}
                        </p>
                        {c.items.length > 0 && (
                          <p className="text-[11px] text-ink/45 truncate max-w-[260px]">
                            {challanItemsSummary(c)}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 align-middle text-[12px] text-ink/65 tabular whitespace-nowrap">
                        {fmtDay(c.posted_at ?? c.created_at)}
                      </td>
                      <td className="px-4 py-3 align-middle">
                        <div className="min-w-0 max-w-[220px]">
                          <p className="text-sm text-ink/85 truncate">{customerName(c)}</p>
                          {c.customer_company && c.customer_name && (
                            <p className="text-[11px] text-ink/45 truncate">{c.customer_name}</p>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-middle">{invoiceCell(c)}</td>
                      <td className="px-4 py-3 align-middle">
                        {c.order_id ? (
                          <Link
                            href={challanOrderHref(c.order_id)}
                            onClick={stop}
                            className="text-sm text-navy hover:underline tabular whitespace-nowrap"
                          >
                            {c.order_number || "Order"}
                          </Link>
                        ) : (
                          <span className="text-sm tabular">{c.order_number || "—"}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 align-middle text-right tabular font-medium text-navy">
                        {challanUnits(c)}
                      </td>
                      <td className="px-4 py-3 align-middle">
                        <StatusPill status={c.status} />
                      </td>
                      <td className="px-4 py-2 align-middle text-right" onClick={stop}>
                        {actions(c)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Phone: cards */}
            <ul className="md:hidden divide-y divide-[var(--jmn-line)]" data-testid="challans-cards">
              {rows.map((c) => (
                <li
                  key={c.id}
                  data-testid="challan-card"
                  onClick={() => openOrder(c)}
                  className="px-4 py-3 cursor-pointer active:bg-[#FAFAFA] min-w-0"
                >
                  <div className="flex items-start justify-between gap-3 min-w-0">
                    <div className="min-w-0">
                      <p
                        className={cn(
                          "font-medium text-navy tabular truncate",
                          c.status === "cancelled" && "line-through opacity-60",
                        )}
                      >
                        {c.number}
                      </p>
                      <p className="text-sm text-ink/80 truncate">{customerName(c)}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-medium text-navy tabular">
                        {challanUnits(c)} <span className="text-ink/45 font-normal">units</span>
                      </p>
                      <p className="text-[11px] text-ink/55 tabular">{fmtDay(c.posted_at ?? c.created_at)}</p>
                    </div>
                  </div>
                  {c.items.length > 0 && (
                    <p className="mt-1 text-[11px] text-ink/45 truncate">{challanItemsSummary(c, 2)}</p>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
                    <StatusPill status={c.status} />
                    {invoiceCell(c)}
                    {c.order_number && (
                      <span className="text-[11px] text-ink/55 tabular">{c.order_number}</span>
                    )}
                    <span className="ml-auto" onClick={stop}>
                      {actions(c)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>

            {/* Pagination */}
            <div className="px-4 py-3 border-t border-[var(--jmn-line)] flex items-center justify-between gap-3 text-xs text-ink/55">
              <span className="tabular">
                Showing{" "}
                <span className="text-navy">
                  {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, count)}
                </span>{" "}
                of <span className="text-navy">{count}</span>
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="h-8 w-8 grid place-items-center rounded-md hover:bg-[#F4F5F7] disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                  aria-label="Previous page"
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="px-3 tabular text-navy">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  className="h-8 w-8 grid place-items-center rounded-md hover:bg-[#F4F5F7] disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                  aria-label="Next page"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <p className="mt-3 text-[11px] text-ink/45 inline-flex items-center gap-1.5">
        <PackageCheck size={12} aria-hidden />
        Stock leaves the warehouse when a challan is posted. Cancelling a challan puts the units back.
      </p>
    </>
  );
}
