/**
 * Customers, receivables & statements — every type, normaliser and fetcher
 * the admin UI uses lives here, so a backend field rename is a one-file fix.
 *
 * Contract: `docs/CUSTOMERS_SPEC.md` §2 (API under `/api/inventory/`, staff
 * JWT — the same `adminRequest` helper every other admin page uses).
 *
 * Money arrives from DRF as decimal strings; it is kept as strings in the
 * raw types and parsed with `num()` at the point of use.
 */

"use client";

import { useEffect, useRef, useState } from "react";
import {
  adminRequest,
  downloadCsv,
  fetchBlob,
  saveBlob,
  DjangoApiError,
  type PaginatedResponse,
  type SalesOrderShape,
} from "@/lib/django-admin";

// ─── Endpoint paths (single place to fix if the backend differs) ────────────

const BASE = "/inventory/customers/";
const PAYMENTS = "/inventory/customer-payments/";
const ADJUSTMENTS = "/inventory/customer-adjustments/";

export const CUSTOMER_PATHS = {
  list: BASE,
  detail: (id: string) => `${BASE}${id}/`,
  checkDuplicates: `${BASE}check-duplicates/`,
  contacts: (id: string) => `${BASE}${id}/contacts/`,
  contact: (id: string, contactId: string) => `${BASE}${id}/contacts/${contactId}/`,
  invoices: (id: string) => `${BASE}${id}/invoices/`,
  statement: (id: string) => `${BASE}${id}/statement/`,
  statementPdf: (id: string) => `${BASE}${id}/statement.pdf/`,
  statementCsv: (id: string) => `${BASE}${id}/statement.csv/`,
  activity: (id: string) => `${BASE}${id}/activity/`,
  exportCsv: `${BASE}export.csv/`,
  receivablesSummary: `${BASE}receivables-summary/`,
  payments: PAYMENTS,
  payment: (id: string) => `${PAYMENTS}${id}/`,
  voidPayment: (id: string) => `${PAYMENTS}${id}/void/`,
  receiptPdf: (id: string) => `${PAYMENTS}${id}/receipt.pdf/`,
  adjustments: ADJUSTMENTS,
  voidAdjustment: (id: string) => `${ADJUSTMENTS}${id}/void/`,
} as const;

/** Query-param names that are not obvious from the spec. */
const PARAM = {
  statementFrom: "from",
  statementTo: "to",
  paymentsDateFrom: "date_from",
  paymentsDateTo: "date_to",
} as const;

// ─── Enums + labels ─────────────────────────────────────────────────────────

export type CustomerType = "individual" | "company";
export type CustomerStatus = "active" | "on_hold" | "blocked";
export type CustomerSegment = "retail" | "wholesale" | "business" | "dealer";
export type PaymentMethod =
  | "cash"
  | "bank_transfer"
  | "cheque"
  | "bkash"
  | "nagad"
  | "rocket"
  | "card"
  | "other";
export type PostingStatus = "posted" | "void";
export type AdjustmentKind = "credit" | "debit";
export type StatementLineType =
  | "opening"
  | "invoice"
  | "payment"
  | "credit_note"
  | "debit_note"
  | "return"
  | "refund";
export type InvoiceFilter = "open" | "paid" | "all";

export const CUSTOMER_TYPE_LABEL: Record<CustomerType, string> = {
  individual: "Individual",
  company: "Company",
};

export const CUSTOMER_STATUS_LABEL: Record<CustomerStatus, string> = {
  active: "Active",
  on_hold: "On hold",
  blocked: "Blocked",
};

export const SEGMENT_LABEL: Record<CustomerSegment, string> = {
  retail: "Retail",
  wholesale: "Wholesale",
  business: "Business",
  dealer: "Dealer",
};

export const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "cheque", label: "Cheque" },
  { value: "bkash", label: "bKash" },
  { value: "nagad", label: "Nagad" },
  { value: "rocket", label: "Rocket" },
  { value: "card", label: "Card" },
  { value: "other", label: "Other" },
];

export function paymentMethodLabel(m: string | null | undefined): string {
  if (!m) return "—";
  return PAYMENT_METHODS.find((x) => x.value === m)?.label ?? m.replace(/_/g, " ");
}

/** Methods whose reference is a bank / cheque, so the extra fields show. */
export const BANK_METHODS: PaymentMethod[] = ["bank_transfer", "cheque"];

export const STATEMENT_TYPE_LABEL: Record<StatementLineType, string> = {
  opening: "Opening balance",
  invoice: "Invoice",
  payment: "Payment",
  credit_note: "Credit note",
  debit_note: "Debit note",
  return: "Return",
  refund: "Refund paid",
};

// ─── Shapes ─────────────────────────────────────────────────────────────────

export interface CustomerAddress {
  line1: string;
  line2: string;
  area: string;
  city: string;
  district: string;
  postcode: string;
  country: string;
}

export const EMPTY_ADDRESS: CustomerAddress = {
  line1: "",
  line2: "",
  area: "",
  city: "",
  district: "",
  postcode: "",
  country: "Bangladesh",
};

export interface CustomerContact {
  id: string;
  name: string;
  designation: string;
  phone: string;
  email: string;
  is_primary: boolean;
  receives_statements: boolean;
  notes: string;
}

export type CustomerContactInput = Omit<CustomerContact, "id">;

export interface PrimaryContact {
  name: string;
  phone: string;
  email?: string;
  designation?: string;
}

/** Compact customer reference embedded in other documents. */
export interface CustomerRef {
  id: string;
  customer_number: string;
  name: string;
  customer_type: CustomerType;
}

export interface StaffRef {
  id: string;
  name: string;
}

