"use client";

/**
 * Sourcing queue: every sales-order line with units still to buy, grouped
 * by preferred supplier ("Unknown supplier" last). Tick lines, set a
 * supplier, then "Create purchase orders": the server appends to an open
 * draft PO per supplier + warehouse or creates one.
 */

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ClipboardCheck, Loader2, PackageSearch, RefreshCw } from "lucide-react";
import {
  djangoAdmin,
  type SourcingQueueGroup,
  type SourcingQueueLine,
  type SourcingPosResult,
  type SupplierShape,
} from "@/lib/django-admin";
import PageHeader from "@/components/admin/PageHeader";
import { DocStyles } from "@/components/admin/doc";
import { NewSupplierInline } from "@/components/admin/sales/CreateSourcingPosDialog";
import { useToast } from "@/context/FeedbackContext";
import { productIdentLine } from "@/lib/admin/products";
import { cn } from "@/lib/utils";

type Draft = { selected: boolean; supplier: string; quantity: string; unit_cost: string };

function lineName(l: SourcingQueueLine) {
  return l.product?.name || l.product_name || "Unnamed part";
}

export default function SourcingQueuePage() {
  const toast = useToast();
  const [groups, setGroups] = useState<SourcingQueueGroup[] | null>(null);
  const [suppliers, setSuppliers] = useState<SupplierShape[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(true);
  const [busy, setBusy] = useState(false);
  const [bulkSupplier, setBulkSupplier] = useState("");
  const [created, setCreated] = useState<SourcingPosResult | null>(null);

  // State only set in promise callbacks (react-hooks/set-state-in-effect).
  function fetchQueue() {
    return djangoAdmin.sourcingQueue
      .get()
      .then(
        (data) => {
          setError(null);
          const gs = data.groups ?? [];
          // Known suppliers first (by name), "Unknown supplier" last.
          gs.sort((a, b) =>
            !a.supplier ? 1 : !b.supplier ? -1 : a.supplier.name.localeCompare(b.supplier.name),
          );
          setGroups(gs);
          const next: Record<string, Draft> = {};
          for (const g of gs) {
            for (const l of g.lines) {
              next[l.order_item] = {
                selected: false,
                supplier: l.preferred_supplier?.id ?? g.supplier?.id ?? "",
                quantity: String(l.qty_unsourced),
                unit_cost: l.estimated_unit_cost ?? "",
              };
            }
          }
          setDrafts(next);
        },
        (e) => setError((e as Error).message),
      )
      .finally(() => setRefreshing(false));
  }

  function load() {
    setRefreshing(true);
    return fetchQueue();
  }

  useEffect(() => {
    fetchQueue();
    djangoAdmin.suppliers.list({ page_size: 200, status: "active" }).then(
      (data) => {
        const d = data as { results: SupplierShape[] } | SupplierShape[];
        setSuppliers(Array.isArray(d) ? d : d.results);
      },
      () => {},
    );
  }, []);

  const allLines = useMemo(() => (groups ?? []).flatMap((g) => g.lines), [groups]);
  const selected = allLines.filter((l) => drafts[l.order_item]?.selected);
  const selectedUnits = selected.reduce((s, l) => s + (Number(drafts[l.order_item]?.quantity) || 0), 0);
  const totalUnits = allLines.reduce((s, l) => s + l.qty_unsourced, 0);

  const patch = (id: string, p: Partial<Draft>) =>
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...p } }));

  function toggleGroup(g: SourcingQueueGroup, on: boolean) {
    setDrafts((prev) => {
      const next = { ...prev };
      for (const l of g.lines) next[l.order_item] = { ...next[l.order_item], selected: on };
      return next;
    });
  }

  function applyBulkSupplier(id: string) {
    setBulkSupplier(id);
    if (!id) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const [k, d] of Object.entries(next)) if (d.selected) next[k] = { ...d, supplier: id };
      return next;
    });
  }

  async function createPos() {
    if (selected.length === 0) return;
    const missing = selected.filter((l) => !drafts[l.order_item].supplier);
    if (missing.length) {
      toast.error("Pick a supplier", `${missing.length} ticked line${missing.length === 1 ? " has" : "s have"} no supplier.`);
      return;
    }
    const bad = selected.find((l) => {
      const q = Math.floor(Number(drafts[l.order_item].quantity));
      return !(q > 0) || q > l.qty_unsourced;
    });
    if (bad) {
      toast.error("Check the quantity", `${lineName(bad)}: 1–${bad.qty_unsourced}.`);
      return;
    }
    setBusy(true);
    try {
      const res = await djangoAdmin.sourcingQueue.createPos(
        selected.map((l) => {
          const d = drafts[l.order_item];
          return {
            order_item: l.order_item,
            supplier: d.supplier,
            quantity: Math.floor(Number(d.quantity)),
            unit_cost: d.unit_cost.trim() === "" ? null : Number(d.unit_cost),
          };
        }),
      );
      setCreated(res);
      toast.success(
        `${res.purchase_orders.length} purchase order${res.purchase_orders.length === 1 ? "" : "s"} ready`,
        res.purchase_orders.map((p) => p.po_number).join(", "),
      );
      await load();
    } catch (e) {
      toast.error("Couldn't create purchase orders", (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Sales"
        title="Sourcing"
        description="Parts customers ordered that we still have to buy. Tick lines, set the supplier, create purchase orders."
        actions={
          <button
            type="button"
            onClick={load}
            disabled={refreshing}
            className="inline-flex items-center gap-2 h-9 px-3 rounded-md text-sm border border-[var(--jmn-line)] hover:bg-[#FAFAFA] disabled:opacity-50"
          >
            <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
            Refresh
          </button>
        }
      />

      {error && (
        <div role="alert" className="mb-4 px-4 py-3 rounded-md bg-rose-50 ring-1 ring-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      {created && created.purchase_orders.length > 0 && (
        <div className="mb-4 px-4 py-3 rounded-md bg-emerald-50 ring-1 ring-emerald-200 text-emerald-900 text-sm flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-medium">Draft purchase orders:</span>
          {created.purchase_orders.map((p) => (
            <Link key={p.id} href={`/admin/purchase-orders/${p.id}`} className="underline tabular">
              {p.po_number}
            </Link>
          ))}
          <button type="button" onClick={() => setCreated(null)} className="ml-auto text-xs opacity-70 hover:opacity-100">
            Dismiss
          </button>
        </div>
      )}

      {groups === null ? (
        <div className="bg-white border border-[var(--jmn-line)] rounded-lg p-12 grid place-items-center text-ink/45">
          {error ? <span className="text-sm">Couldn&apos;t load the queue.</span> : <Loader2 size={20} className="animate-spin" />}
        </div>
      ) : allLines.length === 0 ? (
        <div className="bg-white border border-[var(--jmn-line)] rounded-lg px-6 py-16 text-center">
          <PackageSearch size={22} className="mx-auto text-ink/30 mb-2" />
          <p className="text-sm text-ink/65">Nothing to source. Every ordered part is in stock or on a purchase order.</p>
        </div>
      ) : (
        <>
          <p className="mb-3 text-xs text-ink/55 tabular">
            {allLines.length} line{allLines.length === 1 ? "" : "s"} · {totalUnits} unit
            {totalUnits === 1 ? "" : "s"} to buy
          </p>
          <div className="space-y-5">
            {groups.map((g) => {
              const allOn = g.lines.every((l) => drafts[l.order_item]?.selected);
              const units = g.lines.reduce((s, l) => s + l.qty_unsourced, 0);
              const key = g.supplier?.id ?? "unknown";
              return (
                <section key={key} className="bg-white border border-[var(--jmn-line)] rounded-lg overflow-hidden">
                  <header
                    className={cn(
                      "px-4 py-3 border-b border-[var(--jmn-line)] flex flex-wrap items-center justify-between gap-3",
                      !g.supplier && "bg-amber-50/60",
                    )}
                  >
                    <label className="inline-flex items-center gap-3 cursor-pointer min-w-0">
                      <input
                        type="checkbox"
                        checked={allOn}
                        onChange={(e) => toggleGroup(g, e.target.checked)}
                        className="h-4 w-4"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-navy truncate">
                          {g.supplier ? g.supplier.name : "Unknown supplier"}
                          {g.supplier?.code && (
                            <span className="ml-2 text-[11px] text-ink/45 tabular">{g.supplier.code}</span>
                          )}
                        </span>
                        <span className="sr-only">Select all lines for this supplier</span>
                      </span>
                    </label>
                    <span className="text-xs text-ink/55 tabular">
                      {g.lines.length} line{g.lines.length === 1 ? "" : "s"} · {units} unit{units === 1 ? "" : "s"}
                    </span>
                  </header>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm min-w-[820px]">
                      <thead className="bg-[#FAFAFA] text-[10px] tracking-[0.18em] uppercase text-ink/55">
                        <tr>
                          <th className="w-10 pl-4 py-2.5">
                            <span className="sr-only">Select</span>
                          </th>
                          <th className="text-left font-medium px-2 py-2.5">Item</th>
                          <th className="text-left font-medium px-2 py-2.5">Order</th>
                          <th className="text-right font-medium px-2 py-2.5">Unsourced</th>
                          <th className="text-left font-medium px-2 py-2.5 min-w-[180px]">Supplier</th>
                          <th className="text-right font-medium px-2 py-2.5 w-[90px]">Qty</th>
                          <th className="text-right font-medium px-2 pr-4 py-2.5 w-[110px]">Unit cost</th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.lines.map((l) => {
                          const d = drafts[l.order_item];
                          if (!d) return null;
                          const name = lineName(l);
                          const ident = l.product
                            ? productIdentLine({ part_number: l.product.part_number, sku: l.product.sku })
                            : l.part_number_text;
                          return (
                            <tr
                              key={l.order_item}
                              className={cn("border-t border-[var(--jmn-line)]", d.selected && "bg-navy/[0.03]")}
                            >
                              <td className="pl-4 py-2.5">
                                <input
                                  type="checkbox"
                                  checked={d.selected}
                                  onChange={(e) => patch(l.order_item, { selected: e.target.checked })}
                                  aria-label={`Select ${name} (${l.order_number})`}
                                  className="h-4 w-4"
                                />
                              </td>
                              <td className="px-2 py-2.5">
                                <p className="font-medium text-navy truncate max-w-[240px]">{name}</p>
                                <p className="text-[11px] text-ink/45 tabular truncate max-w-[240px]">
                                  {ident || (l.product ? "" : "Not in catalogue")}
                                </p>
                              </td>
                              <td className="px-2 py-2.5">
                                <Link href={`/admin/sales-orders/${l.order_id}`} className="text-navy hover:underline tabular">
                                  {l.order_number}
                                </Link>
                                <p className="text-[11px] text-ink/45 truncate max-w-[180px]">
                                  {l.customer_name || "Walk-in"} · {new Date(l.created_at).toLocaleDateString()}
                                </p>
                              </td>
                              <td className="px-2 py-2.5 text-right tabular font-medium text-amber-800">
                                {l.qty_unsourced}
                              </td>
                              <td className="px-2 py-2.5">
                                <select
                                  value={d.supplier}
                                  onChange={(e) => patch(l.order_item, { supplier: e.target.value })}
                                  aria-label={`Supplier for ${name}`}
                                  className="input !h-9"
                                >
                                  <option value="">— Choose —</option>
                                  {suppliers.map((s) => (
                                    <option key={s.id} value={s.id}>
                                      {s.name}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-2 py-2.5">
                                <input
                                  type="number"
                                  min={1}
                                  max={l.qty_unsourced}
                                  value={d.quantity}
                                  onChange={(e) => patch(l.order_item, { quantity: e.target.value })}
                                  aria-label={`Quantity for ${name}`}
                                  className="input !h-9 tabular text-right"
                                />
                              </td>
                              <td className="px-2 pr-4 py-2.5">
                                <input
                                  type="number"
                                  min={0}
                                  step="0.01"
                                  value={d.unit_cost}
                                  placeholder="0.00"
                                  onChange={(e) => patch(l.order_item, { unit_cost: e.target.value })}
                                  aria-label={`Unit cost for ${name}`}
                                  className="input !h-9 tabular text-right"
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              );
            })}
          </div>

          <div className="mt-4">
            <NewSupplierInline
              onCreated={(s) => {
                setSuppliers((prev) => [...prev, s]);
                applyBulkSupplier(s.id);
              }}
            />
          </div>
        </>
      )}

      {selected.length > 0 && (
        <>
          <div aria-hidden className="h-24" />
          <div className="fixed inset-x-0 bottom-0 z-40 bg-white border-t border-[var(--jmn-line)] shadow-[0_-8px_24px_-12px_rgba(14,26,58,0.15)]">
            <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-medium text-navy">
                {selected.length} line{selected.length === 1 ? "" : "s"} · {selectedUnits} unit
                {selectedUnits === 1 ? "" : "s"} selected
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-2 text-[11px] tracking-[0.18em] uppercase text-ink/55">
                  Set supplier
                  <select
                    value={bulkSupplier}
                    onChange={(e) => applyBulkSupplier(e.target.value)}
                    className="input !h-10 !w-[200px] normal-case tracking-normal"
                  >
                    <option value="">— Keep per line —</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={createPos}
                  disabled={busy}
                  className="h-10 px-6 rounded-md bg-navy text-cream text-sm font-semibold hover:opacity-95 disabled:opacity-50 inline-flex items-center gap-2"
                >
                  {busy ? <Loader2 size={14} className="animate-spin" /> : <ClipboardCheck size={14} />}
                  Create purchase orders
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      <DocStyles />
    </>
  );
}
