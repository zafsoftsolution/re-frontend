"use client";

/**
 * Customers (billing parties): KPI strip from the receivables summary,
 * All / Companies / Individuals tabs, server-side search + filters, and a
 * table with balance (red when overdue), credit limit and last invoice.
 * Row → customer detail; row actions → Receive payment / Statement.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Download, FileText, Plus, RefreshCw, Search, Wallet, X } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import DataTable, { type Column } from "@/components/admin/DataTable";
import { useToast } from "@/context/FeedbackContext";
import { formatTaka } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  CUSTOMER_STATUS_LABEL,
  SEGMENT_LABEL,
  apiErrorMessage,
  customersApi,
  fmtDay,
  num,
  useApi,
  type CustomerListQuery,
  type CustomerListRow,
  type CustomerSegment,
  type CustomerStatus,
  type CustomerType,
} from "@/lib/customers";
import {
  BalanceCell,
  CustomerStatusBadge,
  ErrorBlock,
  KpiTile,
  LoadingBlock,
  Tabs,
  TypeBadge,
  btnCls,
  inputCls,
} from "@/components/admin/customers/CustomerBits";
import ReceivePaymentDialog from "@/components/admin/customers/ReceivePaymentDialog";
import { formatPhone } from "@/lib/phone";

type TabKey = "all" | "company" | "individual";

const TABS: { key: TabKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "company", label: "Companies" },
  { key: "individual", label: "Individuals" },
];

export default function AdminCustomers() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();

  const [tab, setTab] = useState<TabKey>("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<CustomerStatus | "">("");
  const [segment, setSegment] = useState<CustomerSegment | "">("");
  const [hasBalance, setHasBalance] = useState(params.get("filter") === "balance");
  const [overdue, setOverdue] = useState(params.get("filter") === "overdue");
  const [ordering, setOrdering] = useState("name");
  const [paying, setPaying] = useState<CustomerListRow | null>(null);
  const [exporting, setExporting] = useState(false);

  // Debounced server search (state only set in the timer callback).
  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput.trim()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const query: CustomerListQuery = {
    search,
    customer_type: tab === "all" ? "" : (tab as CustomerType),
    status,
    segment,
    has_balance: hasBalance,
    overdue,
    ordering,
  };
  const list = useApi(`customers:${JSON.stringify(query)}`, () => customersApi.list(query));
  const summary = useApi("receivables-summary", customersApi.receivablesSummary);

  const filtersActive = !!(search || status || segment || hasBalance || overdue);
  const rows = list.data ?? [];
  const shownBalance = rows.reduce((s, r) => s + num(r.balance), 0);

  function clearFilters() {
    setSearchInput("");
    setSearch("");
    setStatus("");
    setSegment("");
    setHasBalance(false);
    setOverdue(false);
  }

  const columns: Column<CustomerListRow>[] = [
    {
      key: "number",
      header: "Number",
      sortable: true,
      accessor: (r) => r.customer_number,
      render: (r) => (
        <Link
          href={`/admin/customers/${r.id}`}
          onClick={(e) => e.stopPropagation()}
          className="text-navy font-medium tabular whitespace-nowrap hover:underline"
        >
          {r.customer_number}
        </Link>
      ),
    },
    {
      key: "name",
      header: "Customer",
      sortable: true,
      accessor: (r) => r.name.toLowerCase(),
      render: (r) => (
        <div className="min-w-0 max-w-[280px]">
          <p className="text-sm text-navy font-medium truncate">{r.name}</p>
          <div className="flex items-center gap-2 mt-0.5 min-w-0">
            <TypeBadge type={r.customer_type} />
            {r.trade_name && <span className="text-[11px] text-ink/50 truncate">{r.trade_name}</span>}
          </div>
        </div>
      ),
    },
    {
      key: "contact",
      header: "Contact",
      render: (r) => {
        const c = r.primary_contact;
        return (
          <div className="min-w-0 max-w-[220px]">
            {c?.name && <p className="text-sm text-ink/85 truncate">{c.name}</p>}
            <p className="text-[12px] text-ink/55 tabular truncate">{formatPhone(c?.phone || r.phone) || "—"}</p>
          </div>
        );
      },
    },
    {
      key: "balance",
      header: "Balance",
      sortable: true,
      align: "right",
      accessor: (r) => num(r.balance),
      render: (r) => <BalanceCell balance={r.balance} overdue={r.overdue_amount} />,
    },
    {
      key: "credit",
      header: "Credit limit",
      sortable: true,
      align: "right",
      accessor: (r) => (r.credit_limit === null ? Number.MAX_SAFE_INTEGER : num(r.credit_limit)),
      render: (r) =>
        r.credit_limit === null ? (
          <span className="text-[12px] text-ink/40">No limit</span>
        ) : (
          <span
            className={cn(
              "tabular text-sm whitespace-nowrap",
              num(r.balance) > num(r.credit_limit) ? "text-amber-800 font-medium" : "text-ink/75",
            )}
            title={num(r.balance) > num(r.credit_limit) ? "Over credit limit" : undefined}
          >
            {formatTaka(r.credit_limit)}
          </span>
        ),
    },
    {
      key: "last_invoice",
      header: "Last invoice",
      sortable: true,
      accessor: (r) => r.last_invoice_at ?? "",
      render: (r) => (
        <span className="text-[12px] text-ink/65 tabular whitespace-nowrap">
          {r.last_invoice_at ? fmtDay(r.last_invoice_at) : "—"}
          {r.invoice_count > 0 && <span className="block text-[11px] text-ink/40">{r.invoice_count} invoices</span>}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      accessor: (r) => r.status,
      render: (r) => <CustomerStatusBadge status={r.status} />,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (r) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className={btnCls.icon}
            onClick={() => setPaying(r)}
            title="Receive payment"
            aria-label={`Receive payment from ${r.name}`}
          >
            <Wallet size={15} aria-hidden />
          </button>
          <Link
            href={`/admin/customers/${r.id}?tab=statement`}
            className={btnCls.icon}
            title="Statement"
            aria-label={`Statement for ${r.name}`}
          >
            <FileText size={15} aria-hidden />
          </Link>
        </div>
      ),
    },
  ];

  const sm = summary.data;

  return (
    <>
      <PageHeader
        eyebrow="People"
        title="Customers"
        description="Factories and individuals you sell to — balances, credit and statements."
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                list.reload();
                summary.reload();
              }}
              disabled={list.loading}
              className={btnCls.secondary}
            >
              <RefreshCw size={14} className={list.loading ? "animate-spin" : ""} aria-hidden />
              Refresh
            </button>
            <button
              type="button"
              disabled={exporting}
              onClick={async () => {
                setExporting(true);
                try {
                  const f = await customersApi.exportCsv(query);
                  toast.success("Exported", f);
                } catch (e) {
                  toast.error("Couldn't export", apiErrorMessage(e));
                } finally {
                  setExporting(false);
                }
              }}
              className={btnCls.secondary}
            >
              <Download size={14} aria-hidden />
              Export CSV
            </button>
            <Link href="/admin/customers/new" className={btnCls.primary}>
              <Plus size={14} aria-hidden />
              New customer
            </Link>
          </>
        }
      />

      {/* KPI strip */}
      <section aria-label="Receivables summary" className="mb-6 grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile
          label="Total receivable"
          loading={summary.loading && !sm}
          value={sm ? formatTaka(sm.total_receivable) : "—"}
        />
        <KpiTile
          label="Overdue"
          loading={summary.loading && !sm}
          tone={sm && num(sm.overdue) > 0 ? "danger" : undefined}
          value={sm ? formatTaka(sm.overdue) : "—"}
          hint={
            sm && num(sm.total_receivable) > 0
              ? `${Math.round((num(sm.overdue) / num(sm.total_receivable)) * 100)}% of receivable`
              : undefined
          }
        />
        <KpiTile
          label="Customers with balance"
          loading={summary.loading && !sm}
          value={sm ? sm.customers_with_balance.toLocaleString("en-IN") : "—"}
        />
        <KpiTile
          label="New this month"
          loading={summary.loading && !sm}
          value={sm ? sm.new_this_month.toLocaleString("en-IN") : "—"}
        />
      </section>
      {summary.error && !sm && (
        <p className="-mt-4 mb-4 text-[12px] text-ink/45">Summary unavailable: {summary.error}</p>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs idBase="cust" label="Customer type" tabs={TABS} value={tab} onChange={setTab} />
        {list.data && (
          <p className="text-[12px] text-ink/55 tabular" aria-live="polite">
            {rows.length.toLocaleString("en-IN")} customers · {formatTaka(shownBalance)} due
          </p>
        )}
      </div>

      {/* Filters */}
      <div className="mb-4 bg-white border border-[var(--jmn-line)] rounded-lg p-3 flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[240px] flex items-center gap-2 px-3 h-9 rounded-md bg-[#F4F5F7]">
          <Search size={14} className="text-ink/45" aria-hidden />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search number, name, phone, email, BIN, contact…"
            aria-label="Search customers"
            className="flex-1 bg-transparent outline-none text-sm placeholder:text-ink/40"
          />
        </div>
        <select
          aria-label="Status"
          value={status}
          onChange={(e) => setStatus(e.target.value as CustomerStatus | "")}
          className={cn(inputCls, "w-auto")}
        >
          <option value="">Any status</option>
          {(Object.keys(CUSTOMER_STATUS_LABEL) as CustomerStatus[]).map((s) => (
            <option key={s} value={s}>
              {CUSTOMER_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        <select
          aria-label="Segment"
          value={segment}
          onChange={(e) => setSegment(e.target.value as CustomerSegment | "")}
          className={cn(inputCls, "w-auto")}
        >
          <option value="">Any segment</option>
          {(Object.keys(SEGMENT_LABEL) as CustomerSegment[]).map((s) => (
            <option key={s} value={s}>
              {SEGMENT_LABEL[s]}
            </option>
          ))}
        </select>
        <label className="inline-flex items-center gap-2 h-9 px-3 rounded-md ring-1 ring-[var(--jmn-line)] text-sm text-ink/80 cursor-pointer">
          <input type="checkbox" checked={hasBalance} onChange={(e) => setHasBalance(e.target.checked)} />
          Has balance
        </label>
        <label className="inline-flex items-center gap-2 h-9 px-3 rounded-md ring-1 ring-[var(--jmn-line)] text-sm text-ink/80 cursor-pointer">
          <input type="checkbox" checked={overdue} onChange={(e) => setOverdue(e.target.checked)} />
          Overdue
        </label>
        <select
          aria-label="Sort by"
          value={ordering}
          onChange={(e) => setOrdering(e.target.value)}
          className={cn(inputCls, "w-auto")}
        >
          <option value="name">Name A–Z</option>
          <option value="-balance">Highest balance</option>
          <option value="-last_invoice_at">Recent invoice</option>
          <option value="-created_at">Newest</option>
        </select>
        {filtersActive && (
          <button type="button" onClick={clearFilters} className="inline-flex items-center gap-1 h-9 px-2 text-[12px] text-ink/60 hover:text-navy">
            <X size={13} aria-hidden /> Clear
          </button>
        )}
      </div>

      {list.error && (
        <div className="mb-4">
          <ErrorBlock message={`Couldn't load customers: ${list.error}`} onRetry={list.reload} />
        </div>
      )}

      {!list.data ? (
        list.error ? null : (
          <div className="bg-white border border-[var(--jmn-line)] rounded-lg">
            <LoadingBlock label="Loading customers" />
          </div>
        )
      ) : (
        <div className={cn("transition-opacity", list.loading && "opacity-60")} aria-busy={list.loading}>
          <DataTable<CustomerListRow>
            rows={rows}
            columns={columns}
            rowKey={(r) => r.id}
            searchable={false}
            pageSize={25}
            emptyTitle={filtersActive ? "No customers match these filters." : "No customers yet."}
            emptyDescription={
              filtersActive
                ? "Try clearing a filter or searching by phone."
                : "Add the factories and people you sell to, then track what they owe."
            }
            emptyAction={
              filtersActive ? (
                <button type="button" onClick={clearFilters} className={btnCls.secondary}>
                  Clear filters
                </button>
              ) : (
                <Link href="/admin/customers/new" className={btnCls.primary}>
                  <Plus size={14} aria-hidden /> New customer
                </Link>
              )
            }
            onRowClick={(r) => router.push(`/admin/customers/${r.id}`)}
          />
        </div>
      )}

      {paying && (
        <ReceivePaymentDialog
          customer={paying}
          onClose={() => setPaying(null)}
          onDone={() => {
            setPaying(null);
            list.reload();
            summary.reload();
          }}
        />
      )}
    </>
  );
}
