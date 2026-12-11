"use client";

/**
 * Receive a payment (money receipt) from a customer.
 *
 * Amount / date / method (+ bank & cheque fields when relevant) / reference,
 * then an allocation table of the customer's open invoices: "Auto (oldest
 * first)" previews what the server will do and sends no allocations;
 * "Manual" sends `allocations: [{order, amount}]`. Whatever isn't allocated
 * becomes an advance (on-account credit).
 */

import { useId, useState } from "react";
import { Loader2, Wand2 } from "lucide-react";
import AdminDialog from "@/components/admin/ui/AdminDialog";
import { useToast } from "@/context/FeedbackContext";
import { formatTaka } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  BANK_METHODS,
  PAYMENT_METHODS,
  apiErrorMessage,
  apiFieldErrors,
  autoAllocate,
  customerPaymentsApi,
  customersApi,
  fmtDay,
  num,
  round2,
  sortOldestFirst,
  today,
  useApi,
  type CustomerListRow,
  type CustomerPayment,
  type PaymentMethod,
} from "@/lib/customers";
import CustomerPicker from "./CustomerPicker";
import { EmptyRow, ErrorBlock, FieldError, Label, Money, btnCls, inputCls } from "./CustomerBits";

type CustomerLite = { id: string; name: string; customer_number: string };

