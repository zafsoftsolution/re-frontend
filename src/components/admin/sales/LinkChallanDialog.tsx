"use client";

/**
 * Link an existing challan to this order's invoice: the goods on the challan
 * count as delivered on the invoice. Challans that don't fit stay listed,
 * disabled, with the reason.
 */

import { useEffect, useState } from "react";
import { Loader2, Search } from "lucide-react";
import AdminDialog, { btn, field } from "@/components/admin/ui/AdminDialog";
import { useToast } from "@/context/FeedbackContext";
import { DjangoApiError, djangoAdmin, type LinkableChallan } from "@/lib/django-admin";
import { fmtDay } from "@/lib/customers";
import { challanItemsSummary } from "@/lib/challans";
import { cn } from "@/lib/utils";

export default function LinkChallanDialog({
  orderId,
  invoiceNumber,
  onClose,
  onLinked,
}: {
  orderId: string;
  invoiceNumber: string;
  onClose: () => void;
  onLinked: () => void;
}) {
  const toast = useToast();
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<{ key: string; rows: LinkableChallan[] } | null>(null);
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
    djangoAdmin.salesOrders.linkableChallans(orderId, search).then(
      (rows) => {
        if (!alive) return;
        setError(null);
        setData({ key: search, rows });
      },
      (e) => alive && setError((e as Error).message),
    );
    return () => {
      alive = false;
    };
  }, [orderId, search]);

  const rows = data?.rows ?? [];
  const choice = rows.find((r) => r.id === picked && r.can_link);

  async function link() {
    if (!choice) return;
    setSaving(true);
    setError(null);
    try {
      await djangoAdmin.deliveryChallans.linkInvoice(choice.id, orderId, !!dropAsk);
      toast.success("Challan linked", `${choice.number} · ${invoiceNumber}`);
      onLinked();
      onClose();
    } catch (e) {
      if (e instanceof DjangoApiError && e.code === "pending_units") setDropAsk(e.message);
      else setError((e as Error).message || "Couldn't link the challan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminDialog
      open
      onClose={onClose}
      title="Link a challan"
      description={`Goods already sent on a challan count as delivered on ${invoiceNumber}.`}
      footer={
        <>
          <button type="button" onClick={onClose} className={btn.secondary}>
            Cancel
          </button>
          <button type="button" onClick={link} disabled={!choice || saving} className={btn.primary}>
            {saving && <Loader2 size={13} className="animate-spin" aria-hidden />}
            {dropAsk ? "Link and drop the rest" : "Link challan"}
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
          placeholder="Search challan number…"
          aria-label="Search challans"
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
      {data === null ? (
        !error && (
          <div className="py-8 grid place-items-center text-ink/45">
            <Loader2 size={18} className="animate-spin" aria-label="Loading" />
          </div>
        )
      ) : rows.length === 0 ? (
        <p className="py-6 text-sm text-center text-ink/55">
          {search ? "No matching challan." : "This customer has no challan waiting for an invoice."}
        </p>
      ) : (
        <ul className="border border-[var(--jmn-line)] divide-y divide-[var(--jmn-line)]" aria-label="Challans">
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
                  name="link-challan"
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
                    <span className={cn("text-sm font-medium tabular", r.can_link && "text-navy")}>{r.number}</span>
                    <span className="text-xs text-ink/60 tabular">
                      {fmtDay(r.challan_date)} · {r.units} unit{r.units === 1 ? "" : "s"}
                    </span>
                  </span>
                  <span className="block text-xs text-ink/65 truncate">
                    {r.customer_company || r.customer_name || "Walk-in"}
                  </span>
                  <span className="block text-xs text-ink/55 break-words">{challanItemsSummary(r)}</span>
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
