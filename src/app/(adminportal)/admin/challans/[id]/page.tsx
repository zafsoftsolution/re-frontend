"use client";

/**
 * One delivery challan: print it, fix its date / receiver / notes, and make,
 * link, print or re-date its invoice. The challan side never shows a price.
 */

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CalendarDays, FileCheck2, Link2, Loader2, Unlink, XCircle } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import { ActionBtn, CardTitle, DocStyles, DocumentActions, Field, Meta } from "@/components/admin/doc";
import { ChallanStatusPill, NotInvoicedBadge } from "@/components/admin/challans/ChallanBits";
import CreateInvoiceDialog from "@/components/admin/challans/CreateInvoiceDialog";
import LinkInvoiceDialog from "@/components/admin/challans/LinkInvoiceDialog";
import InvoiceDatesDialog from "@/components/admin/sales/InvoiceDatesDialog";
import { useConfirm, useToast } from "@/context/FeedbackContext";
import { challanPdfPath, challanUnits, invoicePdfPath, isInvoiced } from "@/lib/challans";
import { apiErrorMessage, fmtDay } from "@/lib/customers";
import { djangoAdmin, type DeliveryChallanShape } from "@/lib/django-admin";
import { isIsoDay } from "@/lib/invoice-dates";
import { formatPhone } from "@/lib/phone";

type Dialog = "create" | "link" | "dates" | null;

