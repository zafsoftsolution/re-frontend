"use client";

/**
 * Customer detail: header + quick actions, KPI cards and tabs
 * Overview · Invoices · Payments · Statement · Contacts · Activity.
 */

import { use, useId, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Download,
  FileMinus2,
  FilePlus2,
  FileText,
  Loader2,
  Mail,
  Pencil,
  Phone,
  Plus,
  ReceiptText,
  Star,
  Trash2,
  Wallet,
} from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import AdminDialog from "@/components/admin/ui/AdminDialog";
import { PaymentPill } from "@/components/admin/sales/SalesBits";
import { useConfirm, useToast } from "@/context/FeedbackContext";
import { formatTaka, telHref } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { formatPhone, isValidPhone } from "@/lib/phone";
import {
  SEGMENT_LABEL,
  apiErrorMessage,
  customerAdjustmentsApi,
  customerPaymentsApi,
  customersApi,
  fmtDay,
  formatAddress,
  num,
  paymentMethodLabel,
  today,
  useApi,
  type AdjustmentKind,
  type CustomerContact,
  type CustomerContactInput,
  type CustomerDetail,
  type InvoiceFilter,
} from "@/lib/customers";
import {
  AgingTable,
  Card,
  CustomerStatusBadge,
  EmptyRow,
  ErrorBlock,
  FieldError,
  KpiTile,
  Label,
  LoadingBlock,
  Meta,
  Money,
  PostingBadge,
  TabPanel,
  Tabs,
  TypeBadge,
  btnCls,
  inputCls,
} from "@/components/admin/customers/CustomerBits";
import ReceivePaymentDialog from "@/components/admin/customers/ReceivePaymentDialog";
import { AdjustmentDialog, VoidDialog } from "@/components/admin/customers/ActionDialogs";
import StatementPanel from "@/components/admin/customers/StatementPanel";
import LoginAccountCard from "@/components/admin/customers/LoginAccountCard";

type TabKey = "overview" | "invoices" | "payments" | "statement" | "contacts" | "activity";
const TAB_KEYS: TabKey[] = ["overview", "invoices", "payments", "statement", "contacts", "activity"];

