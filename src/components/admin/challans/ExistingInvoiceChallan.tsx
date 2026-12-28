"use client";

/**
 * "New delivery challan" for an invoice that is already made: pick the
 * invoice, set how many of each undelivered line go out now, create the
 * challan on it. Quantities only — no prices here.
 */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Search } from "lucide-react";
import { Field, QtyStepper, Row } from "@/components/admin/doc";
import { useToast } from "@/context/FeedbackContext";
import { challanHref } from "@/lib/challans";
import { apiErrorMessage, fmtDay, today } from "@/lib/customers";
import {
  djangoAdmin,
  type FulfilmentStatus,
  type SalesLine,
  type SalesOrderListRow,
  type SalesOrderShape,
} from "@/lib/django-admin";
import { isIsoDay } from "@/lib/invoice-dates";

/** The API takes a comma list; the client type only names single values. */
const NOT_DELIVERED = "awaiting_stock,ready,partially_delivered" as FulfilmentStatus;

const left = (l: SalesLine) => Math.max(0, l.quantity - l.qty_delivered);

export default function ExistingInvoiceChallan() {
  const router = useRouter();
  const toast = useToast();
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<SalesOrderListRow[] | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [so, setSo] = useState<SalesOrderShape | null>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [challanDate, setChallanDate] = useState(today);
  const [deliveredTo, setDeliveredTo] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setSearch(input.trim()), 300);
    return () => window.clearTimeout(t);
  }, [input]);

  useEffect(() => {
    let alive = true;
    djangoAdmin.salesOrders
      .list({
        invoiced: "yes",
        fulfilment_status: NOT_DELIVERED,
        search: search || undefined,
        page_size: 20,
        ordering: "-invoiced_at",
      })
      .then(
        (d) => {
          if (!alive) return;
          setError(null);
          const all = Array.isArray(d) ? (d as SalesOrderListRow[]) : d.results;
          setRows(all.filter((r) => r.status !== "cancelled"));
        },
        (e) => alive && setError(apiErrorMessage(e)),
      );
    return () => {
      alive = false;
    };
  }, [search]);

  async function pick(id: string) {
    setOpening(id);
    setError(null);
    try {
      const o = await djangoAdmin.salesOrders.get(id);
      setSo(o);
      setQty(Object.fromEntries(o.items.map((l) => [l.id, left(l)])));
      setDeliveredTo(o.customer.company || o.customer.name || "");
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setOpening(null);
    }
  }

  const open = so ? so.items.filter((l) => left(l) > 0) : [];
  const units = open.reduce((s, l) => s + (qty[l.id] ?? 0), 0);
  const inStock = (l: SalesLine) => l.qty_held + l.available_now;
  const short = open.filter((l) => l.product && (qty[l.id] ?? 0) > inStock(l));

  async function create() {
    if (!so) return;
    if (!isIsoDay(challanDate)) return setError("Pick the challan date.");
    setSaving(true);
    setError(null);
    try {
      const ch = await djangoAdmin.deliveryChallans.create({
        order: so.id,
        items: open
          .filter((l) => (qty[l.id] ?? 0) > 0)
          .map((l) => ({ order_item: l.id, quantity: qty[l.id] })),
        notes: notes.trim(),
        delivered_to: deliveredTo.trim(),
        challan_date: challanDate,
        deliver_full: true,
        post: true,
      });
      toast.success(`Challan ${ch.number} created`, `Linked to invoice ${so.invoice_number}`);
      router.push(challanHref(ch.id));
    } catch (e) {
      setError(apiErrorMessage(e));
      setSaving(false);
    }
  }

  const errorBox = error && (
    <p role="alert" className="px-4 py-3 rounded-md bg-rose-50 ring-1 ring-rose-200 text-rose-700 text-sm">
      {error}
    </p>
  );

  if (!so) {
    return (
      <section className="bg-white border border-[var(--jmn-line)] rounded-lg p-4 space-y-3">
        <h2 className="text-[10px] tracking-[0.3em] uppercase text-gold">Pick the invoice</h2>
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/45" aria-hidden />
          <input
            type="search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Search invoice no., customer, phone, part no.…"
            aria-label="Search invoices to deliver"
            className="input !pl-9"
          />
        </div>
        {errorBox}
        {rows === null ? (
          !error && (
            <div className="py-10 grid place-items-center text-ink/45">
              <Loader2 size={18} className="animate-spin" aria-label="Loading" />
            </div>
          )
        ) : rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink/55">
            {search ? "No matching invoice with goods left to deliver." : "Every invoice is fully delivered."}
          </p>
        ) : (
          <ul
            className="border border-[var(--jmn-line)] rounded-md divide-y divide-[var(--jmn-line)]"
            aria-label="Invoices to deliver"
          >
            {rows.map((r) => {
              const rest = Math.max(0, r.units - r.units_delivered);
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => pick(r.id)}
                    disabled={opening !== null}
                    className="w-full px-4 py-3 text-left hover:bg-[#FAFAFA] flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 disabled:opacity-60"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-navy tabular">{r.invoice_number}</span>
                      <span className="block text-xs text-ink/60 break-words">
                        {r.customer.company || r.customer.name || "Walk-in"}
                      </span>
                    </span>
                    <span className="text-xs text-ink/60 tabular inline-flex items-center gap-2">
                      {opening === r.id && <Loader2 size={12} className="animate-spin" aria-hidden />}
                      {rest} unit{rest === 1 ? "" : "s"} to deliver
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-6">
      <div className="space-y-5 min-w-0">
        {errorBox}
        <section className="bg-white border border-[var(--jmn-line)] rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium text-navy tabular">{so.invoice_number}</p>
              <p className="text-sm text-ink/65 break-words">
                {so.customer.company || so.customer.name || "Walk-in"} · dated {fmtDay(so.invoice_date)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSo(null);
                setError(null);
              }}
              className="text-xs text-navy hover:underline"
            >
              Pick another invoice
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-3 border-t border-[var(--jmn-line)]">
            <Field label="Challan date" required>
              <input
                type="date"
                value={challanDate}
                onChange={(e) => setChallanDate(e.target.value)}
                className="input"
              />
            </Field>
            <Field label="Delivered to" className="col-span-2 md:col-span-3">
              <input
                value={deliveredTo}
                onChange={(e) => setDeliveredTo(e.target.value)}
                maxLength={200}
                className="input"
                autoComplete="off"
              />
            </Field>
            <Field label="Notes" className="col-span-2 md:col-span-4">
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                className="input"
                placeholder="Printed on the challan"
              />
            </Field>
          </div>
        </section>

        <section className="bg-white border border-[var(--jmn-line)] rounded-lg overflow-hidden">
          <h2 className="px-4 py-3 border-b border-[var(--jmn-line)] text-[10px] tracking-[0.3em] uppercase text-gold">
            Goods to deliver
          </h2>
          {open.length === 0 ? (
            <p className="px-4 py-8 text-sm text-center text-ink/55">Everything on this invoice is delivered.</p>
          ) : (
            <ul className="divide-y divide-[var(--jmn-line)]">
              {open.map((l) => (
                <li key={l.id} className="px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="min-w-0 flex-1 basis-44">
                    <p className="text-sm font-medium text-navy break-words">{l.product_name}</p>
                    <p className="text-[11px] text-ink/50 tabular">
                      {[
                        l.part_number_text || l.product?.part_number,
                        `${left(l)} of ${l.quantity} to deliver`,
                        l.product ? `${inStock(l)} in stock` : "not in catalogue",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="w-[120px] shrink-0">
                    <QtyStepper
                      value={qty[l.id] ?? 0}
                      min={0}
                      max={left(l)}
                      label={`Deliver now: ${l.product_name}`}
                      onChange={(v) =>
                        setQty((q) => ({ ...q, [l.id]: Math.max(0, Math.min(left(l), Math.floor(v || 0))) }))
                      }
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {short.length > 0 && (
            <div
              role="status"
              data-testid="stock-warning"
              className="px-4 py-3 border-t border-amber-200 bg-amber-50 text-amber-900 text-[13px] space-y-1"
            >
              {short.map((l) => (
                <p key={l.id} className="flex items-start gap-2">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden />
                  <span>
                    <span className="font-medium">{l.product_name}:</span> System shows {inStock(l)} in stock. The
                    challan will still say {qty[l.id]} and the stock record is corrected.
                  </span>
                </p>
              ))}
            </div>
          )}
        </section>
      </div>

      <aside className="space-y-4 xl:sticky xl:top-4 self-start">
        <section className="bg-white border border-[var(--jmn-line)] rounded-lg p-5 space-y-2">
          <h2 className="text-[10px] tracking-[0.3em] uppercase text-gold mb-1">Delivery challan</h2>
          <Row label="Invoice" value={so.invoice_number ?? ""} />
          <Row label="Units on this challan" value={String(units)} />
        </section>
        <button
          type="button"
          onClick={create}
          disabled={saving || units === 0}
          className="w-full h-12 rounded-md font-medium hover:opacity-90 disabled:opacity-40 inline-flex items-center justify-center gap-2 text-base bg-navy text-cream"
        >
          {saving && <Loader2 size={14} className="animate-spin" aria-hidden />}
          Create challan
        </button>
      </aside>
    </div>
  );
}