export default function ChallanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const toast = useToast();
  const confirm = useConfirm();
  const [ch, setCh] = useState<DeliveryChallanShape | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState<"cancel" | "unlink" | null>(null);

  // State only set in promise callbacks (react-hooks/set-state-in-effect).
  function load() {
    return djangoAdmin.deliveryChallans.get(id).then(
      (c) => {
        setError(null);
        setCh(c);
      },
      (e) => setError(apiErrorMessage(e)),
    );
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const back = (
    <Link
      href="/admin/challans"
      className="inline-flex items-center gap-2 h-9 px-3 rounded-md text-sm border border-[var(--jmn-line)] hover:bg-[#FAFAFA]"
    >
      <ArrowLeft size={14} />
      All challans
    </Link>
  );

  if (!ch) {
    return error ? (
      <>
        <PageHeader eyebrow="Sales" title="Challan not found" actions={back} />
        <p role="alert" className="text-ink/60">
          {error}
        </p>
      </>
    ) : (
      <div className="grid place-items-center py-24 text-ink/45">
        <Loader2 size={20} className="animate-spin" aria-label="Loading" />
      </div>
    );
  }

  const cancelled = ch.status === "cancelled";
  const invoiced = isInvoiced(ch) && !!ch.invoice_id;
  const orderId = ch.order_id!;
  const units = challanUnits(ch);
  const pending = ch.pending_units;

  async function cancel() {
    const ok = await confirm({
      title: `Cancel ${ch!.number}?`,
      description: invoiced
        ? `The goods go back to stock and are held for invoice ${ch!.invoice_number}, which stays as it is.`
        : "The goods go back to stock.",
      tone: "danger",
      confirmLabel: "Cancel challan",
      cancelLabel: "Keep",
    });
    if (!ok) return;
    setBusy("cancel");
    try {
      setCh(await djangoAdmin.deliveryChallans.cancel(id));
      toast.success("Challan cancelled");
    } catch (e) {
      toast.error("Couldn't cancel the challan", apiErrorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function unlink() {
    const ok = await confirm({
      title: `Unlink ${ch!.invoice_number}?`,
      description: `The invoice stays, but these ${units} units show as not delivered on it. ${ch!.number} becomes a challan only. If you will not use ${ch!.invoice_number} any more, open it afterwards and cancel it, or the customer is billed twice.`,
      confirmLabel: "Unlink",
      cancelLabel: "Keep linked",
    });
    if (!ok) return;
    setBusy("unlink");
    try {
      setCh(await djangoAdmin.deliveryChallans.unlinkInvoice(id));
      toast.success("Invoice unlinked");
    } catch (e) {
      toast.error("Couldn't unlink the invoice", apiErrorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Delivery challan"
        title={ch.number}
        description={`${ch.customer_company || ch.customer_name || "Walk-in"} · ${fmtDay(ch.challan_date)}`}
        actions={
          <>
            <ChallanStatusPill status={ch.status} />
            {back}
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6">
        <div className="space-y-6 min-w-0">
          <section className="bg-white border border-[var(--jmn-line)] rounded-lg overflow-hidden">
            <header className="px-5 py-4 border-b border-[var(--jmn-line)] flex items-center justify-between gap-3">
              <CardTitle>Goods delivered</CardTitle>
              <span className="text-xs text-ink/55 tabular">
                {units} unit{units === 1 ? "" : "s"}
              </span>
            </header>
            <table className="w-full text-sm" data-testid="challan-items">
              <thead className="bg-[#FAFAFA] text-[10px] tracking-[0.18em] uppercase text-ink/55">
                <tr>
                  <th className="text-left font-medium pl-5 pr-2 py-2.5">Item</th>
                  <th className="hidden sm:table-cell text-left font-medium px-2 py-2.5">Part no.</th>
                  <th className="text-right font-medium pl-2 pr-5 py-2.5">Quantity</th>
                </tr>
              </thead>
              <tbody>
                {ch.items.map((i, n) => (
                  <tr key={`${i.order_item}-${n}`} className="border-t border-[var(--jmn-line)]">
                    <td className="pl-5 pr-2 py-3 text-navy break-words">
                      {i.product_name}
                      {i.part_number && (
                        <span className="sm:hidden block text-[11px] text-ink/50 tabular">{i.part_number}</span>
                      )}
                    </td>
                    <td className="hidden sm:table-cell px-2 py-3 text-ink/65 tabular">{i.part_number || "—"}</td>
                    <td className="pl-2 pr-5 py-3 text-right tabular font-medium text-navy whitespace-nowrap">
                      {i.quantity} <span className="font-normal text-ink/50">{i.unit || "PCS"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {pending > 0 && (
              <p className="px-5 py-3 border-t border-[var(--jmn-line)] text-[13px] text-ink/65">
                {pending} more unit{pending === 1 ? "" : "s"} on this booking not delivered yet.{" "}
                <Link href={`/admin/sales-orders/${orderId}`} className="text-navy underline underline-offset-2">
                  Open booking
                </Link>
              </p>
            )}
          </section>

          <ChallanDetailsForm
            key={`${ch.challan_date}|${ch.delivered_to}|${ch.notes}`}
            challan={ch}
            onSaved={setCh}
          />
        </div>

        <aside className="space-y-4 lg:sticky lg:top-4 self-start min-w-0">
          <section
            className="bg-white border border-[var(--jmn-line)] rounded-lg p-5 space-y-2"
            data-testid="challan-actions"
          >
            <CardTitle className="mb-2">Challan</CardTitle>
            {ch.status === "posted" ? (
              <DocumentActions
                docType="challan"
                id={ch.id}
                number={ch.number}
                hint={ch.number}
                customerEmail={ch.customer_email || undefined}
                pdfUrl={(mode) => challanPdfPath(orderId, ch.id, mode)}
              />
            ) : (
              <p className="text-sm text-ink/55">
                {cancelled ? "This challan is cancelled, so it can't be printed." : "This challan is a draft."}
              </p>
            )}
            {!cancelled && (
              <ActionBtn
                icon={<XCircle size={14} />}
                label="Cancel challan"
                hint="Goods go back to stock"
                danger
                busy={busy === "cancel"}
                onClick={cancel}
              />
            )}
          </section>

          <section
            className="bg-white border border-[var(--jmn-line)] rounded-lg p-5 space-y-2"
            data-testid="invoice-panel"
          >
            <div className="flex items-center justify-between gap-3 mb-2">
              <CardTitle>Invoice</CardTitle>
              {!invoiced && !cancelled && <NotInvoicedBadge />}
            </div>
            {invoiced ? (
              <>
                <div className="space-y-2 text-sm pb-2">
                  <Meta
                    label="Invoice no"
                    value={
                      <Link
                        href={`/admin/sales-orders/${ch.invoice_id}`}
                        className="font-medium text-navy tabular hover:underline"
                      >
                        {ch.invoice_number}
                      </Link>
                    }
                  />
                  <Meta label="Invoice date" value={<span className="tabular">{fmtDay(ch.invoice_date)}</span>} />
                  <Meta label="Due date" value={<span className="tabular">{fmtDay(ch.due_date)}</span>} />
                </div>
                <DocumentActions
                  docType="invoice"
                  id={ch.invoice_id!}
                  number={ch.invoice_number!}
                  hint={ch.invoice_number!}
                  customerEmail={ch.customer_email || undefined}
                  pdfUrl={(mode) => invoicePdfPath(ch.invoice_id!, mode)}
                />
                <ActionBtn
                  icon={<CalendarDays size={14} />}
                  label="Change dates"
                  hint="Invoice date · due date"
                  onClick={() => setDialog("dates")}
                />
                <Link
                  href={`/admin/sales-orders/${ch.invoice_id}`}
                  className="w-full px-3.5 py-2.5 rounded-md text-sm font-medium border border-[var(--jmn-line)] text-navy hover:bg-[#FAFAFA] flex items-center gap-3"
                >
                  <FileCheck2 size={14} aria-hidden />
                  Open invoice
                </Link>
                {ch.status === "posted" && (
                  <ActionBtn
                    icon={<Unlink size={14} />}
                    label="Unlink"
                    hint="Keep both, separate them"
                    busy={busy === "unlink"}
                    onClick={unlink}
                  />
                )}
              </>
            ) : ch.status === "posted" ? (
              <>
                <p className="text-[13px] text-ink/60 pb-1">
                  This challan has no invoice. You can add one now or any time later.
                </p>
                <ActionBtn
                  icon={<FileCheck2 size={14} />}
                  label="Create invoice"
                  hint="Set prices and date"
                  primary
                  onClick={() => setDialog("create")}
                />
                <ActionBtn
                  icon={<Link2 size={14} />}
                  label="Link to an existing invoice"
                  hint="Same customer"
                  onClick={() => setDialog("link")}
                />
              </>
            ) : (
              <p className="text-sm text-ink/55">No invoice.</p>
            )}
          </section>

          <section className="bg-white border border-[var(--jmn-line)] rounded-lg p-5 space-y-3 text-sm">
            <CardTitle>Details</CardTitle>
            <Meta
              label="Customer"
              value={
                ch.customer_id ? (
                  <Link href={`/admin/customers/${ch.customer_id}`} className="text-navy hover:underline">
                    {ch.customer_company || ch.customer_name}
                  </Link>
                ) : (
                  ch.customer_company || ch.customer_name || "Walk-in"
                )
              }
            />
            {ch.customer_company && ch.customer_name && ch.customer_name !== ch.customer_company && (
              <Meta label="Attn" value={ch.customer_name} />
            )}
            {ch.customer_phone && <Meta label="Phone" value={formatPhone(ch.customer_phone)} />}
            {ch.warehouse && <Meta label="Warehouse" value={ch.warehouse} />}
          </section>
        </aside>
      </div>

      {dialog === "create" && (
        <CreateInvoiceDialog challanIds={[ch.id]} onClose={() => setDialog(null)} onCreated={() => load()} />
      )}
      {dialog === "link" && (
        <LinkInvoiceDialog challanId={ch.id} onClose={() => setDialog(null)} onLinked={setCh} />
      )}
      {dialog === "dates" && ch.invoice_id && (
        <InvoiceDatesDialog
          orderId={ch.invoice_id}
          invoiceNumber={ch.invoice_number ?? ""}
          invoiceDate={ch.invoice_date}
          dueDate={ch.due_date}
          onClose={() => setDialog(null)}
          onSaved={() => load()}
        />
      )}
      <DocStyles />
    </>
  );
}

function ChallanDetailsForm({
  challan,
  onSaved,
}: {
  challan: DeliveryChallanShape;
  onSaved: (c: DeliveryChallanShape) => void;
}) {
  const toast = useToast();
  const [date, setDate] = useState(challan.challan_date);
  const [to, setTo] = useState(challan.delivered_to);
  const [notes, setNotes] = useState(challan.notes);
  const [saving, setSaving] = useState(false);
  const locked = challan.status === "cancelled";
  const dirty = date !== challan.challan_date || to !== challan.delivered_to || notes !== challan.notes;

  async function save() {
    if (!isIsoDay(date)) {
      toast.error("Pick the challan date");
      return;
    }
    setSaving(true);
    try {
      const c = await djangoAdmin.deliveryChallans.update(challan.id, {
        challan_date: date,
        delivered_to: to.trim(),
        notes: notes.trim(),
      });
      toast.success("Challan saved");
      onSaved(c);
    } catch (e) {
      toast.error("Couldn't save the challan", apiErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (dirty && !saving) save();
      }}
      className="bg-white border border-[var(--jmn-line)] rounded-lg p-5 space-y-3"
    >
      <CardTitle>Printed on the challan</CardTitle>
      <div className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-3">
        <Field label="Challan date" required>
          <input
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            disabled={locked}
            className="input"
          />
        </Field>
        <Field label="Delivered to">
          <input
            value={to}
            onChange={(e) => setTo(e.target.value)}
            maxLength={200}
            disabled={locked}
            className="input"
            autoComplete="off"
          />
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            disabled={locked}
            className="input"
          />
        </Field>
      </div>
      {!locked && (
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={!dirty || saving}
            className="h-9 px-4 rounded-md bg-navy text-cream text-sm hover:opacity-90 disabled:opacity-40 inline-flex items-center gap-2"
          >
            {saving && <Loader2 size={13} className="animate-spin" aria-hidden />}
            Save changes
          </button>
        </div>
      )}
    </form>
  );
}
