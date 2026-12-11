"use client";

/**
 * Payments received — the money-receipt register across all customers.
 * Filters: customer, method, status, date range (presets incl. BD FY).
 * Totals for what's on screen; receipt PDF and void per row.
 */

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Ban, Download, Loader2, Plus, RefreshCw, X } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import DataTable, { type Column } from "@/components/admin/DataTable";
import { useToast } from "@/context/FeedbackContext";
import { formatTaka } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  PAYMENT_METHODS,
  PERIOD_PRESETS,
  apiErrorMessage,
  customerPaymentsApi,
  fiscalYearLabel,
  fiscalYearStart,
  fmtDay,
  num,
  paymentMethodLabel,
  presetRange,
  useApi,
  type CustomerListRow,
  type CustomerPayment,
  type PaymentListQuery,
  type PeriodPreset,
  type PostingStatus,
} from "@/lib/customers";
import {
  ErrorBlock,
  KpiTile,
  Label,
  LoadingBlock,
  Money,
  PostingBadge,
  btnCls,
  inputCls,
} from "@/components/admin/customers/CustomerBits";
import CustomerPicker from "@/components/admin/customers/CustomerPicker";
import ReceivePaymentDialog from "@/components/admin/customers/ReceivePaymentDialog";
import { VoidDialog } from "@/components/admin/customers/ActionDialogs";

type Period = PeriodPreset | "all";