export interface CustomerListRow {
  id: string;
  customer_number: string;
  customer_type: CustomerType;
  name: string;
  trade_name: string;
  phone: string;
  email: string;
  segment: CustomerSegment | "";
  status: CustomerStatus;
  /** null = no limit. */
  credit_limit: string | null;
  payment_terms_days: number;
  balance: string;
  overdue_amount: string;
  total_invoiced: string;
  invoice_count: number;
  last_invoice_at: string | null;
  primary_contact: PrimaryContact | null;
  tags: string[];
  created_at: string;
}

export interface LastPayment {
  id?: string;
  number?: string;
  date: string;
  amount: string;
  method?: string;
}

export interface CustomerKpis {
  balance: string;
  overdue: string;
  credit_limit: string | null;
  available_credit: string | null;
  total_invoiced: string;
  total_paid: string;
  avg_days_to_pay: number | null;
  last_payment: LastPayment | null;
}

export interface CustomerDetail extends CustomerListRow {
  alt_phone: string;
  website: string;
  bin_number: string;
  tin_number: string;
  trade_license_no: string;
  nid_number: string;
  billing_address: CustomerAddress;
  shipping_address: CustomerAddress;
  opening_balance: string;
  opening_balance_date: string | null;
  /** Linked portal login (UserAccount id), if any. */
  user: string | null;
  user_email?: string;
  account_manager: StaffRef | null;
  notes: string;
  contacts: CustomerContact[];
  kpis: CustomerKpis;
  /** Convenience flags derived on the server (or here, if absent). */
  is_on_hold: boolean;
  is_over_credit_limit: boolean;
  has_overdue: boolean;
  updated_at?: string;
}

export interface CustomerInput {
  customer_type: CustomerType;
  name: string;
  trade_name?: string;
  phone: string;
  alt_phone?: string;
  email?: string;
  website?: string;
  bin_number?: string;
  tin_number?: string;
  trade_license_no?: string;
  nid_number?: string;
  billing_address?: CustomerAddress;
  shipping_address?: CustomerAddress;
  segment?: CustomerSegment | "";
  credit_limit?: string | null;
  payment_terms_days?: number;
  opening_balance?: string;
  opening_balance_date?: string | null;
  status?: CustomerStatus;
  account_manager?: string | null;
  tags?: string[];
  notes?: string;
  /** Create even though an exact phone / BIN duplicate exists. */
  force?: boolean;
}

export interface DuplicateMatch {
  id: string;
  customer_number: string;
  name: string;
  trade_name: string;
  customer_type: CustomerType;
  phone: string;
  email: string;
  bin_number: string;
  status: CustomerStatus;
  /** Which inputs matched: phone / email / bin / name. */
  reasons: string[];
  /** True for an exact phone / BIN hit — create will refuse without force. */
  exact: boolean;
}

export interface CustomerInvoice {
  id: string;
  order_number: string;
  invoice_number: string;
  invoiced_at: string | null;
  due_date: string | null;
  total: string;
  amount_paid: string;
  balance: string;
  days_overdue: number;
  payment_status: string;
  status: string;
}

export interface PaymentAllocation {
  id?: string;
  order: string;
  order_number: string;
  invoice_number: string;
  amount: string;
}

export interface CustomerPayment {
  id: string;
  number: string;
  customer: CustomerRef;
  date: string;
  amount: string;
  method: PaymentMethod | string;
  reference: string;
  bank_name: string;
  cheque_number: string;
  cheque_date: string | null;
  notes: string;
  status: PostingStatus;
  void_reason: string;
  voided_by: string;
  voided_at: string | null;
  received_by: string;
  allocations: PaymentAllocation[];
  unallocated_amount: string;
  created_at: string;
}

export interface CustomerPaymentInput {
  customer: string;
  date: string;
  amount: string;
  method: PaymentMethod;
  reference?: string;
  bank_name?: string;
  cheque_number?: string;
  cheque_date?: string | null;
  notes?: string;
  /** Omit for automatic oldest-first allocation. */
  allocations?: { order: string; amount: string }[];
}

export interface CustomerAdjustment {
  id: string;
  number: string;
  customer: CustomerRef;
  kind: AdjustmentKind;
  date: string;
  amount: string;
  reason: string;
  order: string | null;
  order_number?: string;
  status: PostingStatus;
  void_reason: string;
  voided_at: string | null;
  created_by: string;
  created_at: string;
}

export interface CustomerAdjustmentInput {
  customer: string;
  kind: AdjustmentKind;
  date: string;
  amount: string;
  reason: string;
  order?: string | null;
}

export interface StatementLine {
  date: string;
  type: StatementLineType;
  number: string;
  description: string;
  debit: string;
  credit: string;
  balance: string;
  /** Id of the source document (sales order for invoices, payment, …). */
  link_id: string | null;
}

export interface AgingBuckets {
  current: number;
  d1_30: number;
  d31_60: number;
  d61_90: number;
  d90_plus: number;
}

export const AGING_LABELS: { key: keyof AgingBuckets; label: string }[] = [
  { key: "current", label: "Current" },
  { key: "d1_30", label: "1–30 days" },
  { key: "d31_60", label: "31–60 days" },
  { key: "d61_90", label: "61–90 days" },
  { key: "d90_plus", label: "90+ days" },
];

export interface CustomerStatement {
  from: string;
  to: string;
  opening_balance: string;
  lines: StatementLine[];
  total_debit: string;
  total_credit: string;
  closing_balance: string;
  aging: AgingBuckets;
  unallocated_credit: string;
}