export default function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const search = useSearchParams();
  const initialTab = search.get("tab") as TabKey | null;
  const [tab, setTabState] = useState<TabKey>(initialTab && TAB_KEYS.includes(initialTab) ? initialTab : "overview");
  const [paying, setPaying] = useState<{ focusOrderId?: string; amount?: number } | null>(null);
  const [adjusting, setAdjusting] = useState<AdjustmentKind | null>(null);
  // Bumped after any money movement so every tab refetches.
  const [rev, setRev] = useState(0);

  const c = useApi(`customer:${id}:${rev}`, () => customersApi.get(id));

  function setTab(k: TabKey) {
    setTabState(k);
    router.replace(`/admin/customers/${id}${k === "overview" ? "" : `?tab=${k}`}`, { scroll: false });
  }

  function changed() {
    setRev((r) => r + 1);
  }

  const cust = c.data;

  if (!cust) {
    return (
      <>
        <PageHeader eyebrow="People · Customers" title={c.error ? "Customer not found" : "Customer"} />
        {c.error ? (
          <div className="space-y-4">
            <ErrorBlock message={c.error} onRetry={c.reload} />
            <Link href="/admin/customers" className="inline-flex items-center gap-2 text-sm text-navy hover:underline">
              <ArrowLeft size={14} aria-hidden /> Back to customers
            </Link>
          </div>
        ) : (
          <LoadingBlock label="Loading customer" />
        )}
      </>
    );
  }

  const k = cust.kpis;
  const avail = k.available_credit === null ? null : num(k.available_credit);

  return (
    <>
      <PageHeader
        eyebrow={`Customers · ${cust.customer_number}`}
        title={cust.name}
        description={cust.trade_name ? `Trading as ${cust.trade_name}` : undefined}
        actions={
          <>
            <Link href={`/admin/sales-orders/new?customer=${cust.id}`} className={btnCls.secondary}>
              <ReceiptText size={14} aria-hidden /> New sales order
            </Link>
            <button type="button" onClick={() => setPaying({})} className={btnCls.primary}>
              <Wallet size={14} aria-hidden /> Receive payment
            </button>
            <button type="button" onClick={() => setAdjusting("credit")} className={btnCls.secondary}>
              <FileMinus2 size={14} aria-hidden /> Credit / debit note
            </button>
            <button type="button" onClick={() => setTab("statement")} className={btnCls.secondary}>
              <FileText size={14} aria-hidden /> Statement
            </button>
            <Link href={`/admin/customers/${cust.id}/edit`} className={btnCls.secondary}>
              <Pencil size={14} aria-hidden /> Edit
            </Link>
          </>
        }
      />

      <div className="-mt-4 mb-5 flex flex-wrap items-center gap-2">
        <TypeBadge type={cust.customer_type} />
        <CustomerStatusBadge status={cust.status} />
        {cust.segment && (
          <span className="text-[10px] tracking-[0.18em] uppercase text-ink/55 px-2 py-0.5 rounded-full ring-1 ring-ink/15">
            {SEGMENT_LABEL[cust.segment] ?? cust.segment}
          </span>
        )}
        {cust.phone && (
          <a href={telHref(cust.phone)} className="inline-flex items-center gap-1 text-[12px] text-ink/65 hover:text-navy tabular">
            <Phone size={12} aria-hidden /> {formatPhone(cust.phone)}
          </a>
        )}
        {cust.email && (
          <a href={`mailto:${cust.email}`} className="inline-flex items-center gap-1 text-[12px] text-ink/65 hover:text-navy">
            <Mail size={12} aria-hidden /> {cust.email}
          </a>
        )}
        {c.loading && <Loader2 size={13} className="animate-spin text-ink/40" aria-label="Refreshing" />}
      </div>

      {cust.status !== "active" && (
        <div
          role="status"
          className={cn(
            "mb-5 px-4 py-3 rounded-md ring-1 text-sm flex items-start gap-3",
            cust.status === "blocked" ? "bg-rose-50 ring-rose-200 text-rose-900" : "bg-amber-50 ring-amber-200 text-amber-900",
          )}
        >
          <Ban size={16} className="shrink-0 mt-0.5" aria-hidden />
          <p>
            <span className="font-medium">{cust.status === "blocked" ? "Blocked." : "On credit hold."}</span>{" "}
            New sales orders are refused unless an admin overrides the hold. Payments can still be received.
          </p>
        </div>
      )}
      {cust.is_over_credit_limit && (
        <div role="status" className="mb-5 px-4 py-3 rounded-md ring-1 bg-amber-50 ring-amber-200 text-amber-900 text-sm flex items-start gap-3">
          <AlertTriangle size={16} className="shrink-0 mt-0.5" aria-hidden />
          <p>
            Balance {formatTaka(k.balance)} is over the credit limit of {formatTaka(k.credit_limit)}.
          </p>
        </div>
      )}

      {/* KPI cards */}
      <section aria-label="Account summary" className="mb-6 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        <KpiTile
          label="Balance"
          value={formatTaka(k.balance)}
          tone={num(k.balance) < 0 ? "success" : undefined}
          hint={num(k.balance) < 0 ? "In credit (advance)" : `Terms ${cust.payment_terms_days} days`}
        />
        <KpiTile label="Overdue" value={formatTaka(k.overdue)} tone={num(k.overdue) > 0 ? "danger" : undefined} />
        <KpiTile
          label="Available credit"
          value={avail === null ? "No limit" : formatTaka(avail)}
          tone={avail !== null && avail < 0 ? "warning" : undefined}
          hint={k.credit_limit !== null ? `Limit ${formatTaka(k.credit_limit)}` : undefined}
        />
        <KpiTile label="Total invoiced" value={formatTaka(k.total_invoiced)} hint={`${cust.invoice_count} invoices`} />
        <KpiTile
          label="Total paid"
          value={formatTaka(k.total_paid)}
          hint={
            k.last_payment
              ? `Last ${fmtDay(k.last_payment.date)} · ${formatTaka(k.last_payment.amount)}`
              : k.avg_days_to_pay !== null
              ? `Pays in ~${Math.round(k.avg_days_to_pay)} days`
              : "No payments yet"
          }
        />
      </section>

      <div className="mb-5">
        <Tabs
          idBase="cd"
          variant="underline"
          label="Customer sections"
          value={tab}
          onChange={setTab}
          tabs={[
            { key: "overview", label: "Overview" },
            { key: "invoices", label: "Invoices", count: cust.invoice_count || null },
            { key: "payments", label: "Payments" },
            { key: "statement", label: "Statement" },
            { key: "contacts", label: "Contacts", count: cust.contacts.length || null },
            { key: "activity", label: "Notes & activity" },
          ]}
        />
      </div>

      <TabPanel idBase="cd" tabKey={tab}>
        {tab === "overview" && <OverviewTab customer={cust} rev={rev} onTab={setTab} />}
        {tab === "invoices" && (
          <InvoicesTab
            customerId={cust.id}
            rev={rev}
            onReceive={(orderId, amount) => setPaying({ focusOrderId: orderId, amount })}
          />
        )}
        {tab === "payments" && <PaymentsTab customer={cust} rev={rev} onChanged={changed} onReceive={() => setPaying({})} />}
        {tab === "statement" && <StatementPanel key={rev} customer={cust} />}
        {tab === "contacts" && <ContactsTab customer={cust} onChanged={changed} />}
        {tab === "activity" && <ActivityTab customer={cust} rev={rev} onChanged={changed} />}
      </TabPanel>

      {paying && (
        <ReceivePaymentDialog
          customer={cust}
          focusOrderId={paying.focusOrderId}
          defaultAmount={paying.amount}
          onClose={() => setPaying(null)}
          onDone={() => {
            setPaying(null);
            changed();
          }}
        />
      )}
      {adjusting && (
        <AdjustmentDialog
          customer={cust}
          defaultKind={adjusting}
          onClose={() => setAdjusting(null)}
          onDone={() => {
            setAdjusting(null);
            changed();
          }}
        />
      )}
    </>
  );
}

