"use client";

/**
 * Stock overview: one row per part across warehouses: on hand, held for
 * customers, available, incoming on open POs and what customers are still
 * waiting for. Filters: everything / customers waiting / low stock.
 */

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { djangoAdmin, type StockOverviewRow } from "@/lib/django-admin";
import PageHeader from "@/components/admin/PageHeader";
import DataTable, { type Column } from "@/components/admin/DataTable";
import { productIdentLine } from "@/lib/admin/products";
import { cn } from "@/lib/utils";

type Only = "" | "waiting" | "low";

const FILTERS: Array<{ key: Only; label: string }> = [
  { key: "", label: "All parts" },
  { key: "waiting", label: "Customers waiting" },
  { key: "low", label: "Low stock" },
];

const n = (v: number) => <span className="tabular text-sm">{v}</span>;

const columns: Column<StockOverviewRow>[] = [
  {
    key: "name",
    header: "Part",
    sortable: true,
    accessor: (r) => r.name,
    render: (r) => (
      <div className="min-w-0 max-w-[280px]">
        <p className="font-medium text-navy truncate">{r.name}</p>
        <p className="text-[11px] text-ink/45 tabular truncate">
          {productIdentLine({ part_number: r.part_number, sku: r.sku }) || "—"}
        </p>
      </div>
    ),
  },
  {
    key: "on_hand",
    header: "On hand",
    sortable: true,
    align: "right",
    accessor: (r) => r.on_hand,
    render: (r) => <span className="text-navy">{n(r.on_hand)}</span>,
  },
  {
    key: "reserved",
    header: "Held",
    sortable: true,
    align: "right",
    accessor: (r) => r.reserved,
    render: (r) => <span className={r.reserved > 0 ? "text-blue-700" : "text-ink/45"}>{n(r.reserved)}</span>,
  },
  {
    key: "available",
    header: "Available",
    sortable: true,
    align: "right",
    accessor: (r) => r.available,
    render: (r) => (
      <span className={cn("font-medium", r.available <= 0 ? "text-rose-700" : "text-emerald-700")}>
        {n(r.available)}
      </span>
    ),
  },
  {
    key: "incoming",
    header: "Incoming",
    sortable: true,
    align: "right",
    accessor: (r) => r.incoming,
    render: (r) => <span className={r.incoming > 0 ? "text-indigo-700" : "text-ink/45"}>{n(r.incoming)}</span>,
  },
  {
    key: "waiting",
    header: "Customers waiting",
    sortable: true,
    align: "right",
    accessor: (r) => r.waiting,
    render: (r) => {
      // Waiting beyond what's incoming = nobody is buying it yet.
      const gap = r.waiting - r.incoming;
      return (
        <span className="inline-flex flex-col items-end">
          <span className={r.waiting > 0 ? "text-amber-800 font-medium" : "text-ink/45"}>{n(r.waiting)}</span>
          {r.waiting > 0 && gap > 0 && (
            <span className="text-[10px] tracking-[0.12em] uppercase text-rose-700">{gap} not on PO</span>
          )}
        </span>
      );
    },
  },
];

export default function StockOverviewPage() {
  const [only, setOnly] = useState<Only>("");
  const [data, setData] = useState<{ only: Only; rows: StockOverviewRow[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    djangoAdmin.stockOverview.list({ only: only || undefined, page_size: 500 }).then(
      (res) => {
        if (cancelled) return;
        setError(null);
        setData({ only, rows: Array.isArray(res) ? res : res.results });
      },
      (e) => {
        if (!cancelled) setError((e as Error).message);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [only, tick]);

  const loading = !data || data.only !== only;

  return (
    <>
      <PageHeader
        eyebrow="Inventory"
        title="Stock overview"
        description="On hand, held for customers, available, incoming on purchase orders, and what customers are still waiting for."
        actions={
          <>
            <Link
              href="/admin/stock"
              className="inline-flex items-center gap-2 h-9 px-3 rounded-md text-sm border border-[var(--jmn-line)] hover:bg-[#FAFAFA]"
            >
              Stock by warehouse
            </Link>
            <Link
              href="/admin/sourcing"
              className="inline-flex items-center gap-2 h-9 px-3 rounded-md text-sm border border-[var(--jmn-line)] hover:bg-[#FAFAFA]"
            >
              Sourcing queue
            </Link>
            <button
              type="button"
              onClick={() => setTick((t) => t + 1)}
              className="inline-flex items-center gap-2 h-9 px-3 rounded-md text-sm border border-[var(--jmn-line)] hover:bg-[#FAFAFA]"
            >
              <RefreshCw size={14} className={loading && !error ? "animate-spin" : ""} />
              Refresh
            </button>
          </>
        }
      />

      {error && (
        <div role="alert" className="mb-4 px-4 py-3 rounded-md bg-rose-50 ring-1 ring-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-1" role="tablist" aria-label="Filter stock">
        {FILTERS.map((f) => (
          <button
            key={f.key || "all"}
            type="button"
            role="tab"
            aria-selected={f.key === only}
            onClick={() => setOnly(f.key)}
            className={cn(
              "px-3 h-8 rounded-full text-[11px] tracking-[0.18em] uppercase ring-1",
              f.key === only
                ? "bg-navy text-cream ring-navy"
                : "bg-white text-ink/65 ring-[var(--jmn-line)] hover:text-navy",
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading && !error ? (
        <div className="bg-white border border-[var(--jmn-line)] rounded-lg p-12 grid place-items-center text-ink/45">
          <Loader2 size={20} className="animate-spin" />
        </div>
      ) : (
        <DataTable
          rows={data?.rows ?? []}
          columns={columns}
          rowKey={(r) => r.product_id}
          searchPlaceholder="Search by part name, part number, SKU…"
          searchAccessor={(r) => `${r.name} ${r.part_number} ${r.sku}`}
          pageSize={25}
          emptyTitle={only === "waiting" ? "No customers waiting." : only === "low" ? "Nothing is low." : "No stock yet."}
        />
      )}
    </>
  );
}