export interface ActivityItem {
  id: string;
  date: string;
  kind: string;
  title: string;
  description: string;
  amount: string | null;
  link_id: string | null;
  actor: string;
}

export interface TopDebtor {
  id: string;
  customer_number: string;
  name: string;
  balance: string;
  overdue_amount: string;
}

export interface ReceivablesSummary {
  total_receivable: string;
  overdue: string;
  customers_with_balance: number;
  new_this_month: number;
  aging: AgingBuckets;
  top_debtors: TopDebtor[];
}

/** Extra receivable fields the sales-order serializers gain (spec §2). */
export interface SalesOrderReceivable {
  customerRef: CustomerRef | null;
  amount_paid: number;
  balance_due: number;
  due_date: string | null;
  /** True when the backend has shipped the new fields. */
  available: boolean;
}

export interface CustomerListQuery {
  search?: string;
  customer_type?: CustomerType | "";
  status?: CustomerStatus | "";
  segment?: CustomerSegment | "";
  has_balance?: boolean;
  overdue?: boolean;
  account_manager?: string;
  ordering?: string;
}

export interface PaymentListQuery {
  customer?: string;
  method?: string;
  status?: PostingStatus | "";
  date_from?: string;
  date_to?: string;
  search?: string;
}

// ─── Normalisers (tolerant of small backend shape differences) ───────────────

type Raw = Record<string, unknown>;

function isObj(v: unknown): v is Raw {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function str(v: unknown, fallback = ""): string {
  if (v === null || v === undefined) return fallback;
  return String(v);
}
function strOrNull(v: unknown): string | null {
  return v === null || v === undefined || v === "" ? null : String(v);
}
function money(v: unknown): string {
  return v === null || v === undefined || v === "" ? "0" : String(v);
}
function pick(o: Raw, ...keys: string[]): unknown {
  for (const k of keys) if (o[k] !== undefined) return o[k];
  return undefined;
}

/** Number from a DRF decimal string (or anything); NaN → 0. */
export function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function unwrapList<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  if (isObj(data) && Array.isArray(data.results)) return data.results as T[];
  return [];
}

function normalizeAddress(v: unknown): CustomerAddress {
  if (!isObj(v)) return { ...EMPTY_ADDRESS };
  return {
    line1: str(v.line1),
    line2: str(v.line2),
    area: str(v.area),
    city: str(v.city),
    district: str(v.district),
    postcode: str(v.postcode),
    country: str(v.country, "Bangladesh") || "Bangladesh",
  };
}

export function formatAddress(a: CustomerAddress | null | undefined): string {
  if (!a) return "";
  return [a.line1, a.line2, a.area, a.city, a.district, a.postcode]
    .map((x) => x.trim())
    .filter(Boolean)
    .join(", ");
}

function normalizeRef(v: unknown): CustomerRef {
  if (!isObj(v)) return { id: str(v), customer_number: "", name: "", customer_type: "individual" };
  return {
    id: str(v.id),
    customer_number: str(v.customer_number),
    name: str(v.name),
    customer_type: (str(v.customer_type, "individual") as CustomerType) || "individual",
  };
}

function normalizeStaff(v: unknown, nameHint?: unknown): StaffRef | null {
  if (!v) return null;
  if (isObj(v)) {
    return {
      id: str(v.id),
      name: str(pick(v, "full_name", "name", "display_name", "email")),
    };
  }
  return { id: str(v), name: str(nameHint) };
}

function normalizePrimaryContact(v: unknown): PrimaryContact | null {
  if (!isObj(v)) return null;
  return {
    name: str(v.name),
    phone: str(v.phone),
    email: str(v.email),
    designation: str(v.designation),
  };
}

export function normalizeContact(v: unknown): CustomerContact {
  const o = isObj(v) ? v : {};
  return {
    id: str(o.id),
    name: str(o.name),
    designation: str(o.designation),
    phone: str(o.phone),
    email: str(o.email),
    is_primary: !!o.is_primary,
    receives_statements: !!o.receives_statements,
    notes: str(o.notes),
  };
}

export function normalizeListRow(v: unknown): CustomerListRow {
  const o = isObj(v) ? v : {};
  return {
    id: str(o.id),
    customer_number: str(o.customer_number),
    customer_type: (str(o.customer_type, "individual") as CustomerType) || "individual",
    name: str(o.name),
    trade_name: str(o.trade_name),
    phone: str(o.phone),
    email: str(o.email),
    segment: str(o.segment) as CustomerSegment | "",
    status: (str(o.status, "active") as CustomerStatus) || "active",
    credit_limit: strOrNull(o.credit_limit),
    payment_terms_days: num(o.payment_terms_days),
    balance: money(o.balance),
    overdue_amount: money(pick(o, "overdue_amount", "overdue")),
    total_invoiced: money(o.total_invoiced),
    invoice_count: num(o.invoice_count),
    last_invoice_at: strOrNull(o.last_invoice_at),
    primary_contact: normalizePrimaryContact(o.primary_contact),
    tags: Array.isArray(o.tags) ? o.tags.map((t) => String(t)) : [],
    created_at: str(o.created_at),
  };
}

function normalizeLastPayment(v: unknown): LastPayment | null {
  if (!isObj(v)) return null;
  return {
    id: v.id ? str(v.id) : undefined,
    number: v.number ? str(v.number) : undefined,
    date: str(v.date),
    amount: money(v.amount),
    method: v.method ? str(v.method) : undefined,
  };
}

