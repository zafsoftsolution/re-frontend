"use client";

/**
 * "Create purchase orders" dialog for unsourced sales lines: tick lines,
 * pick a supplier per line (required here), adjust qty / unit cost, submit.
 * The server appends to an open draft PO per supplier + warehouse or
 * creates one. Includes an inline "New supplier" quick-create.
 */

import { useState } from "react";
import Link from "next/link";
import { Loader2, Plus } from "lucide-react";
import {
  djangoAdmin,
  type SourcingLineInput,
  type SourcingPosResult,
  type SupplierShape,
} from "@/lib/django-admin";
import AdminDialog from "@/components/admin/ui/AdminDialog";
import { useToast } from "@/context/FeedbackContext";
import { PhoneInput } from "@/components/ui/PhoneInput";

export interface SourcingCandidate {
  order_item: string;
  order_number: string;
  name: string;
  ident: string;
  qty_unsourced: number;
  preferred_supplier: string;
  estimated_unit_cost: string | null;
}

type Draft = { selected: boolean; supplier: string; quantity: string; unit_cost: string };

export default function CreateSourcingPosDialog({
  lines,
  suppliers,
  onSupplierCreated,
  onClose,
  onSubmit,
  onDone,
}: {
  lines: SourcingCandidate[];
  suppliers: SupplierShape[];
  onSupplierCreated: (s: SupplierShape) => void;
  onClose: () => void;
  onSubmit: (lines: SourcingLineInput[]) => Promise<SourcingPosResult>;
  onDone: (res: SourcingPosResult) => void;
}) {
  const toast = useToast();
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(
      lines.map((l) => [
        l.order_item,
        {
          selected: true,
          supplier: l.preferred_supplier,
          quantity: String(l.qty_unsourced),
          unit_cost: l.estimated_unit_cost ?? "",
        },
      ]),
    ),
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [created, setCreated] = useState<SourcingPosResult | null>(null);

  const patch = (id: string, p: Partial<Draft>) =>
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...p } }));

  const selected = lines.filter((l) => drafts[l.order_item]?.selected);
  const missingSupplier = selected.filter((l) => !drafts[l.order_item].supplier);

  async function submit() {
    setErr(null);
    if (selected.length === 0) return setErr("Tick at least one line.");
    if (missingSupplier.length > 0) {
      return setErr(`Pick a supplier for ${missingSupplier.map((l) => l.name).join(", ")}.`);
    }
    const payload: SourcingLineInput[] = [];
    for (const l of selected) {
      const d = drafts[l.order_item];
      const q = Math.floor(Number(d.quantity));
      if (!(q > 0) || q > l.qty_unsourced) {
        return setErr(`Quantity for ${l.name} must be 1–${l.qty_unsourced}.`);
      }
      payload.push({
        order_item: l.order_item,
        supplier: d.supplier,
        quantity: q,
        unit_cost: d.unit_cost.trim() === "" ? null : Number(d.unit_cost),
      });
    }
    setBusy(true);
    try {
      const res = await onSubmit(payload);
      const pos = res?.purchase_orders ?? [];
      toast.success(
        pos.length === 1 ? "Purchase order ready" : `${pos.length} purchase orders ready`,
        pos.map((p) => p.po_number).join(", "),
      );
      setCreated(res);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <AdminDialog
        open
        onClose={() => onDone(created)}
        title="Purchase orders ready"
        description="Lines were added to a draft PO per supplier. Review, approve and place them with the supplier."
        footer={
          <button
            type="button"
            onClick={() => onDone(created)}
            className="h-10 px-4 rounded-md bg-navy text-cream text-sm hover:opacity-90"
          >
            Done
          </button>
        }
      >
        <ul className="space-y-2">
          {created.purchase_orders.map((p) => (
            <li key={p.id}>
              <Link
                href={`/admin/purchase-orders/${p.id}`}
                className="inline-flex items-center gap-2 text-sm text-navy hover:underline tabular"
              >
                {p.po_number}
              </Link>
            </li>
          ))}
        </ul>
      </AdminDialog>
    );
  }

  return (
    <AdminDialog
      open
      wide
      onClose={onClose}
      title="Create purchase orders"
      description="Each line needs a supplier. Lines for the same supplier go on one draft PO."
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-md text-sm border border-[var(--jmn-line)] hover:bg-white"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={busy || selected.length === 0}
            className="h-10 px-4 rounded-md bg-navy text-cream text-sm hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-2"
          >
            {busy && <Loader2 size={13} className="animate-spin" />}
            Create purchase orders
          </button>
        </>
      }
    >
      {err && (
        <div role="alert" className="mb-3 px-3 py-2 rounded-md bg-rose-50 ring-1 ring-rose-200 text-rose-700 text-sm">
          {err}
        </div>
      )}
      {lines.length === 0 ? (
        <p className="text-sm text-ink/55">Every line is already sourced.</p>
      ) : (
        <div className="overflow-x-auto -mx-5 px-5">
          <table className="w-full text-sm min-w-[560px]">
            <thead className="text-[10px] tracking-[0.18em] uppercase text-ink/55">
              <tr>
                <th className="w-8 py-2">
                  <span className="sr-only">Include</span>
                </th>
                <th className="text-left font-medium py-2 pr-2">Item</th>
                <th className="text-left font-medium py-2 px-2 min-w-[170px]">Supplier</th>
                <th className="text-right font-medium py-2 px-2 w-[84px]">Qty</th>
                <th className="text-right font-medium py-2 pl-2 w-[104px]">Unit cost</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => {
                const d = drafts[l.order_item];
                return (
                  <tr key={l.order_item} className="border-t border-[var(--jmn-line)] align-middle">
                    <td className="py-2">
                      <input
                        type="checkbox"
                        checked={d.selected}
                        onChange={(e) => patch(l.order_item, { selected: e.target.checked })}
                        aria-label={`Include ${l.name}`}
                        className="h-4 w-4"
                      />
                    </td>
                    <td className="py-2 pr-2">
                      <p className="font-medium text-navy truncate max-w-[200px]">{l.name}</p>
                      <p className="text-[11px] text-ink/45 tabular truncate max-w-[200px]">
                        {[l.ident, `${l.qty_unsourced} unsourced`].filter(Boolean).join(" · ")}
                      </p>
                    </td>
                    <td className="py-2 px-2">
                      <select
                        value={d.supplier}
                        onChange={(e) => patch(l.order_item, { supplier: e.target.value })}
                        aria-label={`Supplier for ${l.name}`}
                        aria-invalid={d.selected && !d.supplier}
                        className={`input !h-9 ${d.selected && !d.supplier ? "!border-amber-400" : ""}`}
                      >
                        <option value="">— Choose —</option>
                        {suppliers.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        min={1}
                        max={l.qty_unsourced}
                        value={d.quantity}
                        onChange={(e) => patch(l.order_item, { quantity: e.target.value })}
                        aria-label={`Quantity for ${l.name}`}
                        className="input !h-9 tabular text-right"
                      />
                    </td>
                    <td className="py-2 pl-2">
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={d.unit_cost}
                        placeholder="0.00"
                        onChange={(e) => patch(l.order_item, { unit_cost: e.target.value })}
                        aria-label={`Unit cost for ${l.name}`}
                        className="input !h-9 tabular text-right"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <NewSupplierInline
        onCreated={(s) => {
          onSupplierCreated(s);
          // Give the new supplier to every ticked line that has none yet.
          setDrafts((prev) => {
            const next = { ...prev };
            for (const [k, d] of Object.entries(next)) {
              if (d.selected && !d.supplier) next[k] = { ...d, supplier: s.id };
            }
            return next;
          });
        }}
      />
    </AdminDialog>
  );
}

/** Two-field quick-create for a supplier (code + name). */
export function NewSupplierInline({
  onCreated,
}: {
  onCreated: (s: SupplierShape) => void;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 inline-flex items-center gap-1.5 text-xs text-navy hover:underline"
      >
        <Plus size={12} />
        New supplier
      </button>
    );
  }

  async function create() {
    setErr(null);
    if (!code.trim() || !name.trim()) return setErr("Code and name are required.");
    setBusy(true);
    try {
      const s = await djangoAdmin.suppliers.create({
        code: code.trim().toUpperCase(),
        name: name.trim(),
        phone: phone.trim(),
        status: "active",
      });
      toast.success("Supplier created", s.name);
      onCreated(s);
      setOpen(false);
      setCode("");
      setName("");
      setPhone("");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 p-3 rounded-md border border-[var(--jmn-line)] bg-[#FAFAFA] space-y-2">
      <p className="text-[10px] tracking-[0.18em] uppercase text-ink/55">New supplier</p>
      <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr_140px] gap-2">
        <label className="block">
          <span className="sr-only">Supplier code</span>
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code *" className="input !h-9" />
        </label>
        <label className="block">
          <span className="sr-only">Supplier name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name *" className="input !h-9" />
        </label>
        <label className="block">
          <span className="sr-only">Supplier phone</span>
          <PhoneInput value={phone} onChange={setPhone} inputClassName="input !h-9" aria-label="Supplier phone" />
        </label>
      </div>
      {err && <p className="text-[12px] text-rose-700">{err}</p>}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={create}
          disabled={busy}
          className="h-8 px-3 rounded-md bg-navy text-cream text-xs hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-1.5"
        >
          {busy && <Loader2 size={12} className="animate-spin" />}
          Create supplier
        </button>
        <button type="button" onClick={() => setOpen(false)} className="h-8 px-3 text-xs text-ink/55 hover:text-navy">
          Cancel
        </button>
      </div>
    </div>
  );
}
