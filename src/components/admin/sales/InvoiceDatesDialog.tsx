"use client";

/**
 * Invoice date + due date. Two dialogs share the same fields:
 *   - InvoiceDatesDialog (default): change the dates of an issued invoice.
 *   - IssueInvoiceDialog: pick the dates while issuing it.
 */

import { useId, useState } from "react";
import { Loader2 } from "lucide-react";
import AdminDialog, { btn, field } from "@/components/admin/ui/AdminDialog";
import { useToast } from "@/context/FeedbackContext";
import { djangoAdmin, type SalesOrderShape } from "@/lib/django-admin";
import { today } from "@/lib/customers";
import { daysBetween, invoiceDatesError, shiftDueDate } from "@/lib/invoice-dates";

function DateFields({
  invoiceDate,
  dueDate,
  onInvoiceDate,
  onDueDate,
  dueHint,
  error,
}: {
  invoiceDate: string;
  dueDate: string;
  onInvoiceDate: (v: string) => void;
  onDueDate: (v: string) => void;
  dueHint: string;
  error: string | null;
}) {
  const uid = useId();
  const future = (daysBetween(today(), invoiceDate) ?? 0) > 0;
  return (
    <>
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
            onChange={(e) => onInvoiceDate(e.target.value)}
            aria-describedby={`${uid}-inv-hint`}
            className={field.input}
          />
          <p id={`${uid}-inv-hint`} className={field.hint}>
            {future ? "This is a future date." : "Can be a past, today's or future date."}
          </p>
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
            onChange={(e) => onDueDate(e.target.value)}
            aria-describedby={`${uid}-due-hint`}
            className={field.input}
          />
          <p id={`${uid}-due-hint`} className={field.hint}>
            {dueHint}
          </p>
        </div>
      </div>
      {error && (
        <p role="alert" className={field.error}>
          {error}
        </p>
      )}
    </>
  );
}

export default function InvoiceDatesDialog({
  orderId,
  invoiceNumber,
  invoiceDate,
  dueDate,
  onClose,
  onSaved,
}: {
  orderId: string;
  invoiceNumber: string;
  invoiceDate: string | null;
  dueDate: string | null;
  onClose: () => void;
  onSaved: (so: SalesOrderShape) => void;
}) {
  const toast = useToast();
  const [inv, setInv] = useState(invoiceDate ?? today());
  const [due, setDue] = useState(dueDate ?? "");
  const [dueTouched, setDueTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const changed = inv !== (invoiceDate ?? "") || due !== (dueDate ?? "");

  async function save() {
    const problem = invoiceDatesError(inv, due);
    if (problem) return setError(problem);
    setError(null);
    setSaving(true);
    try {
      const so = await djangoAdmin.salesOrders.update(orderId, {
        invoice_date: inv,
        // Blank = let the server work it out from the customer's terms.
        ...(due ? { due_date: due } : {}),
      });
      toast.success("Invoice dates saved", invoiceNumber);
      onSaved(so);
      onClose();
    } catch (e) {
      setError((e as Error).message || "Couldn't save the dates.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminDialog
      open
      onClose={onClose}
      title="Change invoice dates"
      description={`${invoiceNumber} · you can change these at any time. The number, prices and quantities stay the same.`}
      footer={
        <>
          <button type="button" onClick={onClose} className={btn.secondary}>
            Cancel
          </button>
          <button type="button" onClick={save} disabled={saving || !changed} className={btn.primary}>
            {saving && <Loader2 size={13} className="animate-spin" aria-hidden />}
            Save dates
          </button>
        </>
      }
    >
      <DateFields
        invoiceDate={inv}
        dueDate={due}
        onInvoiceDate={(v) => {
          setInv(v);
          if (!dueTouched && v) setDue(shiftDueDate(invoiceDate, dueDate, v));
        }}
        onDueDate={(v) => {
          setDueTouched(true);
          setDue(v);
        }}
        dueHint={dueTouched ? "When payment is due." : "Moves with the invoice date until you change it."}
        error={error}
      />
    </AdminDialog>
  );
}

export function IssueInvoiceDialog({
  orderId,
  onClose,
  onIssued,
}: {
  orderId: string;
  onClose: () => void;
  onIssued: (so: SalesOrderShape) => void;
}) {
  const toast = useToast();
  const [inv, setInv] = useState(today());
  const [due, setDue] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function issue() {
    const problem = invoiceDatesError(inv, due);
    if (problem) return setError(problem);
    setError(null);
    setSaving(true);
    try {
      const so = await djangoAdmin.salesOrders.issueInvoice(orderId, {
        invoice_date: inv,
        ...(due ? { due_date: due } : {}),
      });
      toast.success("Invoice issued", so.invoice_number ?? undefined);
      onIssued(so);
      onClose();
    } catch (e) {
      setError((e as Error).message || "Couldn't issue the invoice.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminDialog
      open
      onClose={onClose}
      title="Issue the invoice?"
      description="An invoice number is given now. After that, quantities, prices, discounts and the customer can't be changed. The dates can."
      footer={
        <>
          <button type="button" onClick={onClose} className={btn.secondary}>
            Not yet
          </button>
          <button type="button" onClick={issue} disabled={saving} className={btn.primary}>
            {saving && <Loader2 size={13} className="animate-spin" aria-hidden />}
            Issue invoice
          </button>
        </>
      }
    >
      <DateFields
        invoiceDate={inv}
        dueDate={due}
        onInvoiceDate={setInv}
        onDueDate={setDue}
        dueHint="Leave blank to use the customer's payment terms."
        error={error}
      />
    </AdminDialog>
  );
}