export function normalizeCustomer(v: unknown): CustomerDetail {
  const o = isObj(v) ? v : {};
  const row = normalizeListRow(o);
  // KPI block: nested (`kpis` / `kpi` / `stats`) or flat on the object.
  const k = isObj(o.kpis) ? o.kpis : isObj(o.kpi) ? o.kpi : isObj(o.stats) ? o.stats : o;
  const creditLimit = strOrNull(pick(k, "credit_limit") ?? o.credit_limit);
  const balance = money(pick(k, "balance") ?? o.balance);
  const overdue = money(pick(k, "overdue", "overdue_amount") ?? o.overdue_amount);
  const availableRaw = pick(k, "available_credit");
  const available =
    availableRaw !== undefined && availableRaw !== null
      ? String(availableRaw)
      : creditLimit === null
      ? null
      : String(num(creditLimit) - num(balance));
  const kpis: CustomerKpis = {
    balance,
    overdue,
    credit_limit: creditLimit,
    available_credit: available,
    total_invoiced: money(pick(k, "total_invoiced") ?? o.total_invoiced),
    total_paid: money(pick(k, "total_paid")),
    avg_days_to_pay:
      pick(k, "avg_days_to_pay") === null || pick(k, "avg_days_to_pay") === undefined
        ? null
        : num(pick(k, "avg_days_to_pay")),
    last_payment: normalizeLastPayment(pick(k, "last_payment")),
  };
  const flags = isObj(o.flags) ? o.flags : o;
  const status = row.status;
  return {
    ...row,
    // The detail endpoint carries the invoice count inside `kpis`.
    invoice_count: num(pick(k, "invoice_count") ?? o.invoice_count),
    balance,
    overdue_amount: overdue,
    credit_limit: creditLimit,
    alt_phone: str(o.alt_phone),
    website: str(o.website),
    bin_number: str(o.bin_number),
    tin_number: str(o.tin_number),
    trade_license_no: str(o.trade_license_no),
    nid_number: str(o.nid_number),
    billing_address: normalizeAddress(o.billing_address),
    shipping_address: normalizeAddress(o.shipping_address),
    opening_balance: money(o.opening_balance),
    opening_balance_date: strOrNull(o.opening_balance_date),
    user: strOrNull(isObj(o.user) ? o.user.id : o.user),
    user_email: isObj(o.user) ? str(o.user.email) : str(o.user_email),
    account_manager: normalizeStaff(o.account_manager, o.account_manager_name),
    notes: str(o.notes),
    contacts: Array.isArray(o.contacts) ? o.contacts.map(normalizeContact) : [],
    kpis,
    is_on_hold:
      flags.is_on_hold !== undefined ? !!flags.is_on_hold : status === "on_hold" || status === "blocked",
    is_over_credit_limit:
      flags.is_over_credit_limit !== undefined
        ? !!flags.is_over_credit_limit
        : creditLimit !== null && num(balance) > num(creditLimit),
    has_overdue: flags.has_overdue !== undefined ? !!flags.has_overdue : num(overdue) > 0,
    updated_at: o.updated_at ? str(o.updated_at) : undefined,
  };
}

function normalizeDuplicate(v: unknown): DuplicateMatch {
  const o = isObj(v) ? v : {};
  const reasonsRaw = pick(o, "reasons", "match_reasons", "matched_on", "reason");
  const reasons = Array.isArray(reasonsRaw)
    ? reasonsRaw.map((r) => String(r))
    : reasonsRaw
    ? [String(reasonsRaw)]
    : [];
  return {
    id: str(o.id),
    customer_number: str(o.customer_number),
    name: str(o.name),
    trade_name: str(o.trade_name),
    customer_type: (str(o.customer_type, "individual") as CustomerType) || "individual",
    phone: str(o.phone),
    email: str(o.email),
    bin_number: str(o.bin_number),
    status: (str(o.status, "active") as CustomerStatus) || "active",
    reasons,
    exact:
      o.exact !== undefined
        ? !!o.exact
        : reasons.some((r) => r === "phone" || r === "bin" || r === "bin_number"),
  };
}

export function normalizeInvoice(v: unknown): CustomerInvoice {
  const o = isObj(v) ? v : {};
  const total = money(o.total);
  const paid = money(o.amount_paid);
  return {
    id: str(o.id),
    order_number: str(o.order_number),
    invoice_number: str(o.invoice_number),
    invoiced_at: strOrNull(o.invoiced_at),
    due_date: strOrNull(o.due_date),
    total,
    amount_paid: paid,
    balance:
      o.balance !== undefined
        ? money(o.balance)
        : o.balance_due !== undefined
        ? money(o.balance_due)
        : String(num(total) - num(paid)),
    days_overdue: num(o.days_overdue),
    payment_status: str(o.payment_status),
    status: str(o.status),
  };
}

function normalizeAllocation(v: unknown): PaymentAllocation {
  const o = isObj(v) ? v : {};
  const order = o.order;
  return {
    id: o.id ? str(o.id) : undefined,
    order: isObj(order) ? str(order.id) : str(order),
    order_number: str(pick(o, "order_number") ?? (isObj(order) ? order.order_number : "")),
    invoice_number: str(pick(o, "invoice_number") ?? (isObj(order) ? order.invoice_number : "")),
    amount: money(o.amount),
  };
}

function refFrom(o: Raw): CustomerRef {
  const c = o.customer;
  const ref = normalizeRef(c);
  if (!ref.name) ref.name = str(o.customer_name);
  if (!ref.customer_number) ref.customer_number = str(o.customer_number);
  return ref;
}

