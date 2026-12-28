"use client";

import { Fragment, use, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Ban,
  Boxes,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  ClipboardCheck,
  FileCheck2,
  History,
  Link2,
  Loader2,
  Lock,
  PackagePlus,
  RefreshCw,
  RotateCcw,
  Truck,
  Wallet,
  XCircle,
} from "lucide-react";
import {
  DjangoApiError,
  djangoAdmin,
  type SalesLine,
  type SalesOrderItemPatch,
  type SalesOrderShape,
  type SupplierShape,
} from "@/lib/django-admin";
import PageHeader from "@/components/admin/PageHeader";
import CreateOrderReturn from "@/components/admin/CreateOrderReturn";
import AdminDialog from "@/components/admin/ui/AdminDialog";
import { useConfirm, useToast } from "@/context/FeedbackContext";
import {
  ActionBtn,
  Callout,
  DocStyles,
  DocumentActions,
  Field,
  KPI,
  Meta,
  ProductQuickSearch,
  Row,
  UnitInput,
  fmtDate,
  fmtMoney,
  normalizeUnit,
} from "@/components/admin/doc";
import {
  FulfilmentPill,
  IssueBadges,
  OrderStatusPill,
  PaymentPill,
  SALES_PAYMENT_METHODS,
  paymentMethodLabel,
} from "@/components/admin/sales/SalesBits";
import CreateSourcingPosDialog from "@/components/admin/sales/CreateSourcingPosDialog";
import InvoiceDatesDialog, { IssueInvoiceDialog } from "@/components/admin/sales/InvoiceDatesDialog";
import LinkChallanDialog from "@/components/admin/sales/LinkChallanDialog";
import ReceivePaymentDialog from "@/components/admin/customers/ReceivePaymentDialog";
import { daysPastDue, fmtDay, salesOrderReceivable, today } from "@/lib/customers";
import { productIdentLine } from "@/lib/admin/products";
import { cn } from "@/lib/utils";
import { formatPhone } from "@/lib/phone";
import {
  challanAnchorId,
  challanInvoiceLabel,
  challanPdfPath,
  challanUnits,
  heldUnits,
  postedChallans,
} from "@/lib/challans";

const CCY = "BDT";

function apiMsg(e: unknown): string {
  if (e instanceof DjangoApiError && e.code === "invoice_locked") {
    return "The invoice is issued — quantity, price and customer are locked.";
  }
  return (e as Error)?.message || "Something went wrong.";
}

function lineName(l: SalesLine): string {
  return l.product?.name || l.product_name || "Unnamed part";
}

function lineIdent(l: SalesLine): string {
  if (l.product) return productIdentLine({ part_number: l.product.part_number, sku: l.product.sku });
  return l.part_number_text || "";
}

// ─────────────────────────────────────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────────────────────────────────────