export default function CustomerPaymentsPage() {
  const toast = useToast();
  const params = useSearchParams();
  const [customer, setCustomer] = useState<Pick<CustomerListRow, "id" | "name" | "customer_number"> | null>(
    params.get("customer") ? { id: params.get("customer")!, name: params.get("name") || "Selected customer", customer_number: "" } : null,
  );
  const [method, setMethod] = useState("");
  const [status, setStatus] = useState<PostingStatus | "">("posted");
  const [period, setPeriod] = useState<Period>("this_month");
  const initial = presetRange("this_month");
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [receiving, setReceiving] = useState(false);
  const [voiding, setVoiding] = useState<CustomerPayment | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);

  const query: PaymentListQuery = {
    customer: customer?.id,
    method,
    status,
    date_from: period === "all" ? "" : from,
    date_to: period === "all" ? "" : to,
  };
  const list = useApi(`payments:${JSON.stringify(query)}`, () => customerPaymentsApi.list(query));
  const rows = list.data ?? [];
  const posted = rows.filter((r) => r.status === "posted");
  const total = posted.reduce((s, r) => s + num(r.amount), 0);
  const unapplied = posted.reduce((s, r) => s + num(r.unallocated_amount), 0);
  const byMethod = posted.reduce<Record<string, number>>((m, r) => {
    m[r.method] = (m[r.method] ?? 0) + num(r.amount);
    return m;
  }, {});
  const topMethod = Object.entries(byMethod).sort((a, b) => b[1] - a[1])[0];

  function choosePeriod(p: Period) {
    setPeriod(p);
    if (p !== "custom" && p !== "all") {
      const r = presetRange(p);
      setFrom(r.from);
      setTo(r.to);
    }
  }

  const fyStart = fiscalYearStart(new Date());

  const columns: Column<CustomerPayment>[] = [
    {
      key: "number",
      header: "Receipt #",
      sortable: true,
      accessor: (r) => r.number,
      render: (r) => <span className={cn("tabular font-medium whitespace-nowrap", r.status === "void" ? "text-ink/45" : "text-navy")}>{r.number}</span>,
    },
    {
      key: "date",
      header: "Date",
      sortable: true,
      accessor: (r) => r.date,
      render: (r) => <span className="tabular text-ink/75 whitespace-nowrap">{fmtDay(r.date)}</span>,
    },
    {
      key: "customer",
      header: "Customer",
      sortable: true,
      accessor: (r) => r.customer.name.toLowerCase(),
      render: (r) => (
        <div className="min-w-0 max-w-[240px]">
          <Link href={`/admin/customers/${r.customer.id}`} className="text-sm text-navy hover:underline truncate block">
            {r.customer.name || "—"}
          </Link>
          <span className="text-[11px] text-ink/45 tabular">{r.customer.customer_number}</span>
        </div>
      ),
    },
    {
      key: "method",
      header: "Method",
      sortable: true,
      accessor: (r) => r.method,
      render: (r) => (
        <div className="text-sm">
          {paymentMethodLabel(r.method)}
          {(r.reference || r.cheque_number || r.bank_name) && (
            <span className="block text-[11px] text-ink/45 tabular truncate max-w-[180px]">
              {[r.bank_name, r.cheque_number ? `Chq ${r.cheque_number}` : "", r.reference].filter(Boolean).join(" · ")}
            </span>
          )}
        </div>
      ),
    },
    {
      key: "applied",
      header: "Applied to",
      render: (r) =>
        r.allocations.length === 0 ? (
          <span className="text-[12px] text-emerald-700">{r.status === "void" ? "—" : "Advance"}</span>
        ) : (
          <span className="text-[12px] text-ink/65 tabular">
            {r.allocations
              .slice(0, 2)
              .map((a) => a.invoice_number || a.order_number)
              .join(", ")}
            {r.allocations.length > 2 && ` +${r.allocations.length - 2}`}
            {num(r.unallocated_amount) > 0 && r.status !== "void" && (
              <span className="block text-emerald-700">+ {formatTaka(r.unallocated_amount)} advance</span>
            )}
          </span>
        ),
    },
    {
      key: "amount",
      header: "Amount",
      sortable: true,
      align: "right",
      accessor: (r) => num(r.amount),
      render: (r) => (
        <Money value={r.amount} strong tone={r.status === "void" ? "muted" : "plain"} className={r.status === "void" ? "line-through" : ""} />
      ),
    },
    {
      key: "status",
      header: "Status",
      sortable: true,
      accessor: (r) => r.status,
      render: (r) => <PostingBadge status={r.status} />,
    },
    {
      key: "received_by",
      header: "By",
      render: (r) => <span className="text-[12px] text-ink/55">{r.received_by || "—"}</span>,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (r) => (
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            className={btnCls.icon}
            disabled={downloading === r.id}
            onClick={async () => {
              setDownloading(r.id);
              try {
                const f = await customerPaymentsApi.downloadReceipt(r.id, r.number);
                toast.success("Receipt downloaded", f);
              } catch (e) {
                toast.error("Couldn't download receipt", apiErrorMessage(e));
              } finally {
                setDownloading(null);
              }
            }}
            title="Money receipt PDF"
            aria-label={`Download receipt ${r.number}`}
          >
            {downloading === r.id ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Download size={14} aria-hidden />}
          </button>
          {r.status !== "void" && (
            <button
              type="button"
              className={cn(btnCls.icon, "hover:text-rose-700")}
              onClick={() => setVoiding(r)}
              title="Void"
              aria-label={`Void receipt ${r.number}`}
            >
              <Ban size={14} aria-hidden />
            </button>
          )}
        </div>
      ),
    },
  ];

  const filtersActive = !!(customer || method || status !== "posted" || period !== "this_month");

  return (
    <>
      <PageHeader
        eyebrow="Sales"
        title="Payments received"
        description="Money receipts from customers — cash, bank, mobile banking and cheques."
        actions={
          <>
            <button type="button" onClick={list.reload} disabled={list.loading} className={btnCls.secondary}>
              <RefreshCw size={14} className={list.loading ? "animate-spin" : ""} aria-hidden />
              Refresh
            </button>
            <button type="button" onClick={() => setReceiving(true)} className={btnCls.primary}>
              <Plus size={14} aria-hidden />
              Receive payment
            </button>
          </>
        }
      />

      <section aria-label="Totals" className="mb-6 grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile label="Received" loading={!list.data && list.loading} value={formatTaka(total)} hint={`${posted.length} receipts`} />
        <KpiTile label="Unapplied (advance)" loading={!list.data && list.loading} value={formatTaka(unapplied)} tone={unapplied > 0 ? "success" : undefined} />
        <KpiTile
          label="Top method"
          loading={!list.data && list.loading}
          value={topMethod ? paymentMethodLabel(topMethod[0]) : "—"}
          hint={topMethod ? formatTaka(topMethod[1]) : undefined}
        />
        <KpiTile label="Voided" loading={!list.data && list.loading} value={String(rows.length - posted.length)} hint={status === "posted" ? "Hidden by status filter" : undefined} />
      </section>

      <div className="mb-4 bg-white border border-[var(--jmn-line)] rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Period">
          {[...PERIOD_PRESETS, { value: "all" as const, label: "All time" }].map((p) => (
            <button
              key={p.value}
              type="button"
              role="radio"
              aria-checked={period === p.value}
              onClick={() => choosePeriod(p.value)}
              className={cn(
                "h-8 px-3 rounded-full text-[11px] tracking-[0.12em] uppercase ring-1",
                period === p.value ? "bg-navy text-cream ring-navy" : "bg-white text-ink/65 ring-[var(--jmn-line)] hover:text-navy",
              )}
            >
              {p.value === "this_fy" ? fiscalYearLabel(fyStart) : p.value === "last_fy" ? fiscalYearLabel(fyStart - 1) : p.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] gap-3 items-end">
          <div>
            <Label htmlFor="cp-customer">Customer</Label>
            <CustomerPicker id="cp-customer" value={customer} onChange={setCustomer} compact placeholder="All customers — search to filter" />
          </div>
          <div>
            <Label htmlFor="cp-method">Method</Label>
            <select id="cp-method" value={method} onChange={(e) => setMethod(e.target.value)} className={inputCls}>
              <option value="">Any</option>
              {PAYMENT_METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="cp-status">Status</Label>
            <select id="cp-status" value={status} onChange={(e) => setStatus(e.target.value as PostingStatus | "")} className={inputCls}>
              <option value="posted">Posted</option>
              <option value="void">Void</option>
              <option value="">Any</option>
            </select>
          </div>
          <div>
            <Label htmlFor="cp-from">From</Label>
            <input
              id="cp-from"
              type="date"
              value={period === "all" ? "" : from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPeriod("custom");
              }}
              className={inputCls}
            />
          </div>
          <div>
            <Label htmlFor="cp-to">To</Label>
            <input
              id="cp-to"
              type="date"
              value={period === "all" ? "" : to}
              onChange={(e) => {
                setTo(e.target.value);
                setPeriod("custom");
              }}
              className={inputCls}
            />
          </div>
          {filtersActive ? (
            <button
              type="button"
              onClick={() => {
                setCustomer(null);
                setMethod("");
                setStatus("posted");
                choosePeriod("this_month");
              }}
              className="inline-flex items-center gap-1 h-9 px-2 text-[12px] text-ink/60 hover:text-navy"
            >
              <X size={13} aria-hidden /> Reset
            </button>
          ) : (
            <span />
          )}
        </div>
      </div>

      {list.error && (
        <div className="mb-4">
          <ErrorBlock message={`Couldn't load payments: ${list.error}`} onRetry={list.reload} />
        </div>
      )}

      {!list.data ? (
        list.error ? null : (
          <div className="bg-white border border-[var(--jmn-line)] rounded-lg">
            <LoadingBlock label="Loading payments" />
          </div>
        )
      ) : (
        <div className={cn("transition-opacity", list.loading && "opacity-60")} aria-busy={list.loading}>
          <DataTable<CustomerPayment>
            rows={rows}
            columns={columns}
            rowKey={(r) => r.id}
            searchPlaceholder="Filter by receipt #, customer, reference…"
            searchAccessor={(r) =>
              `${r.number} ${r.customer.name} ${r.customer.customer_number} ${r.reference} ${r.cheque_number} ${r.bank_name}`
            }
            pageSize={25}
            emptyTitle="No payments in this period."
            emptyDescription="Change the period or record a payment."
            emptyAction={
              <button type="button" onClick={() => setReceiving(true)} className={btnCls.primary}>
                <Plus size={14} aria-hidden /> Receive payment
              </button>
            }
          />
        </div>
      )}

      {receiving && (
        <ReceivePaymentDialog
          customer={customer && customer.customer_number ? customer : null}
          onClose={() => setReceiving(false)}
          onDone={() => {
            setReceiving(false);
            list.reload();
          }}
        />
      )}
      {voiding && (
        <VoidDialog
          title={`Void ${voiding.number}?`}
          description={`${voiding.customer.name} · ${formatTaka(voiding.amount)}. The invoices it paid re-open.`}
          onClose={() => setVoiding(null)}
          onConfirm={async (reason) => {
            await customerPaymentsApi.void(voiding.id, reason);
            toast.success(`${voiding.number} voided`);
            setVoiding(null);
            list.reload();
          }}
        />
      )}
    </>
  );
}