export function normalizePayment(v: unknown): CustomerPayment {
  const o = isObj(v) ? v : {};
  const allocations = Array.isArray(o.allocations) ? o.allocations.map(normalizeAllocation) : [];
  const amount = money(o.amount);
  return {
    id: str(o.id),
    number: str(o.number),
    customer: refFrom(o),
    date: str(o.date),
    amount,
    method: str(o.method),
    reference: str(o.reference),
    bank_name: str(o.bank_name),
    cheque_number: str(o.cheque_number),
    cheque_date: strOrNull(o.cheque_date),
    notes: str(o.notes),
    status: (str(o.status, "posted") as PostingStatus) || "posted",
    void_reason: str(o.void_reason),
    voided_by: isObj(o.voided_by) ? str(pick(o.voided_by, "full_name", "email")) : str(o.voided_by),
    voided_at: strOrNull(o.voided_at),
    received_by: isObj(o.received_by)
      ? str(pick(o.received_by, "full_name", "email"))
      : str(pick(o, "received_by_name", "received_by")),
    allocations,
    unallocated_amount:
      o.unallocated_amount !== undefined
        ? money(o.unallocated_amount)
        : String(num(amount) - allocations.reduce((s, a) => s + num(a.amount), 0)),
    created_at: str(o.created_at),
  };
}

export function normalizeAdjustment(v: unknown): CustomerAdjustment {
  const o = isObj(v) ? v : {};
  return {
    id: str(o.id),
    number: str(o.number),
    customer: refFrom(o),
    kind: (str(o.kind, "credit") as AdjustmentKind) || "credit",
    date: str(o.date),
    amount: money(o.amount),
    reason: str(o.reason),
    order: isObj(o.order) ? str(o.order.id) : strOrNull(o.order),
    order_number: isObj(o.order) ? str(o.order.order_number) : str(o.order_number),
    status: (str(o.status, "posted") as PostingStatus) || "posted",
    void_reason: str(o.void_reason),
    voided_at: strOrNull(o.voided_at),
    created_by: isObj(o.created_by) ? str(pick(o.created_by, "full_name", "email")) : str(o.created_by),
    created_at: str(o.created_at),
  };
}

/**
 * Aging arrives as an object with any of a few key spellings, or as a list of
 * `{bucket|label, amount}`; collapse to the five fixed buckets.
 */
export function normalizeAging(v: unknown): AgingBuckets {
  const out: AgingBuckets = { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0 };
  const alias: Record<string, keyof AgingBuckets> = {
    current: "current",
    not_due: "current",
    "0": "current",
    d1_30: "d1_30",
    days_1_30: "d1_30",
    "1_30": "d1_30",
    "1-30": "d1_30",
    d31_60: "d31_60",
    days_31_60: "d31_60",
    "31_60": "d31_60",
    "31-60": "d31_60",
    d61_90: "d61_90",
    days_61_90: "d61_90",
    "61_90": "d61_90",
    "61-90": "d61_90",
    d90_plus: "d90_plus",
    days_90_plus: "d90_plus",
    over_90: "d90_plus",
    "90_plus": "d90_plus",
    "90+": "d90_plus",
  };
  if (Array.isArray(v)) {
    for (const item of v) {
      if (!isObj(item)) continue;
      const key = alias[str(pick(item, "bucket", "key", "label")).toLowerCase()];
      if (key) out[key] += num(item.amount);
    }
    return out;
  }
  if (isObj(v)) {
    for (const [k, val] of Object.entries(v)) {
      const key = alias[k.toLowerCase()];
      if (key) out[key] += num(val);
    }
  }
  return out;
}

function normalizeStatementLine(v: unknown): StatementLine {
  const o = isObj(v) ? v : {};
  return {
    date: str(o.date),
    type: (str(o.type, "invoice") as StatementLineType) || "invoice",
    number: str(o.number),
    description: str(o.description),
    debit: money(o.debit),
    credit: money(o.credit),
    balance: money(o.balance),
    link_id: strOrNull(o.link_id),
  };
}

export function normalizeStatement(v: unknown): CustomerStatement {
  const o = isObj(v) ? v : {};
  const totals = isObj(o.totals) ? o.totals : o;
  const lines = Array.isArray(o.lines) ? o.lines.map(normalizeStatementLine) : [];
  return {
    from: str(pick(o, "from", "date_from")),
    to: str(pick(o, "to", "date_to")),
    opening_balance: money(o.opening_balance),
    lines,
    total_debit: money(pick(totals, "total_debit", "debit")),
    total_credit: money(pick(totals, "total_credit", "credit")),
    closing_balance: money(o.closing_balance),
    aging: normalizeAging(o.aging),
    unallocated_credit: money(pick(o, "unallocated_credit", "unapplied_credit", "advance")),
  };
}

function normalizeActivity(v: unknown, i: number): ActivityItem {
  const o = isObj(v) ? v : {};
  return {
    id: str(o.id, String(i)) || String(i),
    date: str(pick(o, "date", "at", "created_at", "timestamp")),
    kind: str(pick(o, "type", "kind")),
    title: str(pick(o, "title", "number", "label")),
    description: str(pick(o, "description", "note", "text")),
    amount: o.amount === null || o.amount === undefined ? null : String(o.amount),
    link_id: strOrNull(o.link_id),
    actor: isObj(o.actor) ? str(pick(o.actor, "full_name", "email")) : str(o.actor),
  };
}

function normalizeSummary(v: unknown): ReceivablesSummary {
  const o = isObj(v) ? v : {};
  return {
    total_receivable: money(pick(o, "total_receivable", "total")),
    overdue: money(pick(o, "overdue", "total_overdue", "overdue_amount")),
    customers_with_balance: num(pick(o, "customers_with_balance", "with_balance_count")),
    new_this_month: num(pick(o, "new_this_month", "new_customers_this_month")),
    aging: normalizeAging(o.aging),
    top_debtors: Array.isArray(o.top_debtors)
      ? o.top_debtors.map((d) => {
          const r = isObj(d) ? d : {};
          return {
            id: str(r.id),
            customer_number: str(r.customer_number),
            name: str(r.name),
            balance: money(r.balance),
            overdue_amount: money(pick(r, "overdue_amount", "overdue")),
          };
        })
      : [],
  };
}