export default function SalesOrderDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const confirm = useConfirm();
  const toast = useToast();

  const [so, setSo] = useState<SalesOrderShape | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [suppliers, setSuppliers] = useState<SupplierShape[]>([]);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  // Deliver (challan) mode, keyed by order-item id.
  const [deliverMode, setDeliverMode] = useState(false);
  const [deliverQty, setDeliverQty] = useState<Record<string, number>>({});
  const [deliveredTo, setDeliveredTo] = useState("");
  const [deliverNotes, setDeliverNotes] = useState("");
  const [deliverDate, setDeliverDate] = useState("");

  const [sourcingOpen, setSourcingOpen] = useState(false);
  const [markPaidOpen, setMarkPaidOpen] = useState(false);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);
  const [datesOpen, setDatesOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);

  // State only set in promise callbacks (react-hooks/set-state-in-effect).
  function load() {
    return djangoAdmin.salesOrders
      .get(id)
      .then(
        (data) => {
          setError(null);
          setSo(data);
        },
        (e) => setError((e as Error).message),
      )
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    djangoAdmin.suppliers.list({ page_size: 200, status: "active" }).then(
      (data) => {
        const d = data as { results: SupplierShape[] } | SupplierShape[];
        setSuppliers(Array.isArray(d) ? d : d.results);
      },
      () => {},
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // `#challans` / `#challan-{id}` links (challans register, invoice chips):
  // the section only exists once the order has loaded, so scroll then.
  const loaded = so !== null;
  useEffect(() => {
    if (!loaded || typeof window === "undefined") return;
    const hash = window.location.hash.slice(1);
    if (!hash) return;
    const t = window.setTimeout(() => {
      document.getElementById(decodeURIComponent(hash))?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
    return () => window.clearTimeout(t);
  }, [loaded]);

  async function deliverHeld() {
    if (!so) return;
    const n = heldUnits(so.items);
    const ok = await confirm({
      title: `Deliver ${n} unit${n === 1 ? "" : "s"} now?`,
      description:
        "Posts one delivery challan for everything held for this order. Stock leaves the warehouse now.",
      confirmLabel: "Post challan",
      cancelLabel: "Not now",
    });
    if (!ok) return;
    const before = new Set(so.challans.map((c) => c.id));
    setBusy("deliver-held");
    try {
      const out = await djangoAdmin.salesOrders.deliverHeld(so.id, {
        delivered_to: so.customer.company || so.customer.name || "",
      });
      setSo(out);
      const ch = out.challans.find((c) => !before.has(c.id));
      toast.success(
        ch ? `Challan ${ch.number} created` : "Delivery posted",
        `${challanUnits(ch ?? { items: [] }) || n} unit(s) delivered · stock updated`,
      );
    } catch (e) {
      toast.error("Couldn't post delivery", apiMsg(e));
    } finally {
      setBusy(null);
    }
  }

  async function run(key: string, fn: () => Promise<unknown>, ok?: string) {
    setBusy(key);
    try {
      const out = await fn();
      if (out && typeof out === "object" && "order_number" in out && "items" in out) {
        setSo(out as SalesOrderShape);
      } else {
        await load();
      }
      if (ok) toast.success(ok);
      return true;
    } catch (e) {
      toast.error("Action failed", apiMsg(e));
      return false;
    } finally {
      setBusy(null);
    }
  }

  function startDeliver() {
    if (!so) return;
    const seed: Record<string, number> = {};
    for (const l of so.items) seed[l.id] = l.qty_held;
    setDeliverQty(seed);
    setDeliveredTo(so.customer.company || so.customer.name || "");
    setDeliverNotes("");
    setDeliverDate(today());
    setDeliverMode(true);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function postChallan() {
    if (!so) return;
    const items = so.items
      .filter((l) => (deliverQty[l.id] ?? 0) > 0)
      .map((l) => ({ order_item: l.id, quantity: deliverQty[l.id]! }));
    if (items.length === 0) {
      toast.error("Set a quantity on at least one line");
      return;
    }
    setBusy("deliver");
    try {
      const ch = await djangoAdmin.deliveryChallans.create({
        order: so.id,
        items,
        notes: deliverNotes,
        delivered_to: deliveredTo,
        challan_date: deliverDate || undefined,
        post: true,
      });
      setDeliverMode(false);
      await load();
      toast.success("Delivery posted", `${ch.number} · stock updated`);
    } catch (e) {
      toast.error("Couldn't post delivery", apiMsg(e));
    } finally {
      setBusy(null);
    }
  }

  if (loading && !so) {
    return (
      <div className="grid place-items-center py-24 text-ink/45">
        <Loader2 size={20} className="animate-spin" />
      </div>
    );
  }

  if (!so) {
    return (
      <>
        <PageHeader title="Not found" eyebrow="Sales" />
        <p className="text-ink/55">{error || "Sales order not found."}</p>
        <Link
          href="/admin/sales-orders"
          className="inline-flex items-center gap-2 mt-4 text-sm text-navy hover:underline"
        >
          <ArrowLeft size={14} /> Back to list
        </Link>
      </>
    );
  }

  const cancelled = so.status === "cancelled";
  const units = so.items.reduce((s, l) => s + l.quantity, 0);
  const delivered = so.items.reduce((s, l) => s + l.qty_delivered, 0);
  const held = so.items.reduce((s, l) => s + l.qty_held, 0);
  const unsourced = so.items.reduce((s, l) => s + l.qty_unsourced, 0);
  const progress = units > 0 ? Math.round((delivered / units) * 100) : 0;
  const revenue = Number(so.cost_total) + Number(so.margin_total);
  const marginPct = revenue > 0 ? (Number(so.margin_total) / revenue) * 100 : null;
  const canDeliver = !cancelled && held > 0;
  const canSource = !cancelled && unsourced > 0;
  const canLinkChallan = !cancelled && !!so.invoice_number && delivered < units;
  const isChallanOnly = so.challan_only && !so.invoice_number;
  const isPaid = so.payment_status === "paid";
  const rec = salesOrderReceivable(so);
  const canReceive = !cancelled && !isPaid && !!rec.customerRef;
  const overdueDays = rec.balance_due > 0 ? daysPastDue(rec.due_date) : 0;

  return (
    <>
      <PageHeader
        eyebrow={so.customer.company || so.customer.name || "Sales order"}
        title={so.order_number}
        description={`Created ${fmtDate(so.created_at)}${so.invoice_number ? ` · Invoice ${so.invoice_number}${so.invoice_date ? ` dated ${fmtDay(so.invoice_date)}` : ""}` : ""}.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {so.locked && (
              <span
                className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-navy/5 ring-1 ring-navy/15 text-[10px] tracking-[0.18em] uppercase text-navy"
                title="Invoice issued: quantity, price and customer are locked"
              >
                <Lock size={11} /> Locked
              </span>
            )}
            <button
              type="button"
              onClick={() => load()}
              className="inline-flex items-center gap-2 h-9 px-3 rounded-md text-sm border border-[var(--jmn-line)] hover:bg-[#FAFAFA]"
            >
              <RefreshCw size={14} />
              Refresh
            </button>
            <Link
              href="/admin/sales-orders"
              className="inline-flex items-center gap-2 h-9 px-3 rounded-md text-sm border border-[var(--jmn-line)] hover:bg-[#FAFAFA]"
            >
              <ArrowLeft size={14} />
              Back
            </Link>
          </div>
        }
      />

      {isChallanOnly && !cancelled && <ChallanOnlyBanner so={so} />}

      {!deliverMode && (
        <StatusCallout
          so={so}
          unsourced={unsourced}
          held={held}
          onSource={() => setSourcingOpen(true)}
          onDeliver={startDeliver}
          onMarkPaid={() => (canReceive ? setReceiveOpen(true) : setMarkPaidOpen(true))}
          payLabel={canReceive ? "Receive payment" : "Mark paid"}
        />
      )}

      {/* KPI strip */}
      <section className="mb-6 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        <KPI
          label="Total"
          value={
            <span className="text-lg font-semibold text-navy tabular">{fmtMoney(so.total, CCY)}</span>
          }
        />
        <KPI
          label="Delivered"
          value={
            <div className="space-y-1.5 w-full">
              <div className="flex items-baseline justify-between">
                <span className="text-lg font-semibold text-navy tabular">
                  {delivered} / {units}
                </span>
                <span className="text-xs text-ink/55 tabular">{progress}%</span>
              </div>
              <div
                className="h-1.5 rounded-full bg-[#F4F5F7] overflow-hidden"
                role="progressbar"
                aria-valuenow={progress}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Units delivered"
              >
                <div className="h-full bg-emerald-500 transition-[width]" style={{ width: `${progress}%` }} />
              </div>
            </div>
          }
        />
        <KPI
          label={
            <span className="inline-flex items-center gap-2">
              Margin
              {!so.cost_is_final && (
                <span className="tracking-[0.14em] text-amber-700 normal-case">provisional</span>
              )}
            </span>
          }
          value={
            <span
              className={cn(
                "text-lg font-semibold tabular",
                Number(so.margin_total) < 0 ? "text-rose-700" : "text-navy",
              )}
            >
              {fmtMoney(so.margin_total, CCY)}
              {marginPct !== null && (
                <span className="text-xs text-ink/55 font-normal ml-1.5">{marginPct.toFixed(1)}%</span>
              )}
            </span>
          }
        />
        <KPI
          label="Balance due"
          value={
            <div className="w-full">
              <span
                className={cn(
                  "text-lg font-semibold tabular",
                  rec.balance_due <= 0 ? "text-emerald-700" : overdueDays > 0 ? "text-rose-700" : "text-navy",
                )}
              >
                {fmtMoney(rec.balance_due, CCY)}
              </span>
              <p className="text-[11px] text-ink/55 tabular">
                Paid {fmtMoney(rec.amount_paid, CCY)}
                {rec.due_date && rec.balance_due > 0 && (
                  <>
                    {" · "}
                    <span className={overdueDays > 0 ? "text-rose-700" : undefined}>
                      {overdueDays > 0 ? `${overdueDays}d overdue` : `due ${fmtDay(rec.due_date)}`}
                    </span>
                  </>
                )}
              </p>
            </div>
          }
        />
        <KPI
          label="Checklist"
          value={
            <span className="text-lg font-semibold text-navy tabular">
              {so.checklist.done} / {so.checklist.total}
            </span>
          }
        />
      </section>

      {/* LINES: full width so every column fits beside the sidebar */}
      <section className="mb-6 bg-white border border-[var(--jmn-line)] rounded-lg overflow-hidden">
        <header className="px-5 py-4 border-b border-[var(--jmn-line)] flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-[10px] tracking-[0.3em] uppercase text-gold">
            {deliverMode ? "Deliver (challan)" : `Lines (${so.items.length})`}
          </h2>
          <div className="flex items-center gap-2">
            {!deliverMode && canSource && (
              <button
                type="button"
                onClick={() => setSourcingOpen(true)}
                className="inline-flex items-center gap-2 h-8 px-3 rounded-md border border-[var(--jmn-line)] text-xs text-navy hover:bg-[#FAFAFA]"
              >
                <PackagePlus size={12} />
                Create purchase orders
              </button>
            )}
            {!deliverMode && canDeliver && (
              <button
                type="button"
                onClick={startDeliver}
                className="inline-flex items-center gap-2 h-8 px-3 rounded-md bg-navy text-cream text-xs hover:opacity-90"
              >
                <Truck size={12} />
                Deliver
              </button>
            )}
            {deliverMode && (
              <button
                type="button"
                onClick={() => setDeliverMode(false)}
                className="text-xs text-ink/55 hover:text-navy"
              >
                Cancel
              </button>
            )}
          </div>
        </header>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#FAFAFA] text-[10px] tracking-[0.18em] uppercase text-ink/55">
              <tr>
                <th className="w-[36px] pl-3 py-3">
                  <span className="sr-only">Expand</span>
                </th>
                <th className="text-left font-medium px-3 py-3 min-w-[220px]">Item</th>
                <th className="text-right font-medium px-2 py-3">Qty</th>
                <th className="text-right font-medium px-2 py-3">Held</th>
                <th className="text-right font-medium px-2 py-3">Delivered</th>
                <th className="text-right font-medium px-2 py-3">Need</th>
                {deliverMode ? (
                  <th className="text-right font-medium px-2 py-3">Deliver now</th>
                ) : (
                  <>
                    <th className="text-left font-medium px-3 py-3 min-w-[130px]">Sourcing</th>
                    <th className="text-left font-medium px-3 py-3 min-w-[130px]">Issues</th>
                    <th className="text-right font-medium px-2 py-3">Total</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {so.items.map((l) => (
                <Fragment key={l.id}>
                  <LineRow
                    line={l}
                    expanded={!!expanded[l.id]}
                    onToggle={() => setExpanded((p) => ({ ...p, [l.id]: !p[l.id] }))}
                    deliverMode={deliverMode}
                    deliverQty={deliverQty[l.id] ?? 0}
                    onDeliverQty={(v) => setDeliverQty((p) => ({ ...p, [l.id]: v }))}
                  />
                  {expanded[l.id] && !deliverMode && (
                    <tr className="bg-[#FAFAFA] border-t border-[var(--jmn-line)]">
                      <td colSpan={9} className="px-4 sm:pl-12 sm:pr-5 py-4">
                        {/* The table scrolls sideways on phones: keep the editor in view. */}
                        <div className="sticky left-4 max-w-[calc(100vw-4.5rem)] sm:static sm:max-w-none">
                          <LineEditor
                            // Re-seed the form whenever the server's values change.
                            key={[l.quantity, l.unit_price, l.discount_pct, l.tax_pct, l.qty_to_source, l.preferred_supplier?.id, l.estimated_unit_cost, l.unit_cost, l.cost_source, l.product?.id, l.product_name, l.part_number_text, l.description, l.unit, l.remarks].join("|")}
                            line={l}
                            locked={so.locked || cancelled}
                            suppliers={suppliers}
                            onSaved={load}
                          />
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>

        {deliverMode && (
          <div className="px-5 py-4 border-t border-[var(--jmn-line)] space-y-3 bg-[#FAFAFA]">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <Field label="Challan date">
                <input
                  type="date"
                  value={deliverDate}
                  onChange={(e) => setDeliverDate(e.target.value)}
                  className="input"
                />
              </Field>
              <Field label="Delivered to">
                <input
                  value={deliveredTo}
                  onChange={(e) => setDeliveredTo(e.target.value)}
                  placeholder="Receiver name / factory"
                  className="input"
                />
              </Field>
              <Field label="Notes">
                <input
                  value={deliverNotes}
                  onChange={(e) => setDeliverNotes(e.target.value)}
                  placeholder="Vehicle, gate pass, …"
                  className="input"
                />
              </Field>
            </div>
            <p className="text-[11px] text-ink/55">
              You can deliver up to the held quantity on each line. Post the challan with the bar
              at the bottom of the page.
            </p>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6">
        {/* Left */}
        <div className="space-y-6 min-w-0">
          {/* CHALLANS */}
          {(so.challans.length > 0 || canDeliver) && (
            <ChallanList
              so={so}
              busy={busy}
              held={cancelled ? 0 : held}
              onDeliverHeld={deliverHeld}
              onManualDeliver={deliverMode ? undefined : startDeliver}
              onCancel={async (chId, number) => {
                const ok = await confirm({
                  title: `Cancel ${number}?`,
                  description:
                    "Delivered units go back to stock and are held for this order again.",
                  tone: "danger",
                  confirmLabel: "Cancel challan",
                  cancelLabel: "Keep",
                });
                if (!ok) return;
                await run(`challan:${chId}`, () => djangoAdmin.deliveryChallans.cancel(chId), "Challan cancelled");
              }}
              onUnlink={async (chId, number) => {
                const ok = await confirm({
                  title: `Unlink ${number} from the invoice?`,
                  description: `${number} becomes a challan on its own again, with no invoice. ${so.invoice_number} then shows those goods as not delivered. If you will not use this invoice any more, cancel the order afterwards, or the customer is billed twice.`,
                  tone: "danger",
                  confirmLabel: "Unlink challan",
                  cancelLabel: "Keep linked",
                });
                if (!ok) return;
                await run(`challan:${chId}`, () => djangoAdmin.deliveryChallans.unlinkInvoice(chId), "Challan unlinked");
              }}
              onSent={() => load()}
            />
          )}

          {/* TIMELINE */}
          <section className="bg-white border border-[var(--jmn-line)] rounded-lg overflow-hidden">
            <header className="px-5 py-4 border-b border-[var(--jmn-line)] flex items-center gap-2">
              <History size={14} className="text-ink/55" />
              <h2 className="text-[10px] tracking-[0.3em] uppercase text-gold">Activity</h2>
            </header>
            {so.timeline.length === 0 ? (
              <p className="px-5 py-4 text-sm text-ink/45">No activity yet.</p>
            ) : (
              <ul className="divide-y divide-[var(--jmn-line)]">
                {so.timeline.map((t, i) => (
                  <li key={`${t.created_at}-${i}`} className="px-5 py-3 flex items-start gap-3 text-sm">
                    <span className="mt-0.5 inline-flex">
                      <OrderStatusPill status={t.status} />
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-ink/85">{t.note || "—"}</p>
                      <p className="text-[11px] text-ink/45 tabular mt-0.5">
                        {fmtDate(t.created_at)}
                        {t.actor ? ` · ${t.actor}` : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Right */}
        <aside className="space-y-4 lg:sticky lg:top-4 self-start">
          {/* ACTIONS */}
          <section className="bg-white border border-[var(--jmn-line)] rounded-lg p-5 space-y-2">
            <h2 className="text-[10px] tracking-[0.3em] uppercase text-gold mb-2">Actions</h2>
            {!so.invoice_number && !cancelled && !isChallanOnly && (
              <div
                className="px-3 py-2.5 rounded-md bg-amber-50 ring-1 ring-amber-200 text-amber-900"
                data-testid="challan-only-notice"
              >
                <p className="text-sm font-medium">Not invoiced yet</p>
                <p className="text-[11px] text-amber-900/75 mt-0.5">
                  Goods can be delivered on challans now; issue the invoice when the customer needs it.
                </p>
              </div>
            )}
            {!so.locked && !cancelled && (
              <ActionBtn
                icon={<FileCheck2 size={14} />}
                label="Issue invoice"
                hint="Assigns the number · locks qty & price"
                primary
                onClick={() => setIssueOpen(true)}
              />
            )}
            {so.invoice_number && (
              <DocumentActions
                docType="invoice"
                id={so.id}
                number={so.invoice_number}
                hint={so.invoice_number}
                customerEmail={so.customer.email || undefined}
                pdfUrl={(mode) => `/inventory/sales-orders/${so.id}/invoice-pdf/?mode=${mode}`}
                onSent={() => load()}
              />
            )}
            {so.invoice_number && !cancelled && (
              <ActionBtn
                icon={<CalendarDays size={14} />}
                label="Change dates"
                hint={`Invoice ${fmtDay(so.invoice_date)}${so.due_date ? ` · due ${fmtDay(so.due_date)}` : ""}`}
                onClick={() => setDatesOpen(true)}
              />
            )}
            <OrderChallanChips so={so} />
            {canLinkChallan && (
              <ActionBtn
                icon={<Link2 size={14} />}
                label="Link a challan"
                hint="Goods already sent on a challan"
                onClick={() => setLinkOpen(true)}
              />
            )}
            {canDeliver && !deliverMode && (
              <ActionBtn
                icon={<Truck size={14} />}
                label="Deliver"
                hint={`${held} unit${held === 1 ? "" : "s"} held · make a challan`}
                primary={so.locked}
                onClick={startDeliver}
              />
            )}
            {canSource && (
              <ActionBtn
                icon={<PackagePlus size={14} />}
                label="Create purchase orders"
                hint={`${unsourced} unit${unsourced === 1 ? "" : "s"} unsourced`}
                onClick={() => setSourcingOpen(true)}
              />
            )}
            {canReceive && (
              <ActionBtn
                icon={<Wallet size={14} />}
                label="Receive payment"
                hint={`${fmtMoney(rec.balance_due, CCY)} due · money receipt`}
                primary={so.fulfilment_status === "delivered"}
                onClick={() => setReceiveOpen(true)}
              />
            )}
            {!cancelled && !isPaid && (
              <ActionBtn
                icon={<Wallet size={14} />}
                label={canReceive ? "Mark paid in full" : "Mark paid"}
                hint="Stock is not touched"
                busy={busy === "paid"}
                onClick={() => setMarkPaidOpen(true)}
              />
            )}
            {!cancelled && so.fulfilment_status !== "delivered" && (
              <ActionBtn
                icon={<Boxes size={14} />}
                label="Allocate stock"
                hint="Hold free stock for waiting lines"
                busy={busy === "allocate"}
                onClick={() =>
                  run("allocate", () => djangoAdmin.salesOrders.allocate(so.id), "Allocation re-run")
                }
              />
            )}
            {delivered > 0 && (
              <ActionBtn
                icon={<RotateCcw size={14} />}
                label="Return"
                hint="Customer sends parts back"
                onClick={() => setReturnOpen(true)}
              />
            )}
            {!cancelled && so.fulfilment_status !== "delivered" && (
              <ActionBtn
                icon={<XCircle size={14} />}
                label="Cancel order"
                hint="Releases held stock"
                busy={busy === "cancel"}
                danger
                onClick={() => setCancelOpen(true)}
              />
            )}
          </section>

          {/* CHECKLIST */}
          <section className="bg-white border border-[var(--jmn-line)] rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[10px] tracking-[0.3em] uppercase text-gold">Checklist</h2>
              <span className="text-xs text-ink/55 tabular">
                {so.checklist.done}/{so.checklist.total}
              </span>
            </div>
            <ul className="space-y-2">
              {so.checklist.items.map((c) => (
                <li key={c.code} className="flex items-start gap-2.5 text-sm">
                  {c.done ? (
                    <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" aria-label="Done" />
                  ) : (
                    <Circle size={15} className="text-ink/30 shrink-0 mt-0.5" aria-label="To do" />
                  )}
                  <span className={c.done ? "text-ink/55" : "text-ink/85"}>{c.label}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* DETAILS */}
          <section className="bg-white border border-[var(--jmn-line)] rounded-lg p-5 space-y-3 text-sm">
            <h2 className="text-[10px] tracking-[0.3em] uppercase text-gold">Details</h2>
            <Meta
              label="Customer"
              value={
                rec.customerRef ? (
                  <Link href={`/admin/customers/${rec.customerRef.id}`} className="text-navy hover:underline">
                    {rec.customerRef.name || so.customer.company || so.customer.name}
                    {rec.customerRef.customer_number && (
                      <span className="block text-[11px] text-ink/45 tabular">{rec.customerRef.customer_number}</span>
                    )}
                  </Link>
                ) : (
                  so.customer.name || "Walk-in"
                )
              }
            />
            {rec.customerRef && so.customer.name && so.customer.name !== rec.customerRef.name && (
              <Meta label="Attn" value={so.customer.name} />
            )}
            {so.customer.company && <Meta label="Company" value={so.customer.company} />}
            {so.customer.phone && <Meta label="Phone" value={formatPhone(so.customer.phone)} />}
            {so.customer.email && <Meta label="Email" value={<span className="break-all">{so.customer.email}</span>} />}
            <CustomerReferenceEdit
              key={so.customer_reference ?? ""}
              orderId={so.id}
              value={so.customer_reference ?? ""}
              disabled={cancelled}
              onSaved={setSo}
            />
            <Meta label="Warehouse" value={so.warehouse?.name ?? "—"} />
            <Meta label="Fulfilment" value={<FulfilmentPill status={so.fulfilment_status} cancelled={cancelled} />} />
            <Meta label="Payment" value={<PaymentPill status={so.payment_status} />} />
            <Meta label="Method" value={paymentMethodLabel(so.payment_method)} />
            <Meta label="Invoice" value={so.invoice_number ?? "Not issued"} />
            {so.invoice_date && <Meta label="Invoice date" value={fmtDay(so.invoice_date)} />}
            {rec.due_date && <Meta label="Due date" value={fmtDay(rec.due_date)} />}
            <Meta label="Amount paid" value={<span className="tabular">{fmtMoney(rec.amount_paid, CCY)}</span>} />
            <Meta
              label="Balance due"
              value={
                <span className={cn("tabular", rec.balance_due > 0 && overdueDays > 0 && "text-rose-700")}>
                  {fmtMoney(rec.balance_due, CCY)}
                </span>
              }
            />
            {so.paid_at && <Meta label="Paid" value={fmtDate(so.paid_at)} />}
            {so.delivered_at && <Meta label="Delivered" value={fmtDate(so.delivered_at)} />}
          </section>

          {/* TOTALS */}
          <section className="bg-white border border-[var(--jmn-line)] rounded-lg p-5 space-y-2">
            <h2 className="text-[10px] tracking-[0.3em] uppercase text-gold mb-1">Totals</h2>
            <Row label="Subtotal" value={fmtMoney(so.subtotal, CCY)} />
            <Row label="Discount" value={fmtMoney(so.discount, CCY)} />
            <Row label="Tax" value={fmtMoney(so.tax, CCY)} />
            <Row label="Shipping" value={fmtMoney(so.shipping, CCY)} />
            <div className="pt-2 border-t border-[var(--jmn-line)] flex items-center justify-between">
              <span className="text-sm font-medium text-navy">Total</span>
              <span className="text-lg font-semibold text-navy tabular">{fmtMoney(so.total, CCY)}</span>
            </div>
            <div className="pt-2 border-t border-[var(--jmn-line)] space-y-2">
              <Row
                label={so.cost_is_final ? "Cost" : "Cost (provisional)"}
                value={fmtMoney(so.cost_total, CCY)}
              />
              <Row
                label="Margin"
                value={
                  <span className={Number(so.margin_total) < 0 ? "text-rose-700" : "text-emerald-700"}>
                    {fmtMoney(so.margin_total, CCY)}
                  </span>
                }
              />
            </div>
          </section>

          {/* NOTES */}
          {(so.notes || so.internal_notes) && (
            <section className="bg-white border border-[var(--jmn-line)] rounded-lg p-5 space-y-3 text-sm">
              <h2 className="text-[10px] tracking-[0.3em] uppercase text-gold">Notes</h2>
              {so.notes && (
                <div>
                  <p className="text-[11px] text-ink/45 mb-1">For customer</p>
                  <p className="text-ink/85 whitespace-pre-wrap">{so.notes}</p>
                </div>
              )}
              {so.internal_notes && (
                <div>
                  <p className="text-[11px] text-ink/45 mb-1">Internal</p>
                  <p className="text-ink/85 whitespace-pre-wrap">{so.internal_notes}</p>
                </div>
              )}
            </section>
          )}
        </aside>
      </div>

      {deliverMode && (
        <>
          <div aria-hidden className="h-24" />
          <DeliverActionBar
            so={so}
            qty={deliverQty}
            busy={busy === "deliver"}
            onCancel={() => setDeliverMode(false)}
            onPost={postChallan}
          />
        </>
      )}

      {sourcingOpen && (
        <CreateSourcingPosDialog
          lines={so.items
            .filter((l) => l.qty_unsourced > 0)
            .map((l) => ({
              order_item: l.id,
              order_number: so.order_number,
              name: lineName(l),
              ident: lineIdent(l),
              qty_unsourced: l.qty_unsourced,
              preferred_supplier: l.preferred_supplier?.id ?? "",
              estimated_unit_cost: l.estimated_unit_cost,
            }))}
          suppliers={suppliers}
          onSupplierCreated={(s) => setSuppliers((prev) => [...prev, s])}
          onClose={() => setSourcingOpen(false)}
          onSubmit={(lines) => djangoAdmin.salesOrders.createSourcingPos(so.id, lines)}
          onDone={async () => {
            setSourcingOpen(false);
            await load();
          }}
        />
      )}

      {issueOpen && (
        <IssueInvoiceDialog orderId={so.id} onClose={() => setIssueOpen(false)} onIssued={setSo} />
      )}

      {datesOpen && so.invoice_number && (
        <InvoiceDatesDialog
          orderId={so.id}
          invoiceNumber={so.invoice_number}
          invoiceDate={so.invoice_date}
          dueDate={so.due_date ?? null}
          onClose={() => setDatesOpen(false)}
          onSaved={setSo}
        />
      )}

      {linkOpen && so.invoice_number && (
        <LinkChallanDialog
          orderId={so.id}
          invoiceNumber={so.invoice_number}
          onClose={() => setLinkOpen(false)}
          onLinked={() => load()}
        />
      )}

      {markPaidOpen && (
        <MarkPaidDialog
          defaultMethod={so.payment_method}
          busy={busy === "paid"}
          onClose={() => setMarkPaidOpen(false)}
          onConfirm={async (method) => {
            const ok = await run("paid", () => djangoAdmin.salesOrders.markPaid(so.id, method), "Marked paid");
            if (ok) setMarkPaidOpen(false);
          }}
        />
      )}

      {receiveOpen && rec.customerRef && (
        <ReceivePaymentDialog
          customer={rec.customerRef}
          focusOrderId={so.id}
          defaultAmount={rec.balance_due}
          onClose={() => setReceiveOpen(false)}
          onDone={async () => {
            setReceiveOpen(false);
            await load();
          }}
        />
      )}

      {cancelOpen && (
        <CancelDialog
          busy={busy === "cancel"}
          onClose={() => setCancelOpen(false)}
          onConfirm={async (reason) => {
            const ok = await run("cancel", () => djangoAdmin.salesOrders.cancel(so.id, reason), "Order cancelled");
            if (ok) setCancelOpen(false);
          }}
        />
      )}

      {returnOpen && (
        <CreateOrderReturn
          order={{
            id: so.id,
            order_number: so.order_number,
            customer_email: so.customer.email,
            currency: CCY,
            items: so.items
              .filter((l) => l.qty_delivered > 0)
              .map((l) => ({
                id: l.id,
                product_name: lineName(l),
                sku: l.product?.sku || l.part_number_text || "",
                color: "",
                size: "",
                quantity: l.qty_delivered,
                unit_price: l.unit_price,
                total: l.total,
              })),
          }}
          onClose={() => setReturnOpen(false)}
          onCreated={async () => {
            setReturnOpen(false);
            await load();
            toast.success("Return created", "Approve and receive it from Returns.");
          }}
        />
      )}

      <DocStyles />
    </>
  );
}

// ─── Status-aware callout ───────────────────────────────────────────────────

function StatusCallout({
  so,
  unsourced,
  held,
  onSource,
  onDeliver,
  onMarkPaid,
  payLabel = "Mark paid",
}: {
  so: SalesOrderShape;
  unsourced: number;
  held: number;
  onSource: () => void;
  onDeliver: () => void;
  onMarkPaid: () => void;
  payLabel?: string;
}) {
  const btnCls =
    "shrink-0 inline-flex items-center gap-2 h-9 px-4 rounded-md bg-navy text-cream text-xs font-medium hover:opacity-90";
  const shortUnits = so.items
    .filter((l) => l.issues.includes("short"))
    .reduce((s, l) => s + Math.max(0, l.qty_need - l.qty_to_source), 0);
  const awaiting = so.items.reduce(
    (s, l) => s + Math.max(0, l.qty_sourced_on_po - l.qty_received_from_po),
    0,
  );

  if (so.status === "cancelled") {
    return (
      <Callout tone="rose" icon={<Ban size={16} />}>
        <p className="font-medium">Cancelled.</p>
        <p className="text-[12px] opacity-80 mt-0.5">
          Held stock was released. Linked purchase orders stay open; goods that arrive become free
          stock.
        </p>
      </Callout>
    );
  }

  if (shortUnits > 0) {
    return (
      <Callout tone="rose" icon={<XCircle size={16} />}>
        <p className="font-medium">
          {shortUnits} unit{shortUnits === 1 ? "" : "s"} are neither in stock nor being sourced.
        </p>
        <p className="text-[12px] opacity-80 mt-0.5">
          Open the line and raise <span className="font-semibold">Qty to source</span>, or run{" "}
          <span className="font-semibold">Allocate stock</span> if stock has arrived.
        </p>
      </Callout>
    );
  }

  if (unsourced > 0) {
    return (
      <Callout tone="amber" icon={<PackagePlus size={16} />}>
        <div className="flex flex-wrap items-start justify-between gap-3 w-full">
          <div className="min-w-0">
            <p className="font-medium">
              {unsourced} unit{unsourced === 1 ? "" : "s"} still need a supplier.
            </p>
            <p className="text-[12px] opacity-80 mt-0.5">
              Pick a supplier for each line and raise purchase orders. Goods received on them are
              held for this customer automatically.
            </p>
          </div>
          <button type="button" onClick={onSource} className={btnCls}>
            Create purchase orders
            <ArrowRight size={13} />
          </button>
        </div>
      </Callout>
    );
  }

  if (so.fulfilment_status === "awaiting_stock") {
    return (
      <Callout tone="indigo" icon={<Truck size={16} />}>
        <div className="flex flex-wrap items-start justify-between gap-3 w-full">
          <div className="min-w-0">
            <p className="font-medium">
              Waiting for {awaiting} unit{awaiting === 1 ? "" : "s"} from suppliers.
            </p>
            <p className="text-[12px] opacity-80 mt-0.5">
              Receive the goods on the linked purchase orders; they are held for this order.
              {held > 0 ? ` ${held} unit${held === 1 ? " is" : "s are"} already held and can go now.` : ""}
            </p>
          </div>
          {held > 0 && (
            <button type="button" onClick={onDeliver} className={btnCls}>
              <Truck size={13} />
              Deliver what&rsquo;s held
            </button>
          )}
        </div>
      </Callout>
    );
  }

  if (so.fulfilment_status === "ready" || (so.fulfilment_status === "partially_delivered" && held > 0)) {
    return (
      <Callout tone="blue" icon={<Truck size={16} />}>
        <div className="flex flex-wrap items-start justify-between gap-3 w-full">
          <div className="min-w-0">
            <p className="font-medium">
              {held} unit{held === 1 ? "" : "s"} held and ready to deliver.
            </p>
            <p className="text-[12px] opacity-80 mt-0.5">
              Make a delivery challan; stock leaves the warehouse when it is posted.
            </p>
          </div>
          <button type="button" onClick={onDeliver} className={btnCls}>
            <Truck size={13} />
            Deliver
          </button>
        </div>
      </Callout>
    );
  }

  if (so.fulfilment_status === "delivered") {
    const paid = so.payment_status === "paid";
    return (
      <Callout tone="emerald" icon={<CheckCircle2 size={16} />}>
        <div className="flex flex-wrap items-start justify-between gap-3 w-full">
          <div className="min-w-0">
            <p className="font-medium">Delivered in full.</p>
            <p className="text-[12px] opacity-80 mt-0.5">
              {paid ? "Paid. Nothing left to do." : "Waiting for payment."}
              {!so.cost_is_final && " Cost is still provisional until all receipts are posted."}
            </p>
          </div>
          {!paid && (
            <button type="button" onClick={onMarkPaid} className={btnCls}>
              <Wallet size={13} />
              {payLabel}
            </button>
          )}
        </div>
      </Callout>
    );
  }

  return null;
}

// ─── Lines ──────────────────────────────────────────────────────────────────

function SourcingCell({ l }: { l: SalesLine }) {
  if (l.qty_to_source === 0 && l.sourcing_lines.length === 0) {
    return <span className="text-[12px] text-ink/45">From stock</span>;
  }
  return (
    <div className="text-[12px] leading-tight space-y-0.5">
      {l.qty_sourced_on_po > 0 && (
        <p className="text-ink/75 tabular">
          {l.qty_sourced_on_po} on PO · {l.qty_received_from_po} recv
        </p>
      )}
      {l.qty_unsourced > 0 && (
        <p className="text-amber-800 tabular">{l.qty_unsourced} unsourced</p>
      )}
      {l.preferred_supplier && (
        <p className="text-ink/45 truncate max-w-[130px]">{l.preferred_supplier.name}</p>
      )}
    </div>
  );
}

function LineRow({
  line: l,
  expanded,
  onToggle,
  deliverMode,
  deliverQty,
  onDeliverQty,
}: {
  line: SalesLine;
  expanded: boolean;
  onToggle: () => void;
  deliverMode: boolean;
  deliverQty: number;
  onDeliverQty: (v: number) => void;
}) {
  const name = lineName(l);
  const ident = lineIdent(l);
  const done = l.qty_delivered >= l.quantity;
  return (
    <tr className="border-t border-[var(--jmn-line)] align-middle">
      <td className="pl-3 py-3">
        {!deliverMode && (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            aria-label={`${expanded ? "Collapse" : "Edit"} ${name}`}
            className="h-7 w-7 grid place-items-center rounded text-ink/55 hover:text-navy hover:bg-[#F4F5F7]"
          >
            {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
        )}
      </td>
      <td className="px-3 py-3">
        <div className="flex items-center gap-3 min-w-0">
          {l.product?.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={l.product.image} alt="" className="w-9 h-9 rounded object-cover bg-[#F4F5F7] shrink-0" />
          ) : (
            <div
              className={cn(
                "w-9 h-9 rounded shrink-0 grid place-items-center text-[9px] tracking-[0.1em] uppercase",
                l.line_type === "free_text" && !l.product
                  ? "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
                  : "bg-[#F4F5F7]",
              )}
              aria-hidden
            >
              {l.line_type === "free_text" && !l.product ? "New" : ""}
            </div>
          )}
          <div className="min-w-0">
            <p className="font-medium text-navy truncate max-w-[220px]">{name}</p>
            <p className="text-[11px] text-ink/45 tabular truncate max-w-[220px]">
              {ident || (l.line_type === "free_text" ? "Not in catalogue" : "")}
              {l.description ? ` · ${l.description}` : ""}
            </p>
            {l.sourcing_lines.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {l.sourcing_lines.map((s) => (
                  <Link
                    key={s.id}
                    href={`/admin/purchase-orders/${s.po_id}`}
                    className="inline-flex items-center gap-1 text-[10px] tabular px-1.5 py-0.5 rounded ring-1 ring-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                    title={`${s.supplier.name} · ${s.po_status.replace(/_/g, " ")}`}
                  >
                    {s.po_number} · {s.received_quantity}/{s.ordered_quantity}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </td>
      <td className="px-2 py-3 text-right tabular">{l.quantity}</td>
      <td className="px-2 py-3 text-right tabular">
        <span className={l.qty_held > 0 ? "text-blue-700 font-medium" : "text-ink/45"}>{l.qty_held}</span>
      </td>
      <td className="px-2 py-3 text-right tabular">
        <span className={done ? "text-emerald-700 font-medium" : "text-ink/65"}>{l.qty_delivered}</span>
      </td>
      <td className="px-2 py-3 text-right tabular">
        <span className={l.qty_need > 0 ? "text-amber-800 font-medium" : "text-ink/45"}>{l.qty_need}</span>
      </td>
      {deliverMode ? (
        <td className="px-3 py-3 text-right">
          {l.qty_held === 0 ? (
            <span className="text-[11px] text-ink/45 tracking-[0.18em] uppercase">
              {done ? "Done" : "Nothing held"}
            </span>
          ) : (
            <input
              type="number"
              min={0}
              max={l.qty_held}
              value={deliverQty}
              aria-label={`Deliver now: ${name}`}
              onChange={(e) => {
                const v = Math.max(0, Math.floor(Number(e.target.value) || 0));
                onDeliverQty(Math.min(v, l.qty_held));
              }}
              onFocus={(e) => e.currentTarget.select()}
              className="w-20 h-8 px-2 rounded-md border border-[var(--jmn-line)] bg-white text-sm tabular text-right focus:border-navy"
            />
          )}
        </td>
      ) : (
        <>
          <td className="px-3 py-3">
            <SourcingCell l={l} />
          </td>
          <td className="px-3 py-3">
            <IssueBadges codes={l.issues} />
          </td>
          <td className="px-2 py-3 text-right tabular font-medium text-navy whitespace-nowrap">
            {fmtMoney(l.total, CCY)}
          </td>
        </>
      )}
    </tr>
  );
}

/** Inline editor shown under an expanded line. */
function LineEditor({
  line: l,
  locked,
  suppliers,
  onSaved,
}: {
  line: SalesLine;
  locked: boolean;
  suppliers: SupplierShape[];
  onSaved: () => Promise<unknown>;
}) {
  const toast = useToast();
  const init = {
    preferred_supplier: l.preferred_supplier?.id ?? "",
    estimated_unit_cost: l.estimated_unit_cost ?? "",
    manual_unit_cost: l.cost_source === "manual" && l.unit_cost != null ? String(l.unit_cost) : "",
    qty_to_source: String(l.qty_to_source),
    quantity: String(l.quantity),
    unit_price: String(l.unit_price),
    discount_pct: String(l.discount_pct),
    tax_pct: String(l.tax_pct),
    product_name: l.product_name,
    part_number_text: l.part_number_text,
    description: l.description,
    unit: normalizeUnit(l.unit),
    remarks: l.remarks ?? "",
  };
  const [v, setV] = useState(init);
  const [saving, setSaving] = useState(false);
  const [linking, setLinking] = useState(false);
  const set = (k: keyof typeof init) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setV((p) => ({ ...p, [k]: e.target.value }));

  // Supplier list may not include an inactive preferred supplier: keep it.
  const supplierOptions =
    l.preferred_supplier && !suppliers.some((s) => s.id === l.preferred_supplier!.id)
      ? [{ id: l.preferred_supplier.id, name: l.preferred_supplier.name }, ...suppliers]
      : suppliers;

  const dirty = (Object.keys(init) as (keyof typeof init)[]).filter((k) => v[k] !== init[k]);
  const isFreeText = l.line_type === "free_text" && !l.product;

  async function save() {
    const patch: SalesOrderItemPatch = {};
    const numOrNull = (s: string) => (s.trim() === "" ? null : Number(s));
    for (const k of dirty) {
      switch (k) {
        case "preferred_supplier":
          patch.preferred_supplier = v.preferred_supplier || null;
          break;
        case "estimated_unit_cost":
          patch.estimated_unit_cost = numOrNull(v.estimated_unit_cost);
          break;
        case "manual_unit_cost":
          patch.manual_unit_cost = numOrNull(v.manual_unit_cost);
          break;
        case "qty_to_source":
          patch.qty_to_source = Math.max(0, Math.floor(Number(v.qty_to_source) || 0));
          break;
        case "quantity":
          patch.quantity = Math.max(1, Math.floor(Number(v.quantity) || 1));
          break;
        case "unit_price":
        case "discount_pct":
        case "tax_pct":
          patch[k] = Number(v[k]) || 0;
          break;
        case "unit":
          patch.unit = normalizeUnit(v.unit);
          break;
        default:
          patch[k] = v[k];
      }
    }
    setSaving(true);
    try {
      await djangoAdmin.salesOrderItems.update(l.id, patch);
      await onSaved();
      toast.success("Line updated");
    } catch (e) {
      toast.error("Couldn't update line", apiMsg(e));
    } finally {
      setSaving(false);
    }
  }

  const netUnit = Number(v.unit_price) * (1 - Number(v.discount_pct) / 100);
  const costForMargin = v.manual_unit_cost !== "" ? Number(v.manual_unit_cost) : v.estimated_unit_cost !== "" ? Number(v.estimated_unit_cost) : l.unit_cost != null ? Number(l.unit_cost) : null;
  const liveMargin = costForMargin !== null && netUnit > 0 ? ((netUnit - costForMargin) / netUnit) * 100 : null;

  return (
    <div className="space-y-4">
      {/* Sourcing + cost */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Field label="Preferred supplier" className="col-span-2 md:col-span-1">
          <select value={v.preferred_supplier} onChange={set("preferred_supplier")} className="input">
            <option value="">— Unknown yet —</option>
            {supplierOptions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Qty to source" hint={`Need ${l.qty_need} · on PO ${l.qty_sourced_on_po}`}>
          <input type="number" min={0} value={v.qty_to_source} onChange={set("qty_to_source")} className="input tabular" />
        </Field>
        <Field label="Est. unit cost">
          <input type="number" min={0} step="0.01" value={v.estimated_unit_cost} onChange={set("estimated_unit_cost")} className="input tabular" placeholder="0.00" />
        </Field>
        <Field
          label="Manual unit cost"
          hint={`Now ${l.unit_cost != null ? Number(l.unit_cost).toFixed(2) : "—"} · ${l.cost_source || "no cost"}${l.cost_is_final ? " · final" : ""}`}
        >
          <input type="number" min={0} step="0.01" value={v.manual_unit_cost} onChange={set("manual_unit_cost")} className="input tabular" placeholder="Override" />
        </Field>
      </div>

      {/* Commercial fields: frozen once invoiced */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Field label="Quantity">
          <input type="number" min={1} value={v.quantity} onChange={set("quantity")} disabled={locked} className="input tabular" />
        </Field>
        <Field label="Unit price">
          <input type="number" min={0} step="0.01" value={v.unit_price} onChange={set("unit_price")} disabled={locked} className="input tabular" />
        </Field>
        <Field label="Disc %">
          <input type="number" min={0} max={100} step="0.01" value={v.discount_pct} onChange={set("discount_pct")} disabled={locked} className="input tabular" />
        </Field>
        <Field label="Tax %">
          <input type="number" min={0} max={100} step="0.01" value={v.tax_pct} onChange={set("tax_pct")} disabled={locked} className="input tabular" />
        </Field>
        <Field label="Unit" hint="Printed on invoice & challan">
          <UnitInput value={v.unit} onChange={(u) => setV((p) => ({ ...p, unit: u }))} disabled={locked} />
        </Field>
        <Field label="Remarks" hint="Challan remarks column" className="col-span-2 md:col-span-3">
          <input value={v.remarks} onChange={set("remarks")} maxLength={200} className="input" placeholder="e.g. Sample, Urgent, Replace" />
        </Field>
        {isFreeText && (
          <>
            <Field label="Part name" className="col-span-2">
              <input value={v.product_name} onChange={set("product_name")} disabled={locked} className="input" />
            </Field>
            <Field label="Part no.">
              <input value={v.part_number_text} onChange={set("part_number_text")} disabled={locked} className="input" />
            </Field>
            <Field label="Description">
              <input value={v.description} onChange={set("description")} disabled={locked} className="input" />
            </Field>
          </>
        )}
      </div>
      {locked && (
        <p className="text-[11px] text-ink/55 inline-flex items-center gap-1.5">
          <Lock size={11} /> Invoice issued — quantity, price, discount, tax and unit are locked.
        </p>
      )}

      {/* Link a catalogue product */}
      {!l.product && (
        <div className="max-w-xl">
          <span className="text-[10px] tracking-[0.18em] uppercase text-ink/55 mb-1 block">
            Link to a catalogue product
          </span>
          {linking ? (
            <div className="h-10 grid place-items-center text-ink/45">
              <Loader2 size={14} className="animate-spin" />
            </div>
          ) : (
            <ProductQuickSearch
              compact
              mode="sale"
              label={`Link product for ${lineName(l)}`}
              placeholder="Search the product this part really is…"
              onPick={async (p) => {
                setLinking(true);
                try {
                  await djangoAdmin.salesOrderItems.linkProduct(l.id, p.id);
                  await onSaved();
                  toast.success("Product linked", p.name);
                } catch (e) {
                  toast.error("Couldn't link product", apiMsg(e));
                } finally {
                  setLinking(false);
                }
              }}
            />
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <p className="text-[12px] text-ink/65">
          Margin{" "}
          {liveMargin === null ? (
            <span className="text-ink/40">—</span>
          ) : (
            <span className={cn("font-semibold tabular", liveMargin < 0 ? "text-rose-700" : "text-emerald-700")}>
              {liveMargin.toFixed(1)}%
            </span>
          )}
          {l.margin_pct != null && (
            <span className="text-ink/45"> · saved {Number(l.margin_pct).toFixed(1)}%</span>
          )}
        </p>
        <div className="flex items-center gap-2">
          {dirty.length > 0 && (
            <button
              type="button"
              onClick={() => setV(init)}
              className="h-9 px-3 rounded-md text-sm border border-[var(--jmn-line)] hover:bg-white"
            >
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={save}
            disabled={saving || dirty.length === 0}
            className="h-9 px-4 rounded-md bg-navy text-cream text-sm hover:opacity-90 disabled:opacity-40 inline-flex items-center gap-2"
          >
            {saving && <Loader2 size={13} className="animate-spin" />}
            Save line
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Customer PO / work order no. ───────────────────────────────────────────

function CustomerReferenceEdit({
  orderId,
  value,
  disabled,
  onSaved,
}: {
  orderId: string;
  value: string;
  disabled?: boolean;
  onSaved: (so: SalesOrderShape) => void;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const dirty = draft.trim() !== value;

  async function save() {
    setSaving(true);
    try {
      const so = await djangoAdmin.salesOrders.update(orderId, { customer_reference: draft.trim() });
      onSaved(so);
      toast.success("Customer PO saved");
    } catch (e) {
      toast.error("Couldn't save customer PO", apiMsg(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <label htmlFor={`cref-${orderId}`} className="text-[11px] tracking-[0.18em] uppercase text-ink/45 block mb-1">
        Customer PO / work order no.
      </label>
      <div className="flex items-center gap-2">
        <input
          id={`cref-${orderId}`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && dirty) save();
          }}
          maxLength={64}
          disabled={disabled || saving}
          placeholder="Printed as PO No"
          className="input"
        />
        {dirty && (
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="h-9 px-3 rounded-md bg-navy text-cream text-xs hover:opacity-90 disabled:opacity-40 inline-flex items-center gap-1.5 shrink-0"
          >
            {saving && <Loader2 size={12} className="animate-spin" />}
            Save
          </button>
        )}
      </div>
    </div>
  );
}

// ─── Challans ───────────────────────────────────────────────────────────────

/** Challan-only booking opened as an order: point back to the challan itself. */
function ChallanOnlyBanner({ so }: { so: SalesOrderShape }) {
  const posted = postedChallans(so.challans);
  return (
    <div
      className="mb-6 px-4 py-3 rounded-md ring-1 ring-amber-200 bg-amber-50 text-amber-900 text-sm flex flex-wrap items-center gap-x-4 gap-y-2"
      data-testid="challan-only-banner"
    >
      <p className="min-w-0">
        <span className="font-medium">This is a challan only.</span> It has no invoice, so it is not in the sales-order
        list.
      </p>
      <span className="flex flex-wrap gap-x-3 gap-y-1">
        {posted.map((c) => (
          <Link key={c.id} href={`/admin/challans/${c.id}`} className="font-medium underline underline-offset-2 tabular">
            Open {c.number}
          </Link>
        ))}
      </span>
    </div>
  );
}

/** Posted challan numbers as chips under the invoice buttons. */
function OrderChallanChips({ so }: { so: SalesOrderShape }) {
  const posted = postedChallans(so.challans);
  return (
    <div className="pt-3 mt-1 border-t border-[var(--jmn-line)]" data-testid="order-challan-chips">
      <p className="text-[10px] tracking-[0.18em] uppercase text-ink/55 mb-1.5">Challans</p>
      {posted.length === 0 ? (
        <p className="text-xs text-ink/45">No challan yet</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {posted.map((c) => (
            <a
              key={c.id}
              href={`#${challanAnchorId(c.id)}`}
              onClick={(e) => {
                const el = document.getElementById(challanAnchorId(c.id));
                if (!el) return;
                e.preventDefault();
                el.scrollIntoView({ behavior: "smooth", block: "center" });
                history.replaceState(null, "", `#${challanAnchorId(c.id)}`);
              }}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full bg-emerald-50 ring-1 ring-emerald-200 text-xs text-emerald-800 tabular hover:bg-emerald-100"
            >
              <Truck size={11} aria-hidden />
              {c.number}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

function ChallanList({
  so,
  busy,
  held,
  onDeliverHeld,
  onManualDeliver,
  onCancel,
  onUnlink,
  onSent,
}: {
  so: SalesOrderShape;
  busy: string | null;
  /** Units held right now (0 hides "Deliver everything in stock"). */
  held: number;
  onDeliverHeld: () => void;
  /** Opens the per-line deliver mode; undefined while it is already open. */
  onManualDeliver?: () => void;
  onCancel: (id: string, number: string) => void;
  /** Take the challan off the invoice (posted + invoiced rows only). */
  onUnlink: (id: string, number: string) => void;
  onSent: () => void;
}) {
  return (
    <section id="challans" className="scroll-mt-4 bg-white border border-[var(--jmn-line)] rounded-lg overflow-hidden">
      <header className="px-5 py-4 border-b border-[var(--jmn-line)] flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[10px] tracking-[0.3em] uppercase text-gold">
          Delivery challans ({so.challans.length})
        </h2>
        {held > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {onManualDeliver && (
              <button
                type="button"
                onClick={onManualDeliver}
                className="h-9 px-3 rounded-md text-xs border border-[var(--jmn-line)] text-navy hover:bg-[#FAFAFA]"
              >
                Choose quantities…
              </button>
            )}
            <button
              type="button"
              onClick={onDeliverHeld}
              disabled={busy === "deliver-held"}
              className="h-9 px-3 rounded-md text-xs bg-navy text-cream hover:opacity-90 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {busy === "deliver-held" ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <Truck size={12} aria-hidden />
              )}
              Deliver everything in stock ({held} unit{held === 1 ? "" : "s"})
            </button>
          </div>
        )}
      </header>
      {so.challans.length === 0 && (
        <p className="px-5 py-4 text-sm text-ink/45">No challan yet.</p>
      )}
      <ul className="divide-y divide-[var(--jmn-line)]">
        {so.challans.map((c) => {
          const qty = challanUnits(c);
          return (
            <li
              key={c.id}
              id={challanAnchorId(c.id)}
              className="scroll-mt-4 px-5 py-4 flex flex-wrap items-start gap-4 target:bg-amber-50/60"
            >
              <div
                className={cn(
                  "mt-0.5 h-8 w-8 grid place-items-center rounded-full ring-1 shrink-0",
                  c.status === "cancelled"
                    ? "bg-rose-50 text-rose-700 ring-rose-200"
                    : "bg-emerald-50 text-emerald-700 ring-emerald-200",
                )}
              >
                <Truck size={14} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <Link
                    href={`/admin/challans/${c.id}`}
                    className={cn("font-medium text-navy tabular hover:underline", c.status === "cancelled" && "line-through opacity-60")}
                  >
                    {c.number}
                  </Link>
                  <span
                    className={cn(
                      "text-[10px] tracking-[0.18em] uppercase",
                      c.status === "posted" ? "text-emerald-700" : c.status === "cancelled" ? "text-rose-700" : "text-ink/55",
                    )}
                  >
                    {c.status}
                  </span>
                  <span className="text-xs text-ink/55 tabular">{fmtDay(c.challan_date || c.posted_at || c.created_at)}</span>
                  {/* Challans belong to this order, so its invoice is theirs. */}
                  {so.invoice_number ? (
                    <span className="text-xs text-ink/65 tabular">
                      {challanInvoiceLabel({ invoiced: true, invoice_number: so.invoice_number })}
                    </span>
                  ) : (
                    <span className="inline-flex items-center h-5 px-2 rounded-full bg-amber-50 ring-1 ring-amber-200 text-[10px] tracking-[0.14em] uppercase text-amber-800">
                      Not invoiced
                    </span>
                  )}
                </div>
                <p className="text-xs text-ink/55 mt-0.5">
                  {qty} unit{qty === 1 ? "" : "s"} · {c.items.map((i) => `${i.product_name} × ${i.quantity}`).join(", ")}
                </p>
                {(c.delivered_to || c.notes) && (
                  <p className="text-xs text-ink/65 mt-1">
                    {c.delivered_to && <>To {c.delivered_to}</>}
                    {c.delivered_to && c.notes && " · "}
                    {c.notes}
                  </p>
                )}
              </div>
              {/* Own row under the details, so the challan number never wraps. */}
              <div className="flex flex-wrap items-center gap-2 w-full sm:pl-12">
                {c.status === "posted" && (
                  <DocumentActions
                    variant="inline"
                    docType="challan"
                    id={c.id}
                    number={c.number}
                    customerEmail={so.customer.email || undefined}
                    pdfUrl={(mode) => challanPdfPath(so.id, c.id, mode)}
                    onSent={onSent}
                  />
                )}
                {c.status === "posted" && so.invoice_number && (
                  <button
                    type="button"
                    onClick={() => onUnlink(c.id, c.number)}
                    disabled={busy === `challan:${c.id}`}
                    aria-label={`Unlink ${c.number} from the invoice`}
                    className="h-9 px-3 rounded-md text-xs border border-[var(--jmn-line)] text-navy hover:bg-[#FAFAFA] disabled:opacity-50"
                  >
                    Unlink
                  </button>
                )}
                {c.status !== "cancelled" && (
                  <button
                    type="button"
                    onClick={() => onCancel(c.id, c.number)}
                    disabled={busy === `challan:${c.id}`}
                    className="h-9 px-3 rounded-md text-xs border border-rose-200 text-rose-700 hover:bg-rose-50 inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {busy === `challan:${c.id}` && <Loader2 size={12} className="animate-spin" />}
                    Cancel
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ─── Sticky deliver bar ─────────────────────────────────────────────────────

function DeliverActionBar({
  so,
  qty,
  busy,
  onCancel,
  onPost,
}: {
  so: SalesOrderShape;
  qty: Record<string, number>;
  busy: boolean;
  onCancel: () => void;
  onPost: () => void;
}) {
  const lines = so.items.filter((l) => (qty[l.id] ?? 0) > 0).length;
  const units = so.items.reduce((s, l) => s + (qty[l.id] ?? 0), 0);
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 bg-white border-t border-[var(--jmn-line)] shadow-[0_-8px_24px_-12px_rgba(14,26,58,0.15)]">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex items-center gap-3">
          <span className="h-9 w-9 rounded-full bg-emerald-50 ring-1 ring-emerald-200 grid place-items-center text-emerald-700 shrink-0">
            <Truck size={15} />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium text-navy">
              Delivering {units} unit{units === 1 ? "" : "s"} across {lines} line{lines === 1 ? "" : "s"}
            </p>
            <p className="text-[11px] text-ink/55 tabular truncate">
              Stock at {so.warehouse?.name ?? "the warehouse"} goes down · {so.order_number}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="h-10 px-4 rounded-md text-sm border border-[var(--jmn-line)] hover:bg-[#FAFAFA] disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onPost}
            disabled={busy || units === 0}
            className="h-10 px-6 rounded-md bg-emerald-700 text-white text-sm font-semibold hover:opacity-95 disabled:opacity-50 inline-flex items-center gap-2"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <ClipboardCheck size={14} />}
            Post challan &amp; update stock
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Small dialogs ──────────────────────────────────────────────────────────

function MarkPaidDialog({
  defaultMethod,
  busy,
  onClose,
  onConfirm,
}: {
  defaultMethod: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: (method: string) => void;
}) {
  const [method, setMethod] = useState(
    SALES_PAYMENT_METHODS.some((m) => m.value === defaultMethod) ? defaultMethod : "cod",
  );
  return (
    <AdminDialog
      open
      onClose={onClose}
      title="Mark as paid"
      description="Records the payment. Stock is not changed; delivery still happens on challans."
      footer={
        <>
          <button type="button" onClick={onClose} className="h-10 px-4 rounded-md text-sm border border-[var(--jmn-line)] hover:bg-white">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm(method)}
            disabled={busy}
            className="h-10 px-4 rounded-md bg-navy text-cream text-sm hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-2"
          >
            {busy && <Loader2 size={13} className="animate-spin" />}
            Mark paid
          </button>
        </>
      }
    >
      <Field label="Payment method">
        <select value={method} onChange={(e) => setMethod(e.target.value)} className="input">
          {SALES_PAYMENT_METHODS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </Field>
    </AdminDialog>
  );
}

function CancelDialog({
  busy,
  onClose,
  onConfirm,
}: {
  busy: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <AdminDialog
      open
      onClose={onClose}
      title="Cancel this sales order?"
      description="Held stock is released and offered to other waiting orders. Linked purchase orders stay open."
      footer={
        <>
          <button type="button" onClick={onClose} className="h-10 px-4 rounded-md text-sm border border-[var(--jmn-line)] hover:bg-white">
            Keep order
          </button>
          <button
            type="button"
            onClick={() => onConfirm(reason)}
            disabled={busy}
            className="h-10 px-4 rounded-md bg-rose-700 text-white text-sm hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-2"
          >
            {busy && <Loader2 size={13} className="animate-spin" />}
            Cancel order
          </button>
        </>
      }
    >
      <Field label="Reason">
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className="input" />
      </Field>
    </AdminDialog>
  );
}
