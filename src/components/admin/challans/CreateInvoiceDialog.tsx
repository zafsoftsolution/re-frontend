"use client";

/**
 * One invoice for one or more challans of the same customer. This is the only
 * place a challan gets prices; the challan itself never shows them.
 */

import { useEffect, useId, useState } from "react";
import { Loader2 } from "lucide-react";
import AdminDialog, { btn, field } from "@/components/admin/ui/AdminDialog";
import { fmtMoney } from "@/components/admin/doc";
import { useToast } from "@/context/FeedbackContext";
import { invoiceTotals } from "@/lib/challans";
import { apiErrorMessage, fmtDay, today } from "@/lib/customers";
import { djangoAdmin, type ChallanInvoiceDraft, type SalesOrderShape } from "@/lib/django-admin";
import { addDays, invoiceDatesError } from "@/lib/invoice-dates";
import { cn } from "@/lib/utils";

const n = (v: string) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export default function CreateInvoiceDialog({
  challanIds,
  onClose,
  onCreated,
}: {
  challanIds: string[];
  onClose: () => void;
  onCreated: (so: SalesOrderShape) => void;
}) {
  const toast = useToast();
  const uid = useId();
  const idsKey = challanIds.join(",");
  const [draft, setDraft] = useState<ChallanInvoiceDraft | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [invoiceDate, setInvoiceDate] = useState(today);
  /** null = follow the customer's terms. */
  const [dueManual, setDueManual] = useState<string | null>(null);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [extra, setExtra] = useState({ discount: "0", shipping: "0", tax: "0" });
  const [billPending, setBillPending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    djangoAdmin.deliveryChallans.invoiceDraft(idsKey.split(",")).then(
      (d) => {
        if (!alive) return;
        setDraft(d);
        setPrices(Object.fromEntries(d.lines.map((l) => [l.order_item, l.unit_price])));
        setExtra({ discount: d.discount, shipping: d.shipping, tax: d.tax });
      },
      (e) => alive && setLoadError(apiErrorMessage(e)),
    );
    return () => {
      alive = false;
    };
  }, [idsKey]);

  const dueDate = dueManual ?? (draft ? addDays(invoiceDate, draft.payment_terms_days) : "");
  const lines = (draft?.lines ?? [])
    .map((l) => ({ ...l, quantity: billPending ? l.ordered : l.delivered }))
    .filter((l) => l.quantity > 0);
  const totals = invoiceTotals(
    lines.map((l) => ({
      quantity: l.quantity,
      unit_price: n(prices[l.order_item] ?? ""),
      discount_pct: n(l.discount_pct),
      tax_pct: n(l.tax_pct),
    })),
    { discount: n(extra.discount), shipping: n(extra.shipping), tax: n(extra.tax) },
  );

  async function save() {
    if (!draft) return;
    const problem = invoiceDatesError(invoiceDate, dueDate);
    if (problem) return setError(problem);
    const bad = lines.find((l) => {
      const v = prices[l.order_item] ?? "";
      return v.trim() === "" || !(Number(v) >= 0);
    });
    if (bad) return setError(`Enter a price for ${bad.product_name}.`);
    if (Object.values(extra).some((v) => n(v) < 0)) return setError("Discount, delivery and VAT can't be negative.");
    if (n(extra.discount) > totals.subtotal) return setError("The discount is more than the subtotal.");
    setError(null);
    setSaving(true);
    try {
      const so = await djangoAdmin.deliveryChallans.createInvoice({
        challans: challanIds,
        invoice_date: invoiceDate,
        ...(dueDate ? { due_date: dueDate } : {}),
        discount: n(extra.discount),
        shipping: n(extra.shipping),
        tax: n(extra.tax),
        lines: lines.map((l) => ({ order_item: l.order_item, unit_price: n(prices[l.order_item]) })),
        ...(draft.pending_units > 0 ? { bill_pending: billPending } : {}),
      });
      toast.success(`Invoice ${so.invoice_number ?? ""} created`, `Dated ${fmtDay(so.invoice_date)}`);
      onCreated(so);
      onClose();
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const pending = draft?.pending_units ?? 0;
  const many = (draft?.challans.length ?? 0) > 1;

  return (
    <AdminDialog
      open
      wide
      onClose={onClose}
      title={many ? `One invoice for ${draft!.challans.length} challans` : "Create invoice"}
      description={
        draft ? (
          <>
            {draft.customer.company || draft.customer.name || "Walk-in"} ·{" "}
            <span className="tabular">{draft.challans.map((c) => c.number).join(", ")}</span>
          </>
        ) : undefined
      }
      footer={
        <>
          <button type="button" onClick={onClose} className={btn.secondary}>
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!draft || saving || lines.length === 0}
            className={btn.primary}
          >
            {saving && <Loader2 size={13} className="animate-spin" aria-hidden />}
            Create invoice
          </button>
        </>
      }
    >
      {!draft ? (
        loadError ? (
          <p role="alert" className="py-6 text-sm text-rose-700">
            {loadError}
          </p>
        ) : (
          <div className="py-10 grid place-items-center text-ink/45">
            <Loader2 size={18} className="animate-spin" aria-label="Loading" />
          </div>
        )
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="min-w-0">
              <label htmlFor={`${uid}-inv`} className={field.label}>
                Invoice date
              </label>
              <input
                id={`${uid}-inv`}
                type="date"
                required
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className={field.input}
              />
              <p className={field.hint}>Today, earlier or a future date. You can change it later.</p>
            </div>
            <div className="min-w-0">
              <label htmlFor={`${uid}-due`} className={field.label}>
                Due date
              </label>
              <input
                id={`${uid}-due`}
                type="date"
                value={dueDate}
                min={invoiceDate || undefined}
                onChange={(e) => setDueManual(e.target.value)}
                className={field.input}
              />
              <p className={field.hint}>Customer terms: {draft.payment_terms_days} days.</p>
            </div>
          </div>

          {pending > 0 && (
            <fieldset className="border border-amber-200 bg-amber-50 px-3 py-3 text-[13px] text-amber-900 space-y-2">
              <legend className="sr-only">Units not delivered yet</legend>
              <p className="font-medium">
                {pending} unit{pending === 1 ? " is" : "s are"} not delivered yet.
              </p>
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="radio"
                  name={`${uid}-pending`}
                  checked={!billPending}
                  onChange={() => setBillPending(false)}
                  className="mt-0.5 h-4 w-4 shrink-0"
                />
                <span>Bill only what was delivered. The undelivered units are dropped from this booking.</span>
              </label>
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="radio"
                  name={`${uid}-pending`}
                  checked={billPending}
                  onChange={() => setBillPending(true)}
                  className="mt-0.5 h-4 w-4 shrink-0"
                />
                <span>Bill everything. The rest is delivered later on another challan.</span>
              </label>
            </fieldset>
          )}

          <ul
            className="border border-[var(--jmn-line)] divide-y divide-[var(--jmn-line)]"
            aria-label="Invoice lines"
          >
            {lines.map((l) => (
              <li key={l.order_item} className="px-3 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="min-w-0 flex-1 basis-48">
                  <span className="block text-sm text-navy break-words">{l.product_name}</span>
                  <span className="block text-[11px] text-ink/55 tabular break-words">
                    {[l.part_number, many ? l.challan_numbers.join(", ") : ""].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="text-sm tabular text-ink/75 whitespace-nowrap">
                  {l.quantity} {l.unit} ×
                </span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  value={prices[l.order_item] ?? ""}
                  onChange={(e) => setPrices((p) => ({ ...p, [l.order_item]: e.target.value }))}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label={`Unit price for ${l.product_name}`}
                  className={cn(field.input, "!w-28 text-right tabular")}
                />
                <span className="ml-auto text-sm font-medium text-navy tabular whitespace-nowrap">
                  {fmtMoney(
                    invoiceTotals(
                      [
                        {
                          quantity: l.quantity,
                          unit_price: n(prices[l.order_item] ?? ""),
                          discount_pct: n(l.discount_pct),
                          tax_pct: n(l.tax_pct),
                        },
                      ],
                      { discount: 0, shipping: 0, tax: 0 },
                    ).total,
                  )}
                </span>
              </li>
            ))}
          </ul>

          <div className="grid grid-cols-3 gap-3">
            {(
              [
                ["discount", "Discount"],
                ["shipping", "Delivery"],
                ["tax", "VAT"],
              ] as const
            ).map(([k, label]) => (
              <div key={k} className="min-w-0">
                <label htmlFor={`${uid}-${k}`} className={field.label}>
                  {label}
                </label>
                <input
                  id={`${uid}-${k}`}
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  value={extra[k]}
                  onChange={(e) => setExtra((x) => ({ ...x, [k]: e.target.value }))}
                  className={cn(field.input, "tabular")}
                />
              </div>
            ))}
          </div>

          <div className="flex items-baseline justify-between border-t border-[var(--jmn-line)] pt-3">
            <span className="text-sm font-medium text-navy">Invoice total</span>
            <span className="text-xl font-semibold text-navy tabular" data-testid="invoice-total">
              {fmtMoney(totals.total)}
            </span>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className={cn(field.error, "mt-3")}>
          {error}
        </p>
      )}
    </AdminDialog>
  );
}