/**
 * Read the receivable fields off a sales order. `customer` on the order is
 * either the legacy snapshot (`{id: user id, name, company, …}`) or the new
 * Customer link (`{id, customer_number, name, customer_type}`); a separate
 * `customer_ref` / `customer_record` is honoured too.
 */
export function salesOrderReceivable(so: SalesOrderShape): SalesOrderReceivable {
  const o = so as unknown as Raw;
  const candidates = [o.customer_ref, o.customer_record, o.customer];
  let customerRef: CustomerRef | null = null;
  for (const c of candidates) {
    if (isObj(c) && c.customer_number) {
      customerRef = normalizeRef(c);
      break;
    }
  }
  if (!customerRef && typeof o.customer_id === "string" && o.customer_id) {
    customerRef = {
      id: o.customer_id,
      customer_number: str(o.customer_number),
      name: so.customer?.company || so.customer?.name || "",
      customer_type: so.customer?.company ? "company" : "individual",
    };
  }
  const total = num(so.total);
  const hasPaid = o.amount_paid !== undefined;
  const paid = hasPaid ? num(o.amount_paid) : so.payment_status === "paid" ? total : 0;
  return {
    customerRef,
    amount_paid: paid,
    balance_due: o.balance_due !== undefined ? num(o.balance_due) : Math.max(0, total - paid),
    due_date: strOrNull(o.due_date),
    available: hasPaid,
  };
}

// ─── Error helpers ──────────────────────────────────────────────────────────

export function apiErrorMessage(e: unknown, fallback = "Something went wrong."): string {
  if (e instanceof DjangoApiError) {
    const firstField = Object.entries(e.fields)[0];
    if (e.message) return e.message;
    if (firstField) return `${firstField[0]}: ${firstField[1][0]}`;
  }
  return (e as Error)?.message || fallback;
}

/** Field → first message, for inline form errors. */
export function apiFieldErrors(e: unknown): Record<string, string> {
  if (!(e instanceof DjangoApiError)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(e.fields)) if (v[0]) out[k] = v[0];
  return out;
}

/** Create refused because of an exact phone / BIN duplicate? */
export function isDuplicateError(e: unknown): boolean {
  if (!(e instanceof DjangoApiError)) return false;
  if (e.status === 409) return true;
  const code = (e.code ?? "").toLowerCase();
  if (code.includes("duplicate")) return true;
  return /duplicate|already exists/i.test(e.message);
}

/** Booking refused because the customer is on hold / blocked? */
export function isCreditHoldError(e: unknown): boolean {
  if (!(e instanceof DjangoApiError)) return false;
  const code = (e.code ?? "").toLowerCase();
  return code.includes("hold") || code.includes("blocked") || /on hold|blocked|credit hold/i.test(e.message);
}

// ─── Fetchers ───────────────────────────────────────────────────────────────

type Query = Record<string, string | number | boolean | undefined | null>;

/** Follow DRF `next` links (cap 20 pages) and return every row. */
async function listAll<T>(path: string, query: Query, map: (v: unknown) => T): Promise<T[]> {
  const first = await adminRequest<PaginatedResponse<unknown> | unknown[]>(path, { query });
  if (Array.isArray(first)) return first.map(map);
  const rows = [...(first.results ?? [])];
  let next = first.next;
  for (let i = 0; next && i < 20; i++) {
    const page: PaginatedResponse<unknown> = await adminRequest<PaginatedResponse<unknown>>(next);
    rows.push(...page.results);
    next = page.next;
  }
  return rows.map(map);
}

function customerQuery(q: CustomerListQuery = {}): Query {
  return {
    search: q.search?.trim() || undefined,
    customer_type: q.customer_type || undefined,
    status: q.status || undefined,
    segment: q.segment || undefined,
    has_balance: q.has_balance ? 1 : undefined,
    overdue: q.overdue ? 1 : undefined,
    account_manager: q.account_manager || undefined,
    ordering: q.ordering || undefined,
  };
}

function paymentQuery(q: PaymentListQuery = {}): Query {
  return {
    customer: q.customer || undefined,
    method: q.method || undefined,
    status: q.status || undefined,
    search: q.search?.trim() || undefined,
    [PARAM.paymentsDateFrom]: q.date_from || undefined,
    [PARAM.paymentsDateTo]: q.date_to || undefined,
  };
}

function json(body: unknown): RequestInit {
  return { body: JSON.stringify(body) };
}