// ─── Overview ───────────────────────────────────────────────────────────────

function OverviewTab({
  customer: c,
  rev,
  onTab,
}: {
  customer: CustomerDetail;
  rev: number;
  onTab: (k: TabKey) => void;
}) {
  const d = today();
  const aging = useApi(`aging:${c.id}:${rev}`, () => customersApi.statement(c.id, d, d));
  const activity = useApi(`activity:${c.id}:${rev}`, () => customersApi.activity(c.id));
  const billing = formatAddress(c.billing_address);
  const shipping = formatAddress(c.shipping_address);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1fr_1fr] gap-5">
      <Card title="Details">
        <dl className="divide-y divide-[var(--jmn-line)]">
          <Meta label="Number" value={<span className="tabular">{c.customer_number}</span>} />
          <Meta label={c.customer_type === "company" ? "Legal name" : "Name"} value={c.name} />
          {c.trade_name && <Meta label="Trade name" value={c.trade_name} />}
          <Meta
            label="Phone"
            value={
              <span className="tabular">
                {formatPhone(c.phone)}
                {c.alt_phone && <span className="block text-ink/55">{formatPhone(c.alt_phone)}</span>}
              </span>
            }
          />
          <Meta label="Email" value={c.email && <span className="break-all">{c.email}</span>} />
          {c.website && <Meta label="Website" value={c.website} />}
          {c.customer_type === "company" ? (
            <>
              <Meta label="BIN" value={<span className="tabular">{c.bin_number}</span>} />
              <Meta label="e-TIN" value={<span className="tabular">{c.tin_number}</span>} />
              <Meta label="Trade licence" value={c.trade_license_no} />
            </>
          ) : (
            <Meta label="NID (staff only)" value={<span className="tabular">{c.nid_number}</span>} />
          )}
          <Meta label="Billing address" value={billing} />
          <Meta label="Shipping address" value={shipping && shipping !== billing ? shipping : billing ? "Same as billing" : ""} />
          <Meta label="Payment terms" value={`${c.payment_terms_days} days`} />
          <Meta label="Credit limit" value={c.credit_limit === null ? "No limit" : formatTaka(c.credit_limit)} />
          {num(c.opening_balance) !== 0 && (
            <Meta label="Opening balance" value={`${formatTaka(c.opening_balance)} · ${fmtDay(c.opening_balance_date)}`} />
          )}
          <Meta label="Account manager" value={c.account_manager?.name} />
          <Meta label="Portal login" value={c.user ? c.user_email || "Linked" : "None"} />
          {c.tags.length > 0 && (
            <Meta
              label="Tags"
              value={
                <span className="inline-flex flex-wrap justify-end gap-1">
                  {c.tags.map((t) => (
                    <span key={t} className="px-2 h-5 inline-flex items-center rounded-full bg-navy/5 text-[11px] text-navy">
                      {t}
                    </span>
                  ))}
                </span>
              }
            />
          )}
        </dl>
      </Card>

      <div className="space-y-5">
        <Card title="Aging (today)">
          {aging.error ? (
            <ErrorBlock message={aging.error} onRetry={aging.reload} />
          ) : !aging.data ? (
            <LoadingBlock />
          ) : (
            <>
              <AgingTable aging={aging.data.aging} compact />
              {num(aging.data.unallocated_credit) > 0 && (
                <p className="mt-3 text-[12px] text-emerald-700">
                  {formatTaka(aging.data.unallocated_credit)} on-account credit not yet applied.
                </p>
              )}
            </>
          )}
        </Card>

        <Card
          title="Contacts"
          actions={
            <button type="button" onClick={() => onTab("contacts")} className="text-[11px] tracking-[0.16em] uppercase text-ink/55 hover:text-navy">
              Manage
            </button>
          }
        >
          {c.contacts.length === 0 ? (
            <p className="text-sm text-ink/50">No contacts yet.</p>
          ) : (
            <ul className="divide-y divide-[var(--jmn-line)]">
              {c.contacts.slice(0, 4).map((p) => (
                <li key={p.id} className="py-2 flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-sm text-navy">
                      {p.is_primary && <Star size={12} className="text-gold" aria-label="Primary" />}
                      {p.name}
                    </span>
                    {p.designation && <span className="block text-[11px] text-ink/50">{p.designation}</span>}
                  </span>
                  {p.phone && (
                    <a href={telHref(p.phone)} className="text-[12px] text-ink/65 hover:text-navy tabular">
                      {formatPhone(p.phone)}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>

        {c.user && <LoginAccountCard userId={c.user} />}

        <Card
          title="Recent activity"
          actions={
            <button type="button" onClick={() => onTab("activity")} className="text-[11px] tracking-[0.16em] uppercase text-ink/55 hover:text-navy">
              All
            </button>
          }
        >
          {activity.error ? (
            <ErrorBlock message={activity.error} onRetry={activity.reload} />
          ) : !activity.data ? (
            <LoadingBlock />
          ) : (
            <Timeline items={activity.data.slice(0, 6)} />
          )}
        </Card>
      </div>
    </div>
  );
}

// ─── Invoices ───────────────────────────────────────────────────────────────

function InvoicesTab({
  customerId,
  rev,
  onReceive,
}: {
  customerId: string;
  rev: number;
  onReceive: (orderId: string, amount: number) => void;
}) {
  const [filter, setFilter] = useState<InvoiceFilter>("open");
  const inv = useApi(`invoices:${customerId}:${filter}:${rev}`, () => customersApi.invoices(customerId, filter));
  const rows = inv.data ?? [];
  const totals = rows.reduce(
    (s, r) => ({ total: s.total + num(r.total), paid: s.paid + num(r.amount_paid), bal: s.bal + num(r.balance) }),
    { total: 0, paid: 0, bal: 0 },
  );

  return (
    <div className="space-y-4">
      <Tabs
        idBase="inv"
        label="Invoice filter"
        value={filter}
        onChange={setFilter}
        tabs={[
          { key: "open", label: "Open" },
          { key: "paid", label: "Paid" },
          { key: "all", label: "All" },
        ]}
      />
      {inv.error && <ErrorBlock message={inv.error} onRetry={inv.reload} />}
      <section className="bg-white border border-[var(--jmn-line)] rounded-lg overflow-hidden" aria-busy={inv.loading}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[820px]">
            <thead className="bg-[#FAFAFA] text-[10px] tracking-[0.16em] uppercase text-ink/55">
              <tr>
                <th scope="col" className="text-left font-medium px-4 py-2.5">Invoice</th>
                <th scope="col" className="text-left font-medium px-3 py-2.5">Invoiced</th>
                <th scope="col" className="text-left font-medium px-3 py-2.5">Due</th>
                <th scope="col" className="text-right font-medium px-3 py-2.5">Total</th>
                <th scope="col" className="text-right font-medium px-3 py-2.5">Paid</th>
                <th scope="col" className="text-right font-medium px-3 py-2.5">Balance</th>
                <th scope="col" className="text-left font-medium px-3 py-2.5">Status</th>
                <th scope="col" className="px-4 py-2.5"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className={cn(inv.loading && inv.data && "opacity-60")}>
              {!inv.data ? (
                <EmptyRow colSpan={8}>{inv.loading ? "Loading…" : "—"}</EmptyRow>
              ) : rows.length === 0 ? (
                <EmptyRow colSpan={8}>
                  {filter === "open" ? "Nothing outstanding — every invoice is paid." : "No invoices."}
                </EmptyRow>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} className="border-t border-[var(--jmn-line)] hover:bg-[#FAFAFA]">
                    <td className="px-4 py-2.5">
                      <Link href={`/admin/sales-orders/${r.id}`} className="text-navy font-medium hover:underline tabular">
                        {r.invoice_number || "—"}
                      </Link>
                      <span className="block text-[11px] text-ink/45 tabular">{r.order_number}</span>
                    </td>
                    <td className="px-3 py-2.5 text-ink/70 tabular whitespace-nowrap">{fmtDay(r.invoiced_at)}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span className={cn("tabular", r.days_overdue > 0 && num(r.balance) > 0 ? "text-rose-700" : "text-ink/70")}>
                        {fmtDay(r.due_date)}
                      </span>
                      {r.days_overdue > 0 && num(r.balance) > 0 && (
                        <span className="block text-[11px] text-rose-700/80">{r.days_overdue} days overdue</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right"><Money value={r.total} tone="plain" /></td>
                    <td className="px-3 py-2.5 text-right"><Money value={r.amount_paid} tone="muted" /></td>
                    <td className="px-3 py-2.5 text-right">
                      <Money value={r.balance} strong={num(r.balance) > 0} tone={r.days_overdue > 0 && num(r.balance) > 0 ? "danger" : num(r.balance) === 0 ? "muted" : "auto"} />
                    </td>
                    <td className="px-3 py-2.5"><PaymentPill status={r.payment_status || (num(r.balance) > 0 ? "pending" : "paid")} /></td>
                    <td className="px-4 py-2.5 text-right">
                      {num(r.balance) > 0 && (
                        <button
                          type="button"
                          onClick={() => onReceive(r.id, num(r.balance))}
                          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs border border-[var(--jmn-line)] text-navy hover:bg-white"
                        >
                          <Wallet size={12} aria-hidden /> Receive
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {rows.length > 0 && (
              <tfoot className="border-t-2 border-navy/15 bg-[#FAFAFA]">
                <tr>
                  <th scope="row" colSpan={3} className="px-4 py-2.5 text-left text-[11px] tracking-[0.16em] uppercase text-ink/60 font-medium">
                    {rows.length} invoices
                  </th>
                  <td className="px-3 py-2.5 text-right"><Money value={totals.total} strong tone="plain" /></td>
                  <td className="px-3 py-2.5 text-right"><Money value={totals.paid} tone="plain" /></td>
                  <td className="px-3 py-2.5 text-right"><Money value={totals.bal} strong /></td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>
    </div>
  );
}

// ─── Payments & notes ───────────────────────────────────────────────────────

function PaymentsTab({
  customer,
  rev,
  onChanged,
  onReceive,
}: {
  customer: CustomerDetail;
  rev: number;
  onChanged: () => void;
  onReceive: () => void;
}) {
  const toast = useToast();
  const pays = useApi(`payments:${customer.id}:${rev}`, () => customerPaymentsApi.list({ customer: customer.id }));
  const adjs = useApi(`adjustments:${customer.id}:${rev}`, () => customerAdjustmentsApi.list(customer.id));
  const [voiding, setVoiding] = useState<{ kind: "payment" | "adjustment"; id: string; number: string } | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <Card
        title="Money receipts"
        bodyClassName="p-0"
        actions={
          <button type="button" onClick={onReceive} className={btnCls.primary}>
            <Plus size={14} aria-hidden /> Receive payment
          </button>
        }
      >
        {pays.error && (
          <div className="p-4">
            <ErrorBlock message={pays.error} onRetry={pays.reload} />
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[760px]">
            <thead className="bg-[#FAFAFA] text-[10px] tracking-[0.16em] uppercase text-ink/55">
              <tr>
                <th scope="col" className="text-left font-medium px-4 py-2.5">Receipt</th>
                <th scope="col" className="text-left font-medium px-3 py-2.5">Date</th>
                <th scope="col" className="text-left font-medium px-3 py-2.5">Method</th>
                <th scope="col" className="text-left font-medium px-3 py-2.5">Applied to</th>
                <th scope="col" className="text-right font-medium px-3 py-2.5">Amount</th>
                <th scope="col" className="text-left font-medium px-3 py-2.5">Status</th>
                <th scope="col" className="px-4 py-2.5"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {!pays.data ? (
                <EmptyRow colSpan={7}>{pays.loading ? "Loading…" : "—"}</EmptyRow>
              ) : pays.data.length === 0 ? (
                <EmptyRow colSpan={7}>No payments received yet.</EmptyRow>
              ) : (
                pays.data.map((p) => (
                  <tr key={p.id} className={cn("border-t border-[var(--jmn-line)]", p.status === "void" && "text-ink/45")}>
                    <td className="px-4 py-2.5 tabular font-medium text-navy">{p.number}</td>
                    <td className="px-3 py-2.5 tabular whitespace-nowrap">{fmtDay(p.date)}</td>
                    <td className="px-3 py-2.5">
                      {paymentMethodLabel(p.method)}
                      {(p.reference || p.cheque_number) && (
                        <span className="block text-[11px] text-ink/45 tabular">{p.cheque_number ? `Chq ${p.cheque_number}` : p.reference}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-[12px]">
                      {p.allocations.length === 0 ? (
                        <span className="text-ink/45">—</span>
                      ) : (
                        p.allocations.map((a) => (
                          <span key={a.order} className="block tabular">
                            <Link href={`/admin/sales-orders/${a.order}`} className="text-navy hover:underline">
                              {a.invoice_number || a.order_number}
                            </Link>{" "}
                            <span className="text-ink/55">{formatTaka(a.amount)}</span>
                          </span>
                        ))
                      )}
                      {num(p.unallocated_amount) > 0 && p.status !== "void" && (
                        <span className="block text-emerald-700">Advance {formatTaka(p.unallocated_amount)}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Money value={p.amount} strong tone={p.status === "void" ? "muted" : "plain"} className={p.status === "void" ? "line-through" : ""} />
                    </td>
                    <td className="px-3 py-2.5">
                      <PostingBadge status={p.status} />
                      {p.status === "void" && p.void_reason && (
                        <span className="block text-[11px] text-ink/45 max-w-[180px] truncate" title={p.void_reason}>
                          {p.void_reason}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          className={btnCls.icon}
                          disabled={downloading === p.id}
                          onClick={async () => {
                            setDownloading(p.id);
                            try {
                              const f = await customerPaymentsApi.downloadReceipt(p.id, p.number);
                              toast.success("Receipt downloaded", f);
                            } catch (e) {
                              toast.error("Couldn't download receipt", apiErrorMessage(e));
                            } finally {
                              setDownloading(null);
                            }
                          }}
                          title="Money receipt PDF"
                          aria-label={`Download receipt ${p.number}`}
                        >
                          {downloading === p.id ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Download size={14} aria-hidden />}
                        </button>
                        {p.status !== "void" && (
                          <button
                            type="button"
                            className={cn(btnCls.icon, "hover:text-rose-700")}
                            onClick={() => setVoiding({ kind: "payment", id: p.id, number: p.number })}
                            title="Void"
                            aria-label={`Void receipt ${p.number}`}
                          >
                            <Ban size={14} aria-hidden />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Credit & debit notes" bodyClassName="p-0">
        {adjs.error && (
          <div className="p-4">
            <ErrorBlock message={adjs.error} onRetry={adjs.reload} />
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead className="bg-[#FAFAFA] text-[10px] tracking-[0.16em] uppercase text-ink/55">
              <tr>
                <th scope="col" className="text-left font-medium px-4 py-2.5">Note</th>
                <th scope="col" className="text-left font-medium px-3 py-2.5">Date</th>
                <th scope="col" className="text-left font-medium px-3 py-2.5">Reason</th>
                <th scope="col" className="text-right font-medium px-3 py-2.5">Amount</th>
                <th scope="col" className="text-left font-medium px-3 py-2.5">Status</th>
                <th scope="col" className="px-4 py-2.5"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {!adjs.data ? (
                <EmptyRow colSpan={6}>{adjs.loading ? "Loading…" : "—"}</EmptyRow>
              ) : adjs.data.length === 0 ? (
                <EmptyRow colSpan={6}>No credit or debit notes.</EmptyRow>
              ) : (
                adjs.data.map((a) => (
                  <tr key={a.id} className={cn("border-t border-[var(--jmn-line)]", a.status === "void" && "text-ink/45")}>
                    <td className="px-4 py-2.5">
                      <span className="flex items-center gap-1.5 tabular font-medium text-navy">
                        {a.kind === "credit" ? <FileMinus2 size={13} aria-hidden /> : <FilePlus2 size={13} aria-hidden />}
                        {a.number}
                      </span>
                      <span className="block text-[11px] text-ink/45">{a.kind === "credit" ? "Credit note" : "Debit note"}</span>
                    </td>
                    <td className="px-3 py-2.5 tabular whitespace-nowrap">{fmtDay(a.date)}</td>
                    <td className="px-3 py-2.5 text-ink/70 max-w-[280px]">
                      {a.reason}
                      {a.order_number && <span className="block text-[11px] text-ink/45 tabular">{a.order_number}</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Money value={a.kind === "credit" ? -num(a.amount) : a.amount} tone={a.status === "void" ? "muted" : "auto"} />
                    </td>
                    <td className="px-3 py-2.5"><PostingBadge status={a.status} /></td>
                    <td className="px-4 py-2.5 text-right">
                      {a.status !== "void" && (
                        <button
                          type="button"
                          className={cn(btnCls.icon, "hover:text-rose-700")}
                          onClick={() => setVoiding({ kind: "adjustment", id: a.id, number: a.number })}
                          title="Void"
                          aria-label={`Void ${a.number}`}
                        >
                          <Ban size={14} aria-hidden />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {voiding && (
        <VoidDialog
          title={`Void ${voiding.number}?`}
          description={
            voiding.kind === "payment"
              ? "The invoices it paid re-open and the customer's balance goes back up."
              : "The note's effect on the balance is reversed."
          }
          onClose={() => setVoiding(null)}
          onConfirm={async (reason) => {
            if (voiding.kind === "payment") await customerPaymentsApi.void(voiding.id, reason);
            else await customerAdjustmentsApi.void(voiding.id, reason);
            toast.success(`${voiding.number} voided`);
            setVoiding(null);
            onChanged();
          }}
        />
      )}
    </div>
  );
}

// ─── Contacts ───────────────────────────────────────────────────────────────

function ContactsTab({ customer, onChanged }: { customer: CustomerDetail; onChanged: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [editing, setEditing] = useState<CustomerContact | "new" | null>(null);

  async function makePrimary(p: CustomerContact) {
    try {
      await customersApi.contacts.update(customer.id, p.id, { is_primary: true });
      toast.success(`${p.name} is now the primary contact`);
      onChanged();
    } catch (e) {
      toast.error("Couldn't update contact", apiErrorMessage(e));
    }
  }

  async function remove(p: CustomerContact) {
    const ok = await confirm({ title: `Remove ${p.name}?`, tone: "danger", confirmLabel: "Remove" });
    if (!ok) return;
    try {
      await customersApi.contacts.remove(customer.id, p.id);
      toast.success("Contact removed");
      onChanged();
    } catch (e) {
      toast.error("Couldn't remove contact", apiErrorMessage(e));
    }
  }

  return (
    <Card
      title={`Contacts (${customer.contacts.length})`}
      bodyClassName="p-0"
      actions={
        <button type="button" onClick={() => setEditing("new")} className={btnCls.primary}>
          <Plus size={14} aria-hidden /> Add contact
        </button>
      }
    >
      {customer.contacts.length === 0 ? (
        <p className="p-6 text-sm text-ink/50">
          No contacts yet. Add the purchase manager or accounts person who receives statements.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--jmn-line)]">
          {customer.contacts.map((p) => (
            <li key={p.id} className="px-5 py-3 flex flex-wrap items-center gap-4">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm text-navy font-medium">
                  {p.name}
                  {p.is_primary && (
                    <span className="inline-flex items-center gap-1 text-[10px] tracking-[0.16em] uppercase text-gold">
                      <Star size={11} aria-hidden /> Primary
                    </span>
                  )}
                  {p.receives_statements && (
                    <span className="text-[10px] tracking-[0.16em] uppercase text-ink/50 ring-1 ring-ink/15 rounded-full px-2 py-0.5">
                      Statements
                    </span>
                  )}
                </p>
                <p className="text-[12px] text-ink/55">
                  {[p.designation, formatPhone(p.phone), p.email].filter(Boolean).join(" · ") || "—"}
                </p>
              </div>
              <div className="flex items-center gap-1">
                {p.phone && (
                  <a href={telHref(p.phone)} className={btnCls.icon} aria-label={`Call ${p.name}`} title="Call">
                    <Phone size={14} aria-hidden />
                  </a>
                )}
                {!p.is_primary && (
                  <button type="button" onClick={() => makePrimary(p)} className={btnCls.icon} aria-label={`Make ${p.name} primary`} title="Make primary">
                    <Star size={14} aria-hidden />
                  </button>
                )}
                <button type="button" onClick={() => setEditing(p)} className={btnCls.icon} aria-label={`Edit ${p.name}`} title="Edit">
                  <Pencil size={14} aria-hidden />
                </button>
                <button type="button" onClick={() => remove(p)} className={cn(btnCls.icon, "hover:text-rose-700")} aria-label={`Remove ${p.name}`} title="Remove">
                  <Trash2 size={14} aria-hidden />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <ContactDialog
          customerId={customer.id}
          contact={editing === "new" ? null : editing}
          firstContact={customer.contacts.length === 0}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            onChanged();
          }}
        />
      )}
    </Card>
  );
}

function ContactDialog({
  customerId,
  contact,
  firstContact,
  onClose,
  onSaved,
}: {
  customerId: string;
  contact: CustomerContact | null;
  firstContact: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const uid = useId();
  const toast = useToast();
  const [v, setV] = useState<CustomerContactInput>({
    name: contact?.name ?? "",
    designation: contact?.designation ?? "",
    phone: contact?.phone ?? "",
    email: contact?.email ?? "",
    is_primary: contact?.is_primary ?? firstContact,
    receives_statements: contact?.receives_statements ?? false,
    notes: contact?.notes ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    const e: Record<string, string> = {};
    if (!v.name.trim()) e.name = "Name is required.";
    if (v.phone.trim() && !isValidPhone(v.phone)) e.phone = "Not a valid phone number.";
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    setErr(null);
    try {
      if (contact) await customersApi.contacts.update(customerId, contact.id, v);
      else await customersApi.contacts.create(customerId, v);
      toast.success(contact ? "Contact saved" : "Contact added");
      onSaved();
    } catch (x) {
      setErr(apiErrorMessage(x));
    } finally {
      setSaving(false);
    }
  }

  const f = (k: keyof CustomerContactInput, label: string, type = "text", required = false) => (
    <div>
      <Label htmlFor={`${uid}-${k}`} required={required}>
        {label}
      </Label>
      <input
        id={`${uid}-${k}`}
        type={type}
        value={String(v[k])}
        onChange={(e) => setV({ ...v, [k]: e.target.value })}
        aria-invalid={!!errors[k]}
        className={inputCls}
        autoComplete="off"
      />
      <FieldError id={`${uid}-${k}-err`}>{errors[k]}</FieldError>
    </div>
  );

  return (
    <AdminDialog
      open
      onClose={onClose}
      title={contact ? "Edit contact" : "Add contact"}
      footer={
        <>
          <button type="button" onClick={onClose} className={btnCls.secondary}>
            Cancel
          </button>
          <button type="button" onClick={save} disabled={saving} className={btnCls.primary}>
            {saving && <Loader2 size={13} className="animate-spin" aria-hidden />}
            Save
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {err && <ErrorBlock message={err} />}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {f("name", "Name", "text", true)}
          {f("designation", "Designation")}
          <div>
            <Label htmlFor={`${uid}-phone`}>Phone</Label>
            <PhoneInput id={`${uid}-phone`} value={v.phone} onChange={(phone) => setV({ ...v, phone })} invalid={!!errors.phone} inputClassName={inputCls} />
            <FieldError id={`${uid}-phone-err`}>{errors.phone}</FieldError>
          </div>
          {f("email", "Email", "email")}
        </div>
        <div className="flex flex-wrap gap-4 text-sm text-ink/80">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={v.is_primary} onChange={(e) => setV({ ...v, is_primary: e.target.checked })} />
            Primary contact
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={v.receives_statements}
              onChange={(e) => setV({ ...v, receives_statements: e.target.checked })}
            />
            Receives statements
          </label>
        </div>
        <div>
          <Label htmlFor={`${uid}-notes`}>Notes</Label>
          <textarea
            id={`${uid}-notes`}
            rows={2}
            value={v.notes}
            onChange={(e) => setV({ ...v, notes: e.target.value })}
            className={cn(inputCls, "h-auto py-2")}
          />
        </div>
      </div>
    </AdminDialog>
  );
}

// ─── Notes & activity ───────────────────────────────────────────────────────

function ActivityTab({
  customer,
  rev,
  onChanged,
}: {
  customer: CustomerDetail;
  rev: number;
  onChanged: () => void;
}) {
  const toast = useToast();
  const uid = useId();
  const act = useApi(`activity:${customer.id}:${rev}`, () => customersApi.activity(customer.id));
  const [notes, setNotes] = useState(customer.notes);
  const [saving, setSaving] = useState(false);
  const dirty = notes !== customer.notes;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-5">
      <Card title="Activity">
        {act.error ? (
          <ErrorBlock message={act.error} onRetry={act.reload} />
        ) : !act.data ? (
          <LoadingBlock />
        ) : (
          <Timeline items={act.data} />
        )}
      </Card>
      <Card title="Internal notes">
        <label htmlFor={`${uid}-notes`} className="sr-only">
          Internal notes
        </label>
        <textarea
          id={`${uid}-notes`}
          rows={10}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Who to chase, preferred payment day, cheque habits… Staff only."
          className={cn(inputCls, "h-auto py-2")}
        />
        <div className="mt-3 flex justify-end gap-2">
          {dirty && (
            <button type="button" onClick={() => setNotes(customer.notes)} className={btnCls.secondary}>
              Discard
            </button>
          )}
          <button
            type="button"
            disabled={!dirty || saving}
            onClick={async () => {
              setSaving(true);
              try {
                await customersApi.update(customer.id, { notes });
                toast.success("Notes saved");
                onChanged();
              } catch (e) {
                toast.error("Couldn't save notes", apiErrorMessage(e));
              } finally {
                setSaving(false);
              }
            }}
            className={btnCls.primary}
          >
            {saving && <Loader2 size={13} className="animate-spin" aria-hidden />}
            Save notes
          </button>
        </div>
      </Card>
    </div>
  );
}

const KIND_TONE: Record<string, string> = {
  invoice: "bg-blue-500",
  payment: "bg-emerald-500",
  credit_note: "bg-indigo-500",
  debit_note: "bg-amber-500",
  return: "bg-rose-400",
  refund: "bg-rose-500",
  note: "bg-ink/40",
};

function Timeline({ items }: { items: { id: string; date: string; kind: string; title: string; description: string; amount: string | null; link_id: string | null; actor: string }[] }) {
  if (items.length === 0) return <p className="text-sm text-ink/50">Nothing yet.</p>;
  return (
    <ol className="relative border-l border-[var(--jmn-line)] ml-1.5 space-y-4">
      {items.map((a) => (
        <li key={a.id} className="pl-5 relative">
          <span
            className={cn("absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-white", KIND_TONE[a.kind] ?? "bg-ink/30")}
            aria-hidden
          />
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="text-sm text-navy">
              {a.kind === "invoice" && a.link_id ? (
                <Link href={`/admin/sales-orders/${a.link_id}`} className="hover:underline">
                  {a.title}
                </Link>
              ) : (
                a.title || a.kind.replace(/_/g, " ")
              )}
            </p>
            {a.amount !== null && <Money value={a.amount} className="text-sm" />}
          </div>
          {a.description && <p className="text-[12px] text-ink/60">{a.description}</p>}
          <p className="text-[11px] text-ink/40 tabular">
            {fmtDay(a.date)}
            {a.actor ? ` · ${a.actor}` : ""}
          </p>
        </li>
      ))}
    </ol>
  );
}
