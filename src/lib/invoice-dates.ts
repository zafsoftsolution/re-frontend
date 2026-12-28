/**
 * Calendar-date helpers for invoice / challan dates. Everything is a local
 * YYYY-MM-DD string, so no time zone can shift a day.
 */

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Days since 1970-01-01 of a YYYY-MM-DD string; null when it isn't a real date. */
function dayNumber(iso: string | null | undefined): number | null {
  const m = ISO_DAY.exec(iso ?? "");
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return t.getTime() / 86_400_000;
}

export function isIsoDay(v: string | null | undefined): boolean {
  return dayNumber(v) !== null;
}

/** `iso` moved by whole days ("" when `iso` isn't a date). */
export function addDays(iso: string, days: number): string {
  const n = dayNumber(iso);
  if (n === null) return "";
  // UTC on both sides: this is calendar arithmetic, not a point in time.
  return new Date((n + days) * 86_400_000).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to`; null when either isn't a date. */
export function daysBetween(from: string | null | undefined, to: string | null | undefined): number | null {
  const a = dayNumber(from);
  const b = dayNumber(to);
  return a === null || b === null ? null : b - a;
}

/**
 * Due date after the invoice date moves: the gap between the saved invoice
 * date and due date (the customer's terms) stays the same. No saved gap → "".
 */
export function shiftDueDate(
  savedInvoiceDate: string | null,
  savedDueDate: string | null,
  newInvoiceDate: string,
): string {
  const gap = daysBetween(savedInvoiceDate, savedDueDate);
  return gap === null ? (savedDueDate ?? "") : addDays(newInvoiceDate, gap);
}

/** Problem with a date pair, or null when it can be saved. A blank due date is allowed. */
export function invoiceDatesError(invoiceDate: string, dueDate: string): string | null {
  if (!isIsoDay(invoiceDate)) return "Pick an invoice date.";
  if (!dueDate) return null;
  if (!isIsoDay(dueDate)) return "The due date is not a valid date.";
  if ((daysBetween(invoiceDate, dueDate) ?? 0) < 0) return "The due date can't be before the invoice date.";
  return null;
}
