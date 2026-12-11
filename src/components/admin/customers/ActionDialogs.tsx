"use client";

/** Credit / debit note dialog and the "void with reason" dialog. */

import { useId, useState } from "react";
import { Loader2 } from "lucide-react";
import AdminDialog from "@/components/admin/ui/AdminDialog";
import { useToast } from "@/context/FeedbackContext";
import { formatTaka } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  apiErrorMessage,
  customerAdjustmentsApi,
  customersApi,
  num,
  round2,
  today,
  useApi,
  type AdjustmentKind,
  type CustomerAdjustment,
} from "@/lib/customers";
import { ErrorBlock, FieldError, Label, btnCls, inputCls } from "./CustomerBits";

export function AdjustmentDialog({
  customer,
  defaultKind = "credit",
  onClose,
  onDone,
}: {
  customer: { id: string; name: string; customer_number: string };
  defaultKind?: AdjustmentKind;
  onClose: () => void;
  onDone: (a: CustomerAdjustment) => void;
}) {
  const toast = useToast();
  const uid = useId();
  const [kind, setKind] = useState<AdjustmentKind>(defaultKind);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today());
  const [reason, setReason] = useState("");
  const [order, setOrder] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const inv = useApi(`adj-invoices:${customer.id}`, () => customersApi.invoices(customer.id, "all"));

  async function submit() {
    const e: Record<string, string> = {};
    if (!(num(amount) > 0)) e.amount = "Enter an amount greater than zero.";
    if (!reason.trim()) e.reason = "Say why — it appears on the statement.";
    if (!date) e.date = "Pick a date.";
    setErrors(e);
    setSubmitError(null);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      const a = await customerAdjustmentsApi.create({
        customer: customer.id,
        kind,
        date,
        amount: round2(num(amount)).toFixed(2),
        reason: reason.trim(),
        order: order || null,
      });
      toast.success(
        kind === "credit" ? "Credit note posted" : "Debit note posted",
        `${a.number || ""} ${formatTaka(a.amount || amount)}`.trim(),
      );
      onDone(a);
    } catch (err) {
      setSubmitError(apiErrorMessage(err, "Couldn't post the note."));
    } finally {
      setSaving(false);
    }
  }

  const fid = (k: string) => `${uid}-${k}`;

  return (
    <AdminDialog
      open
      onClose={onClose}
      title={kind === "credit" ? "Credit note" : "Debit note"}
      description={
        <span>
          {customer.name} <span className="tabular text-ink/45">· {customer.customer_number}</span>
        </span>
      }
      footer={
        <>
          <button type="button" onClick={onClose} className={btnCls.secondary}>
            Cancel
          </button>
          <button type="button" onClick={submit} disabled={saving} className={btnCls.primary}>
            {saving && <Loader2 size={13} className="animate-spin" aria-hidden />}
            Post {kind === "credit" ? "credit" : "debit"} note
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {submitError && <ErrorBlock message={submitError} />}
        <div role="radiogroup" aria-label="Note type" className="grid grid-cols-2 gap-2">
          {(
            [
              ["credit", "Credit note", "Reduces what they owe — discount, write-off, goodwill"],
              ["debit", "Debit note", "Adds to what they owe — late fee, correction"],
            ] as const
          ).map(([k, title, hint]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={cn(
                "text-left rounded-md p-3 ring-1 transition-colors",
                kind === k ? "ring-navy bg-navy/[0.03]" : "ring-[var(--jmn-line)] hover:ring-navy/30",
              )}
            >
              <span className="block text-sm text-navy font-medium">{title}</span>
              <span className="block text-[11px] text-ink/55 mt-0.5">{hint}</span>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor={fid("amt")} required>
              Amount (৳)
            </Label>
            <input
              id={fid("amt")}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-invalid={!!errors.amount}
              className={cn(inputCls, "text-right tabular")}
            />
            <FieldError id={fid("amt-err")}>{errors.amount}</FieldError>
          </div>
          <div>
            <Label htmlFor={fid("date")} required>
              Date
            </Label>
            <input id={fid("date")} type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
            <FieldError id={fid("date-err")}>{errors.date}</FieldError>
          </div>
        </div>
        <div>
          <Label htmlFor={fid("order")}>Against invoice (optional)</Label>
          <select id={fid("order")} value={order} onChange={(e) => setOrder(e.target.value)} className={inputCls}>
            <option value="">— None —</option>
            {(inv.data ?? []).map((i) => (
              <option key={i.id} value={i.id}>
                {i.invoice_number || i.order_number} · {formatTaka(i.total)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor={fid("reason")} required>
            Reason
          </Label>
          <textarea
            id={fid("reason")}
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-invalid={!!errors.reason}
            className={cn(inputCls, "h-auto py-2")}
          />
          <FieldError id={fid("reason-err")}>{errors.reason}</FieldError>
        </div>
      </div>
    </AdminDialog>
  );
}

/** Ask for a reason, then run `onConfirm(reason)`. */
export function VoidDialog({
  title,
  description,
  confirmLabel = "Void",
  onClose,
  onConfirm,
}: {
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const uid = useId();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <AdminDialog
      open
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <>
          <button type="button" onClick={onClose} className={btnCls.secondary}>
            Keep it
          </button>
          <button
            type="button"
            disabled={busy || !reason.trim()}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await onConfirm(reason.trim());
              } catch (e) {
                setError(apiErrorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
            className={btnCls.danger}
          >
            {busy && <Loader2 size={13} className="animate-spin" aria-hidden />}
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {error && <ErrorBlock message={error} />}
        <p className="text-[13px] text-ink/65">
          Nothing is deleted: the entry stays on the ledger marked void, with your name, the time and this reason.
        </p>
        <div>
          <Label htmlFor={`${uid}-reason`} required>
            Reason
          </Label>
          <textarea
            id={`${uid}-reason`}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className={cn(inputCls, "h-auto py-2")}
          />
        </div>
      </div>
    </AdminDialog>
  );
}