export const customersApi = {
  /** Every customer matching the filters (all pages). */
  list: (q?: CustomerListQuery) =>
    listAll(CUSTOMER_PATHS.list, { ...customerQuery(q), page_size: 200 }, normalizeListRow),

  /** First page only — for pickers / typeahead. */
  search: async (search: string, limit = 8): Promise<CustomerListRow[]> => {
    const data = await adminRequest<unknown>(CUSTOMER_PATHS.list, {
      query: { search: search.trim(), page_size: limit },
    });
    return unwrapList<unknown>(data).slice(0, limit).map(normalizeListRow);
  },

  get: (id: string) => adminRequest<unknown>(CUSTOMER_PATHS.detail(id)).then(normalizeCustomer),

  create: (input: CustomerInput) =>
    adminRequest<unknown>(CUSTOMER_PATHS.list, {
      method: "POST",
      ...json(input),
      query: input.force ? { force: "true" } : undefined,
    }).then(normalizeCustomer),

  update: (id: string, input: Partial<CustomerInput>) =>
    adminRequest<unknown>(CUSTOMER_PATHS.detail(id), { method: "PATCH", ...json(input) }).then(
      normalizeCustomer,
    ),

  /** Soft delete; the server refuses while there's a balance or any invoice. */
  remove: (id: string) => adminRequest<void>(CUSTOMER_PATHS.detail(id), { method: "DELETE" }),

  checkDuplicates: async (q: { phone?: string; email?: string; bin?: string; name?: string }) => {
    const data = await adminRequest<unknown>(CUSTOMER_PATHS.checkDuplicates, {
      query: {
        phone: q.phone?.trim() || undefined,
        email: q.email?.trim() || undefined,
        bin: q.bin?.trim() || undefined,
        name: q.name?.trim() || undefined,
      },
    });
    const list = isObj(data) && Array.isArray(data.matches) ? data.matches : unwrapList<unknown>(data);
    return list.map(normalizeDuplicate);
  },

  contacts: {
    list: async (customerId: string) =>
      unwrapList<unknown>(await adminRequest<unknown>(CUSTOMER_PATHS.contacts(customerId))).map(
        normalizeContact,
      ),
    create: (customerId: string, input: CustomerContactInput) =>
      adminRequest<unknown>(CUSTOMER_PATHS.contacts(customerId), {
        method: "POST",
        ...json(input),
      }).then(normalizeContact),
    update: (customerId: string, contactId: string, input: Partial<CustomerContactInput>) =>
      adminRequest<unknown>(CUSTOMER_PATHS.contact(customerId, contactId), {
        method: "PATCH",
        ...json(input),
      }).then(normalizeContact),
    remove: (customerId: string, contactId: string) =>
      adminRequest<void>(CUSTOMER_PATHS.contact(customerId, contactId), { method: "DELETE" }),
  },

  invoices: async (customerId: string, status: InvoiceFilter = "all") =>
    unwrapList<unknown>(
      await adminRequest<unknown>(CUSTOMER_PATHS.invoices(customerId), {
        query: { status, page_size: 500 },
      }),
    ).map(normalizeInvoice),

  statement: (customerId: string, from: string, to: string) =>
    adminRequest<unknown>(CUSTOMER_PATHS.statement(customerId), {
      query: { [PARAM.statementFrom]: from, [PARAM.statementTo]: to },
    }).then(normalizeStatement),

  statementQuery: (from: string, to: string) =>
    `?${new URLSearchParams({ [PARAM.statementFrom]: from, [PARAM.statementTo]: to })}`,

  downloadStatementPdf: async (customerId: string, from: string, to: string, number?: string) => {
    const { blob, filename } = await fetchBlob(
      CUSTOMER_PATHS.statementPdf(customerId) + customersApi.statementQuery(from, to),
    );
    const name = filename || `statement-${number || customerId}-${from}-to-${to}.pdf`;
    saveBlob(blob, name);
    return name;
  },

  /** Open the statement PDF in a new tab for the browser's print dialog. */
  printStatement: async (customerId: string, from: string, to: string) => {
    // Open the tab synchronously (click handler) so pop-up blockers allow it.
    const win = window.open("", "_blank");
    try {
      const { blob } = await fetchBlob(
        CUSTOMER_PATHS.statementPdf(customerId) + customersApi.statementQuery(from, to),
      );
      const url = URL.createObjectURL(blob);
      if (win) win.location.href = url;
      else window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      win?.close();
      throw e;
    }
  },

  downloadStatementCsv: (customerId: string, from: string, to: string, number?: string) =>
    downloadCsv(
      CUSTOMER_PATHS.statementCsv(customerId),
      { [PARAM.statementFrom]: from, [PARAM.statementTo]: to },
      `statement-${number || customerId}-${from}-to-${to}.csv`,
    ),

  activity: async (customerId: string) =>
    unwrapList<unknown>(await adminRequest<unknown>(CUSTOMER_PATHS.activity(customerId))).map(
      normalizeActivity,
    ),

  exportCsv: (q?: CustomerListQuery) =>
    downloadCsv(CUSTOMER_PATHS.exportCsv, customerQuery(q), undefined),

  receivablesSummary: () =>
    adminRequest<unknown>(CUSTOMER_PATHS.receivablesSummary).then(normalizeSummary),
};

export const customerPaymentsApi = {
  list: (q?: PaymentListQuery) =>
    listAll(CUSTOMER_PATHS.payments, { ...paymentQuery(q), page_size: 200 }, normalizePayment),

  create: (input: CustomerPaymentInput) =>
    adminRequest<unknown>(CUSTOMER_PATHS.payments, { method: "POST", ...json(input) }).then(
      normalizePayment,
    ),

  void: (id: string, reason: string) =>
    adminRequest<unknown>(CUSTOMER_PATHS.voidPayment(id), { method: "POST", ...json({ reason }) }),

  downloadReceipt: async (id: string, number?: string) => {
    const { blob, filename } = await fetchBlob(CUSTOMER_PATHS.receiptPdf(id));
    const name = filename || `money-receipt-${number || id}.pdf`;
    saveBlob(blob, name);
    return name;
  },
};

export const customerAdjustmentsApi = {
  list: (customerId: string) =>
    listAll(CUSTOMER_PATHS.adjustments, { customer: customerId, page_size: 200 }, normalizeAdjustment),
  create: (input: CustomerAdjustmentInput) =>
    adminRequest<unknown>(CUSTOMER_PATHS.adjustments, { method: "POST", ...json(input) }).then(
      normalizeAdjustment,
    ),
  void: (id: string, reason: string) =>
    adminRequest<unknown>(CUSTOMER_PATHS.voidAdjustment(id), { method: "POST", ...json({ reason }) }),
};