export default function ReceivePaymentDialog({
  customer: initialCustomer,
  focusOrderId,
  defaultAmount,
  onClose,
  onDone,
}: {
  /** Omit to let the user pick the customer inside the dialog. */
  customer?: CustomerLite | null;
  /** Sales order to settle first (switches to manual allocation). */
  focusOrderId?: string;
  defaultAmount?: number;
  onClose: () => void;
  onDone: (p: CustomerPayment) => void;
}) {
  const toast = useToast();
  const uid = useId();
  const [customer, setCustomer] = useState<CustomerLite | CustomerListRow | null>(
    initialCustomer ?? null,
  );
  const [amount, setAmount] = useState(defaultAmount && defaultAmount > 0 ? String(round2(defaultAmount)) : "");
  const [date, setDate] = useState(today());
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [reference, setReference] = useState("");
  const [bankName, setBankName] = useState("");
  const [chequeNumber, setChequeNumber] = useState("");
  const [chequeDate, setChequeDate] = useState("");
  const [notes, setNotes] = useState("");
  const [mode, setMode] = useState<"auto" | "manual">(focusOrderId ? "manual" : "auto");
  const [manual, setManual] = useState<Record<string, string> | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const inv = useApi(customer ? `open-invoices:${customer.id}` : null, () =>
    customersApi.invoices(customer!.id, "open"),
  );
  const invoices = sortOldestFirst((inv.data ?? []).filter((i) => num(i.balance) > 0));
  const invoiceTotal = invoices.reduce((s, i) => s + num(i.balance), 0);
  // Account-level credits (unlinked credit notes, returns, advances) lower what
  // the customer actually owes below the sum of open invoice remainders.
  const accountBalance = customer && "balance" in customer ? num(customer.balance) : null;
  const openTotal =
    accountBalance !== null && accountBalance >= 0 ? Math.min(invoiceTotal, accountBalance) : invoiceTotal;

  const amt = num(amount);
  const autoPreview = autoAllocate(invoices, amt);

  // Manual defaults: the focus order gets min(amount, its balance).
  const focusInv = focusOrderId ? invoices.find((i) => i.id === focusOrderId) : undefined;
  const effectiveManual: Record<string, string> =
    manual ??
    (focusInv ? { [focusInv.id]: String(round2(Math.min(amt || num(focusInv.balance), num(focusInv.balance)))) } : {});

  const allocations = mode === "auto" ? autoPreview : Object.fromEntries(
    Object.entries(effectiveManual).map(([k, v]) => [k, num(v)]),
  );
  const allocated = round2(Object.values(allocations).reduce((s, v) => s + v, 0));
  const advance = round2(amt - allocated);

  const showBank = BANK_METHODS.includes(method);

  function setManualAmount(id: string, v: string) {
    setManual({ ...effectiveManual, [id]: v });
  }

  function validate(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!customer) e.customer = "Choose the customer who paid.";
    if (!(amt > 0)) e.amount = "Enter an amount greater than zero.";
    if (!date) e.date = "Pick the receipt date.";
    if (method === "cheque" && !chequeNumber.trim()) e.cheque_number = "Cheque number is required.";
    if (mode === "manual") {
      for (const i of invoices) {
        const a = num(effectiveManual[i.id]);
        if (a < 0) e[`alloc-${i.id}`] = "Can't be negative.";
        else if (a > num(i.balance) + 0.001) e[`alloc-${i.id}`] = `Max ${formatTaka(i.balance)}`;
      }
      if (allocated > amt + 0.001) e.allocations = `Allocated ${formatTaka(allocated)} is more than the amount received.`;
    }
    return e;
  }

  async function submit() {
    const e = validate();
    setErrors(e);
    setSubmitError(null);
    if (Object.keys(e).length || !customer) return;
    setSaving(true);
    try {
      const manualAllocs =
        mode === "manual"
          ? Object.entries(effectiveManual)
              .filter(([, v]) => num(v) > 0)
              .map(([order, v]) => ({ order, amount: round2(num(v)).toFixed(2) }))
          : undefined;
      const p = await customerPaymentsApi.create({
        customer: customer.id,
        date,
        amount: round2(amt).toFixed(2),
        method,
        reference: reference.trim(),
        bank_name: showBank ? bankName.trim() : "",
        cheque_number: method === "cheque" ? chequeNumber.trim() : "",
        cheque_date: method === "cheque" && chequeDate ? chequeDate : null,
        notes: notes.trim(),
        allocations: manualAllocs,
      });
      toast.success("Payment received", `${p.number || "Money receipt"} · ${formatTaka(p.amount || amt)}`);
      onDone(p);
    } catch (err) {
      setErrors(apiFieldErrors(err));
      setSubmitError(apiErrorMessage(err, "Couldn't record the payment."));
    } finally {
      setSaving(false);
    }
  }

  const fid = (k: string) => `${uid}-${k}`;

  return (
    <AdminDialog
      open
      wide
      onClose={onClose}
      title="Receive payment"
      description={
        customer ? (
          <span>
            {customer.name} <span className="tabular text-ink/45">· {customer.customer_number}</span>
          </span>
        ) : (
          "Record cash, bank, mobile-banking or cheque money received."
        )
      }
      footer={
        <>
          <button type="button" onClick={onClose} className={btnCls.secondary}>
            Cancel
          </button>
          <button type="button" onClick={submit} disabled={saving} className={btnCls.primary}>
            {saving && <Loader2 size={13} className="animate-spin" aria-hidden />}
            Save receipt{amt > 0 ? ` · ${formatTaka(amt)}` : ""}
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {submitError && <ErrorBlock message={submitError} />}

        {!initialCustomer && (
          <div>
            <Label htmlFor={fid("customer")} required>
              Customer
            </Label>
            <CustomerPicker
              id={fid("customer")}
              value={customer}
              onChange={(c) => {
                setCustomer(c);
                setManual(null);
              }}
              autoFocus
            />
            <FieldError id={fid("customer-err")}>{errors.customer}</FieldError>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <Label htmlFor={fid("amount")} required>
              Amount (৳)
            </Label>
            <input
              id={fid("amount")}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-invalid={!!errors.amount}
              aria-describedby={errors.amount ? fid("amount-err") : undefined}
              className={cn(inputCls, "tabular text-right text-base")}
            />
            <FieldError id={fid("amount-err")}>{errors.amount}</FieldError>
            {customer && openTotal > 0 && (
              <button
                type="button"
                onClick={() => setAmount(String(round2(openTotal)))}
                className="mt-1 text-[11px] text-navy underline-offset-2 hover:underline"
              >
                Full due {formatTaka(openTotal)}
              </button>
            )}
          </div>
          <div>
            <Label htmlFor={fid("date")} required>
              Date
            </Label>
            <input
              id={fid("date")}
              type="date"
              value={date}
              max={today()}
              onChange={(e) => setDate(e.target.value)}
              aria-invalid={!!errors.date}
              className={inputCls}
            />
            <FieldError id={fid("date-err")}>{errors.date}</FieldError>
          </div>
          <div>
            <Label htmlFor={fid("method")} required>
              Method
            </Label>
            <select
              id={fid("method")}
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethod)}
              className={inputCls}
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className={cn(!showBank && "sm:col-span-3")}>
            <Label htmlFor={fid("ref")}>
              {method === "bkash" || method === "nagad" || method === "rocket"
                ? "Transaction ID"
                : "Reference"}
            </Label>
            <input
              id={fid("ref")}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className={inputCls}
              autoComplete="off"
            />
          </div>
          {showBank && (
            <div>
              <Label htmlFor={fid("bank")}>Bank</Label>
              <input
                id={fid("bank")}
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                className={inputCls}
                placeholder="e.g. Dutch-Bangla Bank"
              />
            </div>
          )}
          {method === "cheque" && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor={fid("chq")} required>
                  Cheque #
                </Label>
                <input
                  id={fid("chq")}
                  value={chequeNumber}
                  onChange={(e) => setChequeNumber(e.target.value)}
                  aria-invalid={!!errors.cheque_number}
                  className={cn(inputCls, "tabular")}
                />
              </div>
              <div>
                <Label htmlFor={fid("chqd")}>Cheque date</Label>
                <input
                  id={fid("chqd")}
                  type="date"
                  value={chequeDate}
                  onChange={(e) => setChequeDate(e.target.value)}
                  className={inputCls}
                />
              </div>
              <FieldError id={fid("chq-err")}>{errors.cheque_number}</FieldError>
            </div>
          )}
        </div>

        {/* Allocation */}
        {customer && (
          <fieldset className="border border-[var(--jmn-line)] rounded-lg">
            <legend className="sr-only">Allocate to invoices</legend>
            <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--jmn-line)]">
              <p className="text-[10px] tracking-[0.3em] uppercase text-gold">Apply to invoices</p>
              <div className="inline-flex rounded-md ring-1 ring-[var(--jmn-line)] p-0.5" role="radiogroup" aria-label="Allocation mode">
                {(["auto", "manual"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={mode === m}
                    onClick={() => setMode(m)}
                    className={cn(
                      "h-7 px-3 rounded text-[11px] tracking-[0.12em] uppercase",
                      mode === m ? "bg-navy text-cream" : "text-ink/60 hover:text-navy",
                    )}
                  >
                    {m === "auto" ? "Auto (oldest first)" : "Manual"}
                  </button>
                ))}
              </div>
            </div>

            {inv.error ? (
              <div className="p-4">
                <ErrorBlock message={inv.error} onRetry={inv.reload} />
              </div>
            ) : (
              <div className="overflow-x-auto max-h-72">
                <table className="w-full text-sm">
                  <thead className="bg-[#FAFAFA] text-[10px] tracking-[0.16em] uppercase text-ink/50 sticky top-0">
                    <tr>
                      <th scope="col" className="text-left font-medium px-4 py-2">Invoice</th>
                      <th scope="col" className="text-left font-medium px-3 py-2">Due</th>
                      <th scope="col" className="text-right font-medium px-3 py-2">Balance</th>
                      <th scope="col" className="text-right font-medium px-4 py-2 w-40">Apply</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inv.loading && !inv.data ? (
                      <EmptyRow colSpan={4}>
                        <Loader2 size={16} className="animate-spin inline" aria-label="Loading invoices" />
                      </EmptyRow>
                    ) : invoices.length === 0 ? (
                      <EmptyRow colSpan={4}>
                        No open invoices — the whole amount is kept as an advance.
                      </EmptyRow>
                    ) : (
                      invoices.map((i) => {
                        const errKey = `alloc-${i.id}`;
                        return (
                          <tr
                            key={i.id}
                            className={cn(
                              "border-t border-[var(--jmn-line)]",
                              i.id === focusOrderId && "bg-amber-50/50",
                            )}
                          >
                            <td className="px-4 py-2">
                              <p className="text-navy tabular">{i.invoice_number || i.order_number}</p>
                              <p className="text-[11px] text-ink/45 tabular">
                                {fmtDay(i.invoiced_at)} · total {formatTaka(i.total)}
                              </p>
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <span className={cn("text-[12px]", i.days_overdue > 0 ? "text-rose-700" : "text-ink/65")}>
                                {fmtDay(i.due_date)}
                              </span>
                              {i.days_overdue > 0 && (
                                <span className="block text-[10px] text-rose-700/80">{i.days_overdue}d overdue</span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right">
                              <Money value={i.balance} />
                            </td>
                            <td className="px-4 py-2 text-right">
                              {mode === "auto" ? (
                                <Money value={autoPreview[i.id] ?? 0} tone={autoPreview[i.id] ? "plain" : "muted"} />
                              ) : (
                                <div className="flex items-center justify-end gap-1">
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    min="0"
                                    step="0.01"
                                    aria-label={`Amount to apply to ${i.invoice_number || i.order_number}`}
                                    aria-invalid={!!errors[errKey]}
                                    value={effectiveManual[i.id] ?? ""}
                                    onChange={(e) => setManualAmount(i.id, e.target.value)}
                                    className={cn(
                                      inputCls,
                                      "h-8 w-28 text-right tabular",
                                      errors[errKey] && "border-rose-400",
                                    )}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setManualAmount(i.id, String(num(i.balance)))}
                                    className="h-8 px-2 text-[10px] tracking-[0.12em] uppercase text-ink/55 hover:text-navy"
                                    title="Apply the full balance"
                                  >
                                    Full
                                  </button>
                                </div>
                              )}
                              {errors[errKey] && <p className="text-[11px] text-rose-700 mt-0.5">{errors[errKey]}</p>}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}

            <div className="px-4 py-3 border-t border-[var(--jmn-line)] bg-[#FAFAFA] flex flex-wrap items-center justify-between gap-3 text-sm">
              {mode === "manual" && invoices.length > 0 ? (
                <button
                  type="button"
                  onClick={() =>
                    setManual(Object.fromEntries(Object.entries(autoPreview).map(([k, v]) => [k, String(v)])))
                  }
                  className="inline-flex items-center gap-1.5 text-[12px] text-navy hover:underline"
                >
                  <Wand2 size={12} aria-hidden />
                  Fill oldest first
                </button>
              ) : (
                <span />
              )}
              <dl className="flex flex-wrap items-center gap-x-5 gap-y-1" aria-live="polite">
                <div className="flex items-baseline gap-2">
                  <dt className="text-[10px] tracking-[0.16em] uppercase text-ink/50">Applied</dt>
                  <dd className="tabular text-navy">{formatTaka(allocated)}</dd>
                </div>
                <div className="flex items-baseline gap-2">
                  <dt className="text-[10px] tracking-[0.16em] uppercase text-ink/50">
                    {advance < 0 ? "Over-applied" : "Advance"}
                  </dt>
                  <dd className={cn("tabular", advance < 0 ? "text-rose-700" : advance > 0 ? "text-emerald-700" : "text-ink/50")}>
                    {formatTaka(Math.abs(advance))}
                  </dd>
                </div>
              </dl>
            </div>
            {errors.allocations && (
              <p className="px-4 pb-3 text-[12px] text-rose-700 bg-[#FAFAFA]">{errors.allocations}</p>
            )}
          </fieldset>
        )}

        <div>
          <Label htmlFor={fid("notes")}>Notes</Label>
          <textarea
            id={fid("notes")}
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={cn(inputCls, "h-auto py-2")}
          />
        </div>
      </div>
    </AdminDialog>
  );
}
