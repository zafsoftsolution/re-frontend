"use client";

/**
 * Link a challan to an invoice that already exists: the goods count as
 * delivered on that invoice. Invoices that don't fit stay listed, disabled,
 * with the reason.
 */

import { useEffect, useState } from "react";
import { Loader2, Search } from "lucide-react";
import AdminDialog, { btn, field } from "@/components/admin/ui/AdminDialog";
import { useToast } from "@/context/FeedbackContext";
import { apiErrorMessage, fmtDay } from "@/lib/customers";
import { DjangoApiError, djangoAdmin, type DeliveryChallanShape, type LinkableInvoice } from "@/lib/django-admin";
import { cn } from "@/lib/utils";

export default function LinkInvoiceDialog({
  challanId,
  onClose,
  onLinked,
}: {
  challanId: string;
  onClose: () => void;
  onLinked: (challan: DeliveryChallanShape) => void;
}) {
  const toast = useToast();
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<LinkableInvoice[] | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** Set when linking would drop undelivered units: the next click confirms. */
  const [dropAsk, setDropAsk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setSearch(input.trim()), 300);
    return () => window.clearTimeout(t);
  }, [input]);

  useEffect(() => {
    let alive = true;
    djangoAdmin.deliveryChallans.linkableInvoices(challanId, search).then(
      (r) => {
        if (!alive) return;
        setError(null);
        setRows(r);
      },
      (e) => alive && setError(apiErrorMessage(e)),
    );
    return () => {
      alive = false;
    };
  }, [challanId, search]);

  const choice = rows?.find((r) => r.id === picked && r.can_link);

  async function link() {
    if (!choice) return;
    setSaving(true);
    setError(null);
    try {
      const ch = await djangoAdmin.deliveryChallans.linkInvoice(challanId, choice.id, !!dropAsk);
      toast.success("Invoice linked", `${ch.number} · ${choice.invoice_number}`);
      onLinked(ch);
      onClose();
    } catch (e) {
      if (e instanceof DjangoApiError && e.code === "pending_units") setDropAsk(e.message);
      else setError(apiErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminDialog
      open
      onClose={onClose}
      title="Link to an existing invoice"
      description="The goods on this challan will count as delivered on the invoice."
      footer={
        <>
          <button type="button" onClick={onClose} className={btn.secondary}>
            Cancel
          </button>
          <button type="button" onClick={link} disabled={!choice || saving} className={btn.primary}>
            {saving && <Loader2 size={13} className="animate-spin" aria-hidden />}
            {dropAsk ? "Link and drop the rest" : "Link invoice"}
          </button>
        </>
      }
    >
      <div className="relative mb-3">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/45" aria-hidden />
        <input
          type="search"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Search invoice number…"
          aria-label="Search invoices"
          className={cn(field.input, "pl-9")}
        />
      </div>
      {dropAsk && (
        <p role="alert" className="mb-3 px-3 py-2 rounded-md bg-amber-50 ring-1 ring-amber-200 text-amber-900 text-sm">
          {dropAsk}
        </p>
      )}
      {error && (
        <p role="alert" className={cn(field.error, "mb-2")}>
          {error}
        </p>
      )}
      {rows === null ? (
        !error && (
          <div className="py-8 grid place-items-center text-ink/45">
            <Loader2 size={18} className="animate-spin" aria-label="Loading" />
          </div>
        )
      ) : rows.length === 0 ? (
        <p className="py-6 text-sm text-center text-ink/55">
          {search
            ? "No matching invoice for this customer."
            : "This customer has no invoice waiting for delivery. Use “Create invoice” instead."}
        </p>
      ) : (
        <ul className="border border-[var(--jmn-line)] divide-y divide-[var(--jmn-line)]" aria-label="Invoices">
          {rows.map((r) => (
            <li key={r.id}>
              <label
                className={cn(
                  "flex items-start gap-3 px-3 py-2.5",
                  r.can_link ? "cursor-pointer hover:bg-[#FAFAFA]" : "cursor-not-allowed bg-[#FAFAFA]",
                )}
              >
                <input
                  type="radio"
                  name="link-invoice"
                  value={r.id}
                  checked={picked === r.id}
                  disabled={!r.can_link}
                  onChange={() => {
                    setPicked(r.id);
                    setDropAsk(null);
                  }}
                  className="mt-1 h-4 w-4 shrink-0"
                />
                <span className={cn("min-w-0 flex-1", !r.can_link && "text-ink/55")}>
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className={cn("text-sm font-medium tabular", r.can_link && "text-navy")}>
                      {r.invoice_number}
                    </span>
                    <span className="text-xs text-ink/60 tabular">{fmtDay(r.invoice_date)}</span>
                  </span>
                  <span className="block text-xs text-ink/65 truncate">
                    {r.customer_company || r.customer_name || "Walk-in"}
                  </span>
                  <span className="block text-xs text-ink/55 tabular">
                    {r.units_to_deliver} unit{r.units_to_deliver === 1 ? "" : "s"} still to deliver
                  </span>
                  {!r.can_link && r.reason && (
                    <span className="block text-xs text-amber-800 mt-0.5 break-words">{r.reason}</span>
                  )}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </AdminDialog>
  );
}