// ─── Allocation maths (mirrors the backend's oldest-first rule) ─────────────

/** Open invoices sorted the way the server allocates: due date, then invoiced_at. */
export function sortOldestFirst(invoices: CustomerInvoice[]): CustomerInvoice[] {
  const key = (i: CustomerInvoice) => i.due_date || i.invoiced_at || "";
  return [...invoices].sort((a, b) => {
    const k = key(a).localeCompare(key(b));
    if (k !== 0) return k;
    return (a.invoiced_at || "").localeCompare(b.invoiced_at || "");
  });
}

/** Preview of automatic allocation: invoice id → amount. */
export function autoAllocate(invoices: CustomerInvoice[], amount: number): Record<string, number> {
  const out: Record<string, number> = {};
  let left = round2(amount);
  for (const inv of sortOldestFirst(invoices)) {
    if (left <= 0) break;
    const take = round2(Math.min(left, num(inv.balance)));
    if (take > 0) {
      out[inv.id] = take;
      left = round2(left - take);
    }
  }
  return out;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// ─── Dates (Bangladesh fiscal year July–June) ───────────────────────────────

/** YYYY-MM-DD in local time. */
export function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function today(): string {
  return isoDate(new Date());
}

export type PeriodPreset =
  | "this_month"
  | "last_month"
  | "this_quarter"
  | "this_fy"
  | "last_fy"
  | "custom";

export const PERIOD_PRESETS: { value: PeriodPreset; label: string }[] = [
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "this_quarter", label: "This quarter" },
  { value: "this_fy", label: "This FY" },
  { value: "last_fy", label: "Last FY" },
  { value: "custom", label: "Custom" },
];

/** Start year of the BD fiscal year containing `d` (FY 2025-26 → 2025). */
export function fiscalYearStart(d: Date): number {
  return d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1;
}

export function fiscalYearLabel(startYear: number): string {
  return `FY ${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

export function presetRange(p: Exclude<PeriodPreset, "custom">, now = new Date()): { from: string; to: string } {
  const y = now.getFullYear();
  const m = now.getMonth();
  switch (p) {
    case "this_month":
      return { from: isoDate(new Date(y, m, 1)), to: isoDate(new Date(y, m + 1, 0)) };
    case "last_month":
      return { from: isoDate(new Date(y, m - 1, 1)), to: isoDate(new Date(y, m, 0)) };
    case "this_quarter": {
      const q = Math.floor(m / 3) * 3;
      return { from: isoDate(new Date(y, q, 1)), to: isoDate(new Date(y, q + 3, 0)) };
    }
    case "this_fy": {
      const s = fiscalYearStart(now);
      return { from: `${s}-07-01`, to: `${s + 1}-06-30` };
    }
    case "last_fy": {
      const s = fiscalYearStart(now) - 1;
      return { from: `${s}-07-01`, to: `${s + 1}-06-30` };
    }
  }
}

/** Whole days since `due` (YYYY-MM-DD); 0 when not yet due or missing. */
export function daysPastDue(due: string | null | undefined, now = new Date()): number {
  if (!due) return 0;
  const d = new Date(`${due.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return 0;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((start.getTime() - d.getTime()) / 86_400_000));
}

/** "12 Mar 2026" — accounts staff read dates day-first. */
export function fmtDay(s: string | null | undefined): string {
  if (!s) return "—";
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00`) : new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

// ─── Phone (Bangladesh) ─────────────────────────────────────────────────────

/**
 * Accepts 01XXXXXXXXX, +8801XXXXXXXXX, 8801XXXXXXXXX (spaces / dashes
 * ignored) for mobiles, and 0 + 8–10 digit land lines (02-…, 031-…).
 */
export function isValidBDPhone(raw: string): boolean {
  const d = raw.replace(/[\s\-().]/g, "").replace(/^\+/, "");
  if (/^(880)?01[3-9]\d{8}$/.test(d)) return true;
  if (/^(880)?0[2-9]\d{6,9}$/.test(d)) return true;
  return false;
}

/** Canonical 01XXXXXXXXX form for display / duplicate checks. */
export function normalizeBDPhone(raw: string): string {
  const d = raw.replace(/[\s\-().]/g, "").replace(/^\+/, "");
  return d.startsWith("880") ? d.slice(2) : d;
}

// ─── Data hook ──────────────────────────────────────────────────────────────

/**
 * Fetch keyed by `key` (null = skip). State is only set in promise callbacks
 * (react-hooks/set-state-in-effect). The previous data stays visible while a
 * reload is in flight; `loading` is true until the current key settles.
 */
export function useApi<T>(key: string | null, fetcher: () => Promise<T>) {
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<{ k: string; data?: T; error?: string } | null>(null);
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });
  const fullKey = key === null ? null : `${key}#${nonce}`;

  useEffect(() => {
    if (fullKey === null) return;
    let cancelled = false;
    fetcherRef.current().then(
      (data) => {
        if (!cancelled) setState({ k: fullKey, data });
      },
      (e) => {
        if (!cancelled) setState((prev) => ({ k: fullKey, data: prev?.data, error: apiErrorMessage(e) }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [fullKey]);

  const settled = fullKey !== null && state?.k === fullKey;
  return {
    data: state?.data,
    error: settled ? state?.error ?? null : null,
    loading: fullKey !== null && !settled,
    reload: () => setNonce((n) => n + 1),
  };
}
