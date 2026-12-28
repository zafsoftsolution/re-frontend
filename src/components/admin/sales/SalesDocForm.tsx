"use client";

/**
 * POS-style builder shared by "New sales order" (`mode="order"`) and
 * "New delivery challan" (`mode="challan"`). A challan has no prices unless
 * staff choose to make the invoice at the same time.
 *
 *   1. Header strip: customer (Customer record search with balance / credit /
 *      hold warning and inline quick-create, or walk-in name / company /
 *      phone), warehouse, payment method.
 *   2. Product search (sale mode: price + available qty). Enter or click
 *      drops a line; the same part again bumps its qty. "Add part not in
 *      catalogue" adds a free-text line.
 *   3. Lines grid: qty stepper, unit price, disc %, tax %, total, and the
 *      stock split ("From stock N / To source M", auto = min(qty, available),
 *      the operator can lower "from stock"). Each line has an optional
 *      collapsible "Sourcing" row: preferred supplier + est. unit cost → live
 *      margin.
 *   4. Sticky totals aside with est. cost / margin, "Issue invoice now" and
 *      "Create delivery challan now" (off by default).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  ChevronDown,
  ChevronRight,
  FilePlus2,
  Loader2,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import {
  djangoAdmin,
  type SalesOrderLineInput,
  type SupplierShape,
} from "@/lib/django-admin";
import { useToast } from "@/context/FeedbackContext";
import { autoChallanToast, challanHref, stockShortfalls } from "@/lib/challans";
import PageHeader from "@/components/admin/PageHeader";
import { type SelectOption } from "@/lib/admin/product-form";
import {
  CreateProductModal,
  DocStyles,
  Field,
  ProductQuickSearch,
  QtyStepper,
  Row,
  UnitInput,
  DEFAULT_UNIT,
  fmtMoney,
  loadProductFormOptions,
  normalizeUnit,
} from "@/components/admin/doc";
import { SALES_PAYMENT_METHODS } from "@/components/admin/sales/SalesBits";
import ExistingInvoiceChallan from "@/components/admin/challans/ExistingInvoiceChallan";
import CustomerPicker from "@/components/admin/customers/CustomerPicker";
import { QuickCreateCustomerDialog } from "@/components/admin/customers/CustomerForm";
import { CustomerStatusBadge, TypeBadge } from "@/components/admin/customers/CustomerBits";
import {
  apiErrorMessage,
  customersApi,
  isCreditHoldError,
  num as toNum,
  today,
  type CustomerListRow,
} from "@/lib/customers";
import { formatTaka } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  normalizeAdminProduct,
  productIdentLine,
  type AdminProductRow,
} from "@/lib/admin/products";
import { PhoneInput } from "@/components/ui/PhoneInput";

// ─────────────────────────────────────────────────────────────────────────────
// Types + line maths
// ─────────────────────────────────────────────────────────────────────────────

interface WarehouseLite {
  id: string;
  code: string;
  name: string;
  is_default?: boolean;
}

type DraftLine = {
  key: string;
  line_type: "catalog" | "free_text";
  product: string | null;
  product_name: string;
  sku: string;
  part_number: string;
  /** ISO-2 origin shown in the ident line (display only). */
  origin_country?: string;
  part_number_text: string;
  description: string;
  image: string | null;
  quantity: number;
  unit_price: string;
  discount_pct: string;
  tax_pct: string;
  /** Available (unreserved) qty when the part was picked. */
  available: number;
  /** User-lowered "from stock"; null = auto (min(qty, available)). */
  fromStockManual: number | null;
  /** Product cost price, used for the stock part of the cost estimate. */
  stockCost: string;
  preferred_supplier: string;
  estimated_unit_cost: string;
  /** Unit of measure printed on invoice / challan. */
  unit: string;
  /** Challan remarks column. */
  remarks: string;
  sourcingOpen: boolean;
};

const CURRENCY = "BDT";

function rid(): string {
  return Math.random().toString(36).slice(2, 10);
}

function num(v: string | number | null | undefined): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function fromStock(l: DraftLine): number {
  if (l.line_type === "free_text") return 0;
  const auto = Math.max(0, Math.min(l.quantity, l.available));
  return l.fromStockManual == null ? auto : Math.max(0, Math.min(l.fromStockManual, auto));
}

function lineMaths(l: DraftLine) {
  const qty = num(l.quantity);
  const price = num(l.unit_price);
  const gross = qty * price;
  const disc = gross * (num(l.discount_pct) / 100);
  const net = gross - disc;
  const tax = net * (num(l.tax_pct) / 100);
  const stockQty = fromStock(l);
  const sourceQty = Math.max(0, qty - stockQty);
  const estCost = l.estimated_unit_cost.trim() === "" ? null : num(l.estimated_unit_cost);
  const stockCost = l.stockCost === "" ? null : num(l.stockCost);
  // Cost: stock units at cost price (or the estimate), sourced units at the
  // estimate (or cost price). Unknown when neither exists.
  const stockUnit = stockCost ?? estCost;
  const sourceUnit = estCost ?? stockCost;
  const known =
    (stockQty === 0 || stockUnit !== null) && (sourceQty === 0 || sourceUnit !== null);
  const cost = stockQty * (stockUnit ?? 0) + sourceQty * (sourceUnit ?? 0);
  return { qty, gross, disc, net, tax, total: net + tax, stockQty, sourceQty, cost, costKnown: known };
}

function marginPct(net: number, cost: number): number | null {
  if (net <= 0) return null;
  return ((net - cost) / net) * 100;
}

function lineFromProduct(raw: AdminProductRow): DraftLine {
  const p = normalizeAdminProduct(raw);
  const cost = p.cost_price;
  return {
    key: rid(),
    line_type: "catalog",
    product: p.id,
    product_name: p.name,
    sku: p.sku,
    part_number: p.part_number,
    origin_country: p.origin_country,
    part_number_text: "",
    description: "",
    image: p.images[0] ?? null,
    quantity: 1,
    unit_price: p.price === null || p.price === undefined ? "0" : String(p.price),
    discount_pct: "0",
    tax_pct: "0",
    available: Math.max(0, p.available_qty),
    fromStockManual: null,
    stockCost:
      cost === null || cost === undefined || cost === "" || !Number.isFinite(Number(cost))
        ? ""
        : String(cost),
    preferred_supplier: "",
    estimated_unit_cost: "",
    unit: p.unit || DEFAULT_UNIT,
    remarks: "",
    sourcingOpen: false,
  };
}

function freeTextLine(): DraftLine {
  return {
    key: rid(),
    line_type: "free_text",
    product: null,
    product_name: "",
    sku: "",
    part_number: "",
    part_number_text: "",
    description: "",
    image: null,
    quantity: 1,
    unit_price: "0",
    discount_pct: "0",
    tax_pct: "0",
    available: 0,
    fromStockManual: null,
    stockCost: "",
    preferred_supplier: "",
    estimated_unit_cost: "",
    unit: DEFAULT_UNIT,
    remarks: "",
    sourcingOpen: true,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────────────────────────────────────

export type SalesDocMode = "order" | "challan";

/** Challan form: what happens with the invoice. */
type InvoiceChoice = "none" | "new" | "existing";

const INVOICE_CHOICES: Array<{ value: InvoiceChoice; label: string; hint: string }> = [
  { value: "none", label: "No invoice (challan only)", hint: "You can make or link an invoice later." },
  { value: "new", label: "Make the invoice too", hint: "Add prices and an invoice date, today or later." },
  { value: "existing", label: "For an invoice already made", hint: "Pick the invoice and deliver its goods." },
];

export default function SalesDocForm({ mode }: { mode: SalesDocMode }) {
  const isChallan = mode === "challan";
  const router = useRouter();
  const searchParams = useSearchParams();
  const prefillCustomerId = searchParams.get("customer");
  const toast = useToast();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const freeTextFocusKey = useRef<string | null>(null);

  const [suppliers, setSuppliers] = useState<SupplierShape[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseLite[] | null>(null);
  const [productOptions, setProductOptions] = useState<{
    categories: SelectOption[];
    brands: SelectOption[];
    collections: SelectOption[];
  }>({ categories: [], brands: [], collections: [] });
  const [createProductOpen, setCreateProductOpen] = useState(false);

  // Customer: a Customer record (billing party) OR a walk-in snapshot.
  const [customer, setCustomer] = useState<CustomerListRow | null>(null);
  const [quickCreate, setQuickCreate] = useState<string | null>(null);
  const [overrideHold, setOverrideHold] = useState(false);
  const [holdRefused, setHoldRefused] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerCompany, setCustomerCompany] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");

  const [warehouseId, setWarehouseId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [notes, setNotes] = useState("");
  const [customerReference, setCustomerReference] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [docDiscount, setDocDiscount] = useState("0");
  const [docTax, setDocTax] = useState("0");
  const [docShipping, setDocShipping] = useState("0");
  const [issueInvoice, setIssueInvoice] = useState(true);
  const [createChallan, setCreateChallan] = useState(false);
  const [invoiceDate, setInvoiceDate] = useState(today);
  const [dueDate, setDueDate] = useState("");
  const [challanDate, setChallanDate] = useState(today);

  // Challan form only.
  const [invoiceChoice, setInvoiceChoice] = useState<InvoiceChoice>("none");
  const [deliveredTo, setDeliveredTo] = useState("");
  const [stockOnly, setStockOnly] = useState(false);
  const hidePrices = isChallan && invoiceChoice !== "new";
  const forExisting = isChallan && invoiceChoice === "existing";
  const makesInvoice = isChallan ? invoiceChoice === "new" : issueInvoice;
  const makesChallan = isChallan || createChallan;

  const [lines, setLines] = useState<DraftLine[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [sup, wh] = await Promise.all([
          djangoAdmin.suppliers.list({ page_size: 200, status: "active" }),
          djangoAdmin.warehouses.list({ page_size: 100 }),
        ]);
        const supList = sup as { results: SupplierShape[] } | SupplierShape[];
        const whList = wh as { results: WarehouseLite[] } | WarehouseLite[];
        const warehouseResults = Array.isArray(whList) ? whList : whList.results;
        setSuppliers(Array.isArray(supList) ? supList : supList.results);
        setWarehouses(warehouseResults);
        const def = warehouseResults.find((w) => w.is_default) ?? warehouseResults[0];
        if (def) setWarehouseId(def.id);
      } catch (e) {
        setError((e as Error).message);
      }
      setTimeout(() => searchInputRef.current?.focus(), 50);
      // Product-form taxonomies only feed the "Create new product" drawer;
      // a failure here shouldn't block the page.
      loadProductFormOptions().then(setProductOptions, () => {});
    })();
  }, []);

  // "New sales order" from a customer page: /admin/sales-orders/new?customer=<id>
  useEffect(() => {
    if (!prefillCustomerId) return;
    let cancelled = false;
    customersApi.get(prefillCustomerId).then(
      (c) => {
        if (!cancelled) setCustomer(c);
      },
      (e) => {
        if (!cancelled) setError(`Couldn't load the customer: ${apiErrorMessage(e)}`);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [prefillCustomerId]);

  // Focus the name cell of a freshly added free-text line.
  useEffect(() => {
    const k = freeTextFocusKey.current;
    if (!k) return;
    freeTextFocusKey.current = null;
    document.getElementById(`ft-name-${k}`)?.focus();
  }, [lines]);

  const addProduct = useCallback((raw: AdminProductRow) => {
    const p = normalizeAdminProduct(raw);
    setLines((prev) => {
      const i = prev.findIndex((l) => l.product === p.id);
      if (i >= 0) {
        const next = prev.slice();
        next[i] = { ...next[i], quantity: next[i].quantity + 1 };
        return next;
      }
      return [...prev, lineFromProduct(p)];
    });
  }, []);

  function addFreeText() {
    const l = freeTextLine();
    freeTextFocusKey.current = l.key;
    setLines((prev) => [...prev, l]);
  }

  function setLine(key: string, patch: Partial<DraftLine>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }
  function removeLine(key: string) {
    setLines((prev) => prev.filter((l) => l.key !== key));
  }

  const totals = useMemo(() => {
    let subtotal = 0;
    let lineDiscount = 0;
    let lineTax = 0;
    let units = 0;
    let fromStockUnits = 0;
    let toSourceUnits = 0;
    let net = 0;
    let cost = 0;
    let costKnown = true;
    for (const l of lines) {
      const m = lineMaths(l);
      subtotal += m.gross;
      lineDiscount += m.disc;
      lineTax += m.tax;
      units += m.qty;
      fromStockUnits += m.stockQty;
      toSourceUnits += m.sourceQty;
      net += m.net;
      cost += m.cost;
      if (!m.costKnown) costKnown = false;
    }
    const dDisc = num(docDiscount);
    const dTax = num(docTax);
    const dShip = num(docShipping);
    const discounts = lineDiscount + dDisc;
    const tax = lineTax + dTax;
    const total = subtotal - discounts + tax + dShip;
    const revenue = net - dDisc;
    return {
      subtotal,
      discounts,
      tax,
      shipping: dShip,
      total,
      units,
      fromStockUnits,
      toSourceUnits,
      cost,
      costKnown,
      margin: revenue - cost,
      marginPct: marginPct(revenue, cost),
    };
  }, [lines, docDiscount, docTax, docShipping]);

  const shortfalls = isChallan ? stockShortfalls(lines) : [];
  const nothingInStock = isChallan && stockOnly && lines.length > 0 && totals.fromStockUnits === 0;

  function fail(msg: string) {
    setError(msg);
    toast.error(msg);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleSubmit() {
    setError(null);
    if (!customer && !customerName.trim() && !customerCompany.trim() && !customerPhone.trim()) {
      return fail("Pick a customer or enter a walk-in name, company or phone");
    }
    if (!warehouseId) return fail("Pick a warehouse");
    if (lines.length === 0) return fail("Add at least one line");
    const unnamed = lines.find((l) => l.line_type === "free_text" && !l.product_name.trim());
    if (unnamed) return fail("Every part not in the catalogue needs a name");
    const zeroQty = lines.find((l) => !(l.quantity > 0));
    if (zeroQty) return fail(`“${zeroQty.product_name}” needs a quantity`);

    if (makesInvoice && !invoiceDate) return fail("Pick the invoice date");
    if (makesInvoice && dueDate && dueDate < invoiceDate) return fail("The due date can't be before the invoice date");
    if (makesChallan && !challanDate) return fail("Pick the challan date");
    if (nothingInStock) return fail("Nothing here is in stock, so there is nothing to put on the challan");

    const items: SalesOrderLineInput[] = lines.map((l) => {
      const common = {
        quantity: l.quantity,
        unit_price: num(l.unit_price),
        discount_pct: num(l.discount_pct),
        tax_pct: num(l.tax_pct),
        preferred_supplier: l.preferred_supplier || null,
        estimated_unit_cost:
          l.estimated_unit_cost.trim() === "" ? null : num(l.estimated_unit_cost),
        unit: normalizeUnit(l.unit),
        remarks: l.remarks.trim(),
      };
      if (l.line_type === "free_text") {
        return {
          ...common,
          line_type: "free_text" as const,
          product_name: l.product_name.trim(),
          part_number_text: l.part_number_text.trim(),
          description: l.description.trim(),
        };
      }
      return {
        ...common,
        line_type: "catalog" as const,
        product: l.product!,
        qty_from_stock: fromStock(l),
      };
    });

    setSubmitting(true);
    try {
      const so = await djangoAdmin.salesOrders.create({
        customer_id: customer?.id ?? null,
        override_credit_hold: customer && overrideHold ? true : undefined,
        customer_name: customer
          ? customer.customer_type === "company"
            ? customer.primary_contact?.name || customer.name
            : customer.name
          : customerName.trim(),
        customer_company: customer
          ? customer.customer_type === "company"
            ? customer.name
            : ""
          : customerCompany.trim(),
        customer_phone: customer ? customer.primary_contact?.phone || customer.phone : customerPhone.trim(),
        customer_email: customer ? customer.primary_contact?.email || customer.email : customerEmail.trim(),
        warehouse: warehouseId,
        payment_method: paymentMethod || undefined,
        customer_reference: customerReference.trim() || undefined,
        notes,
        internal_notes: internalNotes,
        discount: num(docDiscount),
        tax: num(docTax),
        shipping: num(docShipping),
        issue_invoice: makesInvoice,
        create_challan: makesChallan,
        ...(makesInvoice ? { invoice_date: invoiceDate, due_date: dueDate || undefined } : {}),
        ...(makesChallan ? { challan_date: challanDate } : {}),
        ...(isChallan
          ? {
              challan_only: invoiceChoice === "none",
              deliver_full: !stockOnly,
              challan_delivered_to: deliveredTo.trim() || undefined,
              challan_notes: notes.trim() || undefined,
            }
          : {}),
        items,
      });
      if (!isChallan) {
        toast.success(
          "Sales order created",
          so.invoice_number ? `${so.order_number} · invoice ${so.invoice_number}` : so.order_number,
        );
      } else if (so.invoice_number) {
        toast.success(`Invoice ${so.invoice_number} created`);
      }
      const challanMsg = autoChallanToast(so.auto_challan);
      if (challanMsg) {
        if (challanMsg.tone === "success") toast.success(challanMsg.message);
        else toast.info(challanMsg.message);
      }
      // Over-limit is a warning field on the response, not an error (spec §2).
      const raw = so as unknown as Record<string, unknown>;
      const warn = raw.credit_warning ?? raw.warning ?? raw.warnings;
      if (warn) {
        toast.info("Credit warning", Array.isArray(warn) ? warn.join(" ") : String(warn));
      }
      const challanId = so.auto_challan?.id ?? so.challans[0]?.id;
      if (isChallan) router.push(challanId ? challanHref(challanId) : "/admin/challans");
      else router.push(`/admin/sales-orders/${so.id}`);
    } catch (e) {
      if (isCreditHoldError(e)) setHoldRefused(true);
      const err = e as Error & { fields?: Record<string, string[]> };
      const fieldMsg =
        err.fields && Object.keys(err.fields).length
          ? `${Object.keys(err.fields)[0]}: ${Object.values(err.fields)[0]?.[0] ?? ""}`
          : null;
      const msg = fieldMsg || err.message || (isChallan ? "Couldn't create the challan." : "Couldn't create the sales order.");
      setError(msg);
      toast.error(isChallan ? "Couldn't create challan" : "Couldn't create sales order", msg);
      if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Sales"
        title={isChallan ? "New delivery challan" : "New sales order"}
        description={
          isChallan
            ? "Quantities only, no prices. Search a part, hit ↵ to add it. You can make or link an invoice now or any time later."
            : "Search a part, hit ↵ to add it. Stock on hand is held for this customer; the rest goes to sourcing."
        }
        actions={
          <Link
            href={isChallan ? "/admin/challans" : "/admin/sales-orders"}
            className="inline-flex items-center gap-2 h-9 px-3 rounded-md text-sm border border-[var(--jmn-line)] hover:bg-[#FAFAFA]"
          >
            <ArrowLeft size={14} />
            Back
          </Link>
        }
      />

      {error && (
        <div role="alert" className="mb-4 px-4 py-3 rounded-md bg-rose-50 ring-1 ring-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      {isChallan && (
        <fieldset className="mb-5 bg-white border border-[var(--jmn-line)] rounded-lg p-4">
          <legend className="sr-only">Invoice</legend>
          <p className="text-[10px] tracking-[0.3em] uppercase text-gold mb-3" aria-hidden>
            Invoice
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            {INVOICE_CHOICES.map((c) => (
              <label
                key={c.value}
                className={cn(
                  "flex items-start gap-3 p-3 rounded-md border cursor-pointer transition-colors",
                  invoiceChoice === c.value
                    ? "border-navy bg-navy/5"
                    : "border-[var(--jmn-line)] hover:bg-[#FAFAFA]",
                )}
              >
                <input
                  type="radio"
                  name="invoice-choice"
                  value={c.value}
                  checked={invoiceChoice === c.value}
                  onChange={() => {
                    setInvoiceChoice(c.value);
                    setError(null);
                  }}
                  className="mt-0.5 h-4 w-4 shrink-0"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-navy">{c.label}</span>
                  <span className="block text-[11px] text-ink/55 mt-0.5">{c.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {forExisting ? (
        <ExistingInvoiceChallan />
      ) : (
      <>
      {/* Totals sit beside the lines only on very wide screens: below that the
          lines table needs the full width so the stock split stays visible. */}
      <div className="grid grid-cols-1 2xl:grid-cols-[1fr_360px] gap-6">
        {/* ── Left column ───────────────────────────────────────────── */}
        <div className="space-y-5 min-w-0">
          {/* Document header */}
          <section className="bg-white border border-[var(--jmn-line)] rounded-lg p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3 items-end">
              <div>
                <span className="text-[10px] tracking-[0.18em] uppercase text-ink/55 mb-1 block">
                  Customer
                </span>
                <CustomerPicker
                  value={customer}
                  onChange={(c) => {
                    setCustomer(c);
                    setOverrideHold(false);
                    setHoldRefused(false);
                  }}
                  onCreateNew={(typed) => setQuickCreate(typed)}
                />
              </div>
              {!customer && (
                <div className="flex items-center gap-3 md:pb-2">
                  <button
                    type="button"
                    onClick={() => setQuickCreate("")}
                    className="inline-flex items-center gap-1.5 text-xs text-navy hover:underline"
                  >
                    <Plus size={12} />
                    New customer
                  </button>
                  <span className="text-[10px] tracking-[0.18em] uppercase text-ink/40">or walk-in below</span>
                </div>
              )}
            </div>
            {customer && (
              <CustomerCreditStrip
                customer={customer}
                orderTotal={totals.total}
                overrideHold={overrideHold}
                holdRefused={holdRefused}
                onOverride={setOverrideHold}
              />
            )}
            {!customer && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Field label="Name">
                  <input
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="input"
                    autoComplete="off"
                  />
                </Field>
                <Field label="Company">
                  <input
                    value={customerCompany}
                    onChange={(e) => setCustomerCompany(e.target.value)}
                    className="input"
                    autoComplete="off"
                  />
                </Field>
                <Field label="Phone">
                  <PhoneInput value={customerPhone} onChange={setCustomerPhone} inputClassName="input" aria-label="Phone" />
                </Field>
                <Field label="Email">
                  <input
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    className="input"
                    autoComplete="off"
                  />
                </Field>
              </div>
            )}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-3 border-t border-[var(--jmn-line)]">
              <Field label="Warehouse" required>
                <select
                  value={warehouseId}
                  onChange={(e) => setWarehouseId(e.target.value)}
                  className="input"
                >
                  <option value="">— Choose —</option>
                  {warehouses?.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </Field>
              {!hidePrices && (
              <Field label="Payment method">
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="input"
                >
                  <option value="">— Not yet —</option>
                  {SALES_PAYMENT_METHODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </Field>
              )}
              <Field label="Customer PO / work order no." className={hidePrices ? "col-span-1 md:col-span-3" : "col-span-2"} hint="Printed as PO No on invoice & challan">
                <input
                  value={customerReference}
                  onChange={(e) => setCustomerReference(e.target.value)}
                  maxLength={64}
                  className="input"
                  autoComplete="off"
                  placeholder="e.g. WO-2311"
                />
              </Field>
            </div>
            {isChallan && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <Field label="Challan date" required>
                  <input
                    type="date"
                    value={challanDate}
                    onChange={(e) => setChallanDate(e.target.value)}
                    className="input"
                  />
                </Field>
                {makesInvoice && (
                  <InvoiceDateFields
                    invoiceDate={invoiceDate}
                    dueDate={dueDate}
                    onInvoiceDate={setInvoiceDate}
                    onDueDate={setDueDate}
                  />
                )}
                <Field
                  label="Delivered to"
                  className={makesInvoice ? "col-span-2 md:col-span-1" : "col-span-2 md:col-span-3"}
                >
                  <input
                    value={deliveredTo}
                    onChange={(e) => setDeliveredTo(e.target.value)}
                    maxLength={200}
                    className="input"
                    autoComplete="off"
                    placeholder="Blank = the customer"
                  />
                </Field>
              </div>
            )}
          </section>

          {/* POS search */}
          <section>
            <ProductQuickSearch mode="sale" onPick={addProduct} inputRef={searchInputRef} />
            <div className="mt-2 flex items-center justify-between gap-3 flex-wrap">
              <p className="text-[11px] text-ink/45">
                Tip — scan or type a part number to add. Scanning the same part again bumps its qty.
              </p>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={addFreeText}
                  title="Add a line for a part you don't stock yet"
                  className="inline-flex items-center gap-1.5 text-xs text-navy hover:underline"
                >
                  <FilePlus2 size={12} />
                  Add part not in catalogue
                </button>
                <button
                  type="button"
                  onClick={() => setCreateProductOpen(true)}
                  title="Create a new catalogue product and add it to this order"
                  className="inline-flex items-center gap-1.5 text-xs text-navy hover:underline"
                >
                  <Plus size={12} />
                  Create new product
                </button>
              </div>
            </div>
          </section>

          {/* Lines table */}
          <section className="bg-white border border-[var(--jmn-line)] rounded-lg overflow-hidden">
            <header className="px-4 py-3 border-b border-[var(--jmn-line)] flex items-center justify-between gap-3 flex-wrap">
              <h2 className="text-[10px] tracking-[0.3em] uppercase text-gold">
                Lines{lines.length > 0 ? ` (${lines.length})` : ""}
              </h2>
              {lines.length > 0 && (
                <span className="text-xs text-ink/55 tabular">
                  {totals.units} unit{totals.units === 1 ? "" : "s"}
                  {!isChallan && ` · ${totals.fromStockUnits} from stock · ${totals.toSourceUnits} to source`}
                </span>
              )}
            </header>

            {lines.length === 0 ? (
              <div className="px-6 py-16 text-center">
                <Search size={20} className="mx-auto text-ink/30 mb-2" />
                <p className="text-sm text-ink/55">
                  No lines yet — search a part above, or add a part not in the catalogue.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#FAFAFA] text-[10px] tracking-[0.18em] uppercase text-ink/55">
                    <tr>
                      <th className="text-left font-medium pl-4 pr-2 py-2.5 min-w-[200px]">Item</th>
                      <th className="text-right font-medium px-2 py-2.5 w-[120px] min-w-[120px]">Qty</th>
                      {!hidePrices && (
                        <>
                          <th className="text-right font-medium px-2 py-2.5 min-w-[110px]">Unit price</th>
                          <th className="text-right font-medium px-2 py-2.5 min-w-[64px]">Disc %</th>
                          <th className="text-right font-medium px-2 py-2.5 min-w-[64px]">Tax %</th>
                          <th className="text-right font-medium px-2 py-2.5 min-w-[130px]">Total</th>
                        </>
                      )}
                      <th className="text-left font-medium px-2 py-2.5 min-w-[150px]">{isChallan ? "Stock" : "Stock split"}</th>
                      <th className="px-2 py-2.5 w-[40px]">
                        <span className="sr-only">Remove</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((line) => (
                      <SaleLineRows
                        key={line.key}
                        line={line}
                        suppliers={suppliers}
                        hidePrices={hidePrices}
                        challan={isChallan}
                        stockOnly={stockOnly}
                        onChange={(patch) => setLine(line.key, patch)}
                        onRemove={() => removeLine(line.key)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {(shortfalls.length > 0 || stockOnly) && lines.length > 0 && (
              <div
                className="px-4 py-3 border-t border-amber-200 bg-amber-50 text-amber-900 text-[13px] space-y-2"
                data-testid="stock-warning"
              >
                {shortfalls.length > 0 && !stockOnly && (
                  <div role="status" className="space-y-1">
                    {shortfalls.map((x) => (
                      <p key={x.key} className="flex items-start gap-2">
                        <AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden />
                        <span>
                          <span className="font-medium">{x.name}:</span> System shows {x.available} in stock. The
                          challan will still say {x.quantity} and the stock record is corrected.
                        </span>
                      </p>
                    ))}
                  </div>
                )}
                <label className="flex items-start gap-2.5 cursor-pointer font-medium">
                  <input
                    type="checkbox"
                    checked={stockOnly}
                    onChange={(e) => setStockOnly(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0"
                  />
                  Only put what&apos;s in stock on the challan
                </label>
                {stockOnly && (
                  <p className={nothingInStock ? "text-rose-700" : undefined}>
                    {nothingInStock
                      ? "Nothing here is in stock, so there is nothing to put on the challan."
                      : `${totals.fromStockUnits} of ${totals.units} units go on this challan. The rest waits for a later challan.`}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Notes */}
          <section className="bg-white border border-[var(--jmn-line)] rounded-lg p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
            <Field label="Notes for customer" full>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                className="input"
                placeholder={hidePrices ? "Printed on the challan" : "Printed on the invoice / challan"}
              />
            </Field>
            <Field label="Internal notes (never shown)" full>
              <textarea
                value={internalNotes}
                onChange={(e) => setInternalNotes(e.target.value)}
                rows={2}
                className="input"
              />
            </Field>
          </section>
        </div>

        {/* ── Right column ──────────────────────────────────────────── */}
        <aside className="space-y-4 2xl:sticky 2xl:top-4 self-start">
          {hidePrices ? (
            /* A challan carries quantities only — no prices, totals or payment. */
            <section className="bg-white border border-[var(--jmn-line)] rounded-lg p-5 space-y-3">
              <h2 className="text-[10px] tracking-[0.3em] uppercase text-gold">Delivery challan</h2>
              <div className="space-y-2 text-sm">
                <Row label="Lines" value={String(lines.length)} />
                <Row label="Total units" value={String(totals.units)} />
                <Row
                  label="On this challan"
                  value={String(stockOnly ? totals.fromStockUnits : totals.units)}
                />
              </div>
              <p className="pt-3 border-t border-[var(--jmn-line)] text-[11px] text-ink/55">
                No prices on a challan. Prices are set only if you make an invoice for it later.
              </p>
            </section>
          ) : (
          <>
          <section className="bg-white border border-[var(--jmn-line)] rounded-lg p-5 space-y-2">
            <h2 className="text-[10px] tracking-[0.3em] uppercase text-gold mb-1">Totals</h2>
            <Row label="Subtotal" value={fmtMoney(totals.subtotal, CURRENCY)} />

            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[var(--jmn-line)]">
              <Field label="Discount">
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={docDiscount}
                  onChange={(e) => setDocDiscount(e.target.value)}
                  className="input tabular"
                />
              </Field>
              <Field label="Tax">
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={docTax}
                  onChange={(e) => setDocTax(e.target.value)}
                  className="input tabular"
                />
              </Field>
              <Field label="Shipping">
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={docShipping}
                  onChange={(e) => setDocShipping(e.target.value)}
                  className="input tabular"
                />
              </Field>
            </div>

            <div className="pt-3 border-t border-[var(--jmn-line)] space-y-2">
              <Row label="Discounts" value={`− ${fmtMoney(totals.discounts, CURRENCY)}`} />
              <Row label="Tax" value={fmtMoney(totals.tax, CURRENCY)} />
              <Row label="Shipping" value={fmtMoney(totals.shipping, CURRENCY)} />
            </div>

            <div className="pt-3 border-t border-[var(--jmn-line)] flex items-center justify-between">
              <span className="text-sm font-medium text-navy">Grand total</span>
              <span className="text-xl font-semibold text-navy tabular">
                {fmtMoney(totals.total, CURRENCY)}
              </span>
            </div>

            <div className="pt-3 border-t border-[var(--jmn-line)] space-y-2">
              <Row
                label={
                  <span>
                    Est. cost
                    {!totals.costKnown && (
                      <span className="ml-1 text-[10px] tracking-[0.14em] uppercase text-amber-700">
                        partial
                      </span>
                    )}
                  </span>
                }
                value={fmtMoney(totals.cost, CURRENCY)}
              />
              <Row
                label="Est. margin"
                value={
                  <span
                    className={cn(
                      totals.margin < 0 ? "text-rose-700" : "text-emerald-700",
                      "font-medium",
                    )}
                  >
                    {fmtMoney(totals.margin, CURRENCY)}
                    {totals.marginPct !== null && (
                      <span className="text-ink/55 font-normal"> · {totals.marginPct.toFixed(1)}%</span>
                    )}
                  </span>
                }
              />
            </div>
          </section>

          {!isChallan && (
          <section className="bg-white border border-[var(--jmn-line)] rounded-lg p-4">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={issueInvoice}
                onChange={(e) => setIssueInvoice(e.target.checked)}
                className="mt-0.5 h-4 w-4"
              />
              <span>
                <span className="block text-sm font-medium text-navy">Issue invoice now</span>
                <span className="block text-[11px] text-ink/55 mt-0.5">
                  Assigns the invoice number. Quantities, prices and the customer are locked after
                  that; supplier and cost can still be filled in.
                </span>
              </span>
            </label>
            {issueInvoice && (
              <div className="mt-3 pl-7 grid grid-cols-2 gap-3">
                <InvoiceDateFields
                  invoiceDate={invoiceDate}
                  dueDate={dueDate}
                  onInvoiceDate={setInvoiceDate}
                  onDueDate={setDueDate}
                />
              </div>
            )}
            <label className="mt-3 pt-3 border-t border-[var(--jmn-line)] flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={createChallan}
                onChange={(e) => setCreateChallan(e.target.checked)}
                className="mt-0.5 h-4 w-4"
              />
              <span>
                <span className="block text-sm font-medium text-navy">Create delivery challan now</span>
                <span className="block text-[11px] text-ink/55 mt-0.5">
                  {createChallan
                    ? "Delivers everything in stock right away. Anything not in stock goes on a later challan when it arrives."
                    : "Off: stock is held for this order. You can make a challan, or link one, later."}
                </span>
              </span>
            </label>
            {createChallan && (
              <div className="mt-3 pl-7">
                <Field label="Challan date">
                  <input
                    type="date"
                    value={challanDate}
                    onChange={(e) => setChallanDate(e.target.value)}
                    className="input"
                  />
                </Field>
              </div>
            )}
          </section>
          )}
          </>
          )}

          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting || lines.length === 0 || nothingInStock}
            className="w-full h-12 rounded-md font-medium hover:opacity-90 disabled:opacity-40 inline-flex items-center justify-center gap-2 text-base transition-colors bg-navy text-cream"
          >
            {submitting && <Loader2 size={14} className="animate-spin" />}
            {!isChallan ? "Create sales order" : invoiceChoice === "new" ? "Create challan & invoice" : "Create challan"}
          </button>
          {!isChallan && (
          <p className="text-[11px] text-ink/55 text-center px-2">
            {totals.fromStockUnits} unit{totals.fromStockUnits === 1 ? "" : "s"} will be{" "}
            {createChallan ? "delivered on a challan" : "held from stock"} now;{" "}
            {totals.toSourceUnits} go to the sourcing queue.
          </p>
          )}
        </aside>
      </div>
      </>
      )}

      {quickCreate !== null && (
        <QuickCreateCustomerDialog
          initialName={quickCreate}
          onClose={() => setQuickCreate(null)}
          onCreated={(c) => {
            setQuickCreate(null);
            setCustomer(c);
            toast.success("Customer created", `${c.customer_number} · ${c.name}`);
          }}
        />
      )}

      {createProductOpen && (
        <CreateProductModal
          categories={productOptions.categories}
          brands={productOptions.brands}
          collections={productOptions.collections}
          defaultCurrency={CURRENCY}
          draftKey="so:new:product:create"
          successTitle={isChallan ? "Added to challan" : "Added to order"}
          successMessage={(name) => `“${name}” is now on this ${isChallan ? "challan" : "sales order"}.`}
          onClose={() => setCreateProductOpen(false)}
          onCreated={(p) => {
            setCreateProductOpen(false);
            addProduct(p);
          }}
        />
      )}

      <DocStyles />
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// One line = main row + optional collapsible "Sourcing" row
// ─────────────────────────────────────────────────────────────────────────────

function InvoiceDateFields({
  invoiceDate,
  dueDate,
  onInvoiceDate,
  onDueDate,
}: {
  invoiceDate: string;
  dueDate: string;
  onInvoiceDate: (v: string) => void;
  onDueDate: (v: string) => void;
}) {
  return (
    <>
      <Field label="Invoice date" required hint="Can be a future date">
        <input
          type="date"
          value={invoiceDate}
          onChange={(e) => onInvoiceDate(e.target.value)}
          className="input"
        />
      </Field>
      <Field label="Due date" hint="Blank = customer terms">
        <input
          type="date"
          value={dueDate}
          min={invoiceDate || undefined}
          onChange={(e) => onDueDate(e.target.value)}
          className="input"
        />
      </Field>
    </>
  );
}

function SaleLineRows({
  line,
  suppliers,
  hidePrices = false,
  challan = false,
  stockOnly = false,
  onChange,
  onRemove,
}: {
  line: DraftLine;
  suppliers: SupplierShape[];
  hidePrices?: boolean;
  /** Challan form: goods leave now, so no stock split and no sourcing plan. */
  challan?: boolean;
  stockOnly?: boolean;
  onChange: (patch: Partial<DraftLine>) => void;
  onRemove: () => void;
}) {
  const m = lineMaths(line);
  const isFree = line.line_type === "free_text";
  const netUnit = num(line.unit_price) * (1 - num(line.discount_pct) / 100);
  const estCost = line.estimated_unit_cost.trim() === "" ? null : num(line.estimated_unit_cost);
  const lineMargin = estCost === null ? null : marginPct(netUnit, estCost);
  const label = line.product_name || "line";
  const maxFromStock = Math.max(0, Math.min(line.quantity, line.available));
  const sourcingId = `sourcing-${line.key}`;

  return (
    <>
      <tr className="border-t border-[var(--jmn-line)] hover:bg-[#FAFAFA] transition-colors">
        {/* Item */}
        <td className="pl-4 pr-2 py-2 align-top">
          <div className="flex items-start gap-2.5 min-w-0">
            {line.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={line.image}
                alt=""
                className="w-9 h-9 rounded object-cover bg-[#F4F5F7] shrink-0 mt-0.5"
              />
            ) : (
              <div
                className={cn(
                  "w-9 h-9 rounded shrink-0 mt-0.5 grid place-items-center text-[9px] tracking-[0.1em] uppercase",
                  isFree ? "bg-amber-50 text-amber-700 ring-1 ring-amber-200" : "bg-[#F4F5F7]",
                )}
                aria-hidden
              >
                {isFree ? "New" : ""}
              </div>
            )}
            <div className="min-w-0 flex-1">
              {isFree ? (
                <>
                  <input
                    id={`ft-name-${line.key}`}
                    value={line.product_name}
                    onChange={(e) => onChange({ product_name: e.target.value })}
                    placeholder="Part name (not in catalogue)"
                    aria-label="Part name"
                    className="cell-input !text-left !pl-1"
                  />
                  <div className="flex gap-1">
                    <input
                      value={line.part_number_text}
                      onChange={(e) => onChange({ part_number_text: e.target.value })}
                      placeholder="Part no."
                      aria-label="Part number"
                      className="cell-input !text-left !pl-1 !h-6 !text-[11px] max-w-[120px]"
                    />
                    <input
                      value={line.description}
                      onChange={(e) => onChange({ description: e.target.value })}
                      placeholder="Description"
                      aria-label="Description"
                      className="cell-input !text-left !pl-1 !h-6 !text-[11px]"
                    />
                  </div>
                </>
              ) : (
                <>
                  <p className="font-medium text-navy text-sm truncate leading-tight">
                    {line.product_name}
                  </p>
                  <p className="text-[11px] text-ink/45 tabular truncate leading-tight">
                    {productIdentLine({ part_number: line.part_number, sku: line.sku, origin_country: line.origin_country })}
                  </p>
                </>
              )}
              <button
                type="button"
                onClick={() => onChange({ sourcingOpen: !line.sourcingOpen })}
                aria-expanded={line.sourcingOpen}
                aria-controls={sourcingId}
                className="mt-1 inline-flex items-center gap-1 text-[10px] tracking-[0.14em] uppercase text-ink/55 hover:text-navy"
              >
                {line.sourcingOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                {challan ? "Unit · remarks" : "Sourcing · unit"}
                {(line.preferred_supplier || estCost !== null || line.remarks.trim() !== "" || line.unit !== DEFAULT_UNIT) && (
                  <span className="h-1.5 w-1.5 rounded-full bg-navy" aria-label="(filled)" />
                )}
              </button>
            </div>
          </div>
        </td>

        {/* Qty */}
        <td className="px-2 py-2 align-top">
          <QtyStepper
            value={line.quantity}
            label={`Quantity for ${label}`}
            onChange={(v) => onChange({ quantity: v })}
          />
        </td>

        {!hidePrices && (
        <>
        {/* Unit price */}
        <td className="px-2 py-2 align-top">
          <input
            type="number"
            min={0}
            step="0.01"
            value={line.unit_price}
            aria-label={`Unit price for ${label}`}
            onChange={(e) => onChange({ unit_price: e.target.value })}
            onFocus={(e) => e.currentTarget.select()}
            className="cell-input"
          />
        </td>

        {/* Disc % */}
        <td className="px-2 py-2 align-top">
          <input
            type="number"
            min={0}
            max={100}
            step="0.01"
            value={line.discount_pct}
            aria-label={`Discount % for ${label}`}
            onChange={(e) => onChange({ discount_pct: e.target.value })}
            onFocus={(e) => e.currentTarget.select()}
            className="cell-input"
          />
        </td>

        {/* Tax % */}
        <td className="px-2 py-2 align-top">
          <input
            type="number"
            min={0}
            max={100}
            step="0.01"
            value={line.tax_pct}
            aria-label={`Tax % for ${label}`}
            onChange={(e) => onChange({ tax_pct: e.target.value })}
            onFocus={(e) => e.currentTarget.select()}
            className="cell-input"
          />
        </td>

        {/* Total */}
        <td className="px-2 py-2 align-top text-right tabular font-medium text-navy whitespace-nowrap leading-8">
          {fmtMoney(m.total, CURRENCY)}
        </td>
        </>
        )}

        {/* Stock split */}
        <td className="px-2 py-2 align-top">
          {challan ? (
            <div className="text-[12px] leading-tight pt-1.5">
              <p className={cn("tabular", m.sourceQty > 0 ? "text-amber-800" : "text-ink/60")}>
                {isFree ? "Not in catalogue" : `${line.available} in stock`}
              </p>
              {stockOnly && m.sourceQty > 0 && (
                <p className="mt-0.5 text-[11px] text-ink/55 tabular">{m.stockQty} on this challan</p>
              )}
            </div>
          ) : isFree ? (
            <div className="text-[12px] leading-tight pt-1.5">
              <p className="text-amber-800">
                To source <span className="font-semibold tabular">{m.sourceQty}</span>
              </p>
              <p className="text-[10px] text-ink/45 mt-0.5">Not in catalogue</p>
            </div>
          ) : (
            <div className="text-[12px] leading-tight">
              <div className="flex items-center gap-1.5">
                <label className="text-ink/60 whitespace-nowrap" htmlFor={`fs-${line.key}`}>
                  From stock
                </label>
                <input
                  id={`fs-${line.key}`}
                  type="number"
                  min={0}
                  max={maxFromStock}
                  value={m.stockQty}
                  onChange={(e) => {
                    const n = Math.max(0, Math.min(maxFromStock, Math.floor(Number(e.target.value) || 0)));
                    onChange({ fromStockManual: n >= maxFromStock ? null : n });
                  }}
                  onFocus={(e) => e.currentTarget.select()}
                  className="cell-input !w-14 !h-7 !px-1 !text-center font-semibold text-emerald-700"
                />
              </div>
              <p className="mt-1 whitespace-nowrap">
                <span className={m.sourceQty > 0 ? "text-amber-800" : "text-ink/45"}>
                  To source <span className="font-semibold tabular">{m.sourceQty}</span>
                </span>
              </p>
              <p className="text-[10px] text-ink/45 mt-0.5 tabular whitespace-nowrap">
                {line.available} available
                {line.fromStockManual != null && (
                  <button
                    type="button"
                    onClick={() => onChange({ fromStockManual: null })}
                    className="ml-2 text-navy hover:underline"
                  >
                    reset
                  </button>
                )}
              </p>
            </div>
          )}
        </td>

        {/* Remove */}
        <td className="px-2 py-2 align-top text-right">
          <button
            type="button"
            onClick={onRemove}
            className="h-7 w-7 inline-grid place-items-center rounded text-ink/45 hover:text-rose-700 hover:bg-rose-50 transition-colors"
            aria-label={`Remove ${label}`}
          >
            <Trash2 size={13} />
          </button>
        </td>
      </tr>

      {line.sourcingOpen && (
        <tr id={sourcingId} className="bg-[#FAFAFA]">
          <td colSpan={hidePrices ? 4 : 8} className="pl-4 sm:pl-16 pr-4 pb-3 pt-1">
            <div className="flex flex-wrap items-end gap-3">
              {!challan && (
              <Field label="Preferred supplier" className="w-[240px] max-w-full">
                <select
                  value={line.preferred_supplier}
                  onChange={(e) => onChange({ preferred_supplier: e.target.value })}
                  className="input !h-8"
                >
                  <option value="">— Unknown yet —</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
              )}
              {!hidePrices && (
              <Field label="Est. unit cost" className="w-[140px]">
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={line.estimated_unit_cost}
                  placeholder={line.stockCost || "0.00"}
                  onChange={(e) => onChange({ estimated_unit_cost: e.target.value })}
                  className="input !h-8 tabular"
                />
              </Field>
              )}
              <Field label="Unit" className="w-[110px]">
                <UnitInput
                  value={line.unit}
                  onChange={(u) => onChange({ unit: u })}
                  className="input !h-8"
                />
              </Field>
              <Field label="Remarks" className="w-[240px] max-w-full">
                <input
                  value={line.remarks}
                  onChange={(e) => onChange({ remarks: e.target.value })}
                  maxLength={200}
                  placeholder="Challan remarks"
                  className="input !h-8"
                />
              </Field>
              {!hidePrices && (
              <div className="pb-1.5 text-[12px]">
                <span className="text-[10px] tracking-[0.18em] uppercase text-ink/55 mr-2">Margin</span>
                {lineMargin === null ? (
                  <span className="text-ink/40">—</span>
                ) : (
                  <span
                    className={cn(
                      "font-semibold tabular",
                      lineMargin < 0 ? "text-rose-700" : "text-emerald-700",
                    )}
                  >
                    {lineMargin.toFixed(1)}%
                  </span>
                )}
                {lineMargin !== null && lineMargin < 0 && (
                  <span className="ml-2 text-[10px] tracking-[0.14em] uppercase text-rose-700">
                    Cost above price
                  </span>
                )}
              </div>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Picked customer: balance / credit limit / hold
// ─────────────────────────────────────────────────────────────────────────────

function CustomerCreditStrip({
  customer,
  orderTotal,
  overrideHold,
  holdRefused,
  onOverride,
}: {
  customer: CustomerListRow;
  orderTotal: number;
  overrideHold: boolean;
  holdRefused: boolean;
  onOverride: (v: boolean) => void;
}) {
  const balance = toNum(customer.balance);
  const overdue = toNum(customer.overdue_amount);
  const limit = customer.credit_limit === null ? null : toNum(customer.credit_limit);
  const after = balance + orderTotal;
  const overLimit = limit !== null && after > limit;
  const onHold = customer.status !== "active";

  return (
    <div className="space-y-2">
      <dl className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[12px]">
        <div className="flex items-center gap-2">
          <TypeBadge type={customer.customer_type} />
          {onHold && <CustomerStatusBadge status={customer.status} />}
          <Link href={`/admin/customers/${customer.id}`} target="_blank" className="text-navy hover:underline">
            Open customer
          </Link>
        </div>
        <div className="flex items-baseline gap-1.5">
          <dt className="text-ink/50">Balance</dt>
          <dd className={cn("tabular", balance > 0 ? "text-navy" : "text-ink/55")}>{formatTaka(balance)}</dd>
        </div>
        {overdue > 0 && (
          <div className="flex items-baseline gap-1.5">
            <dt className="text-ink/50">Overdue</dt>
            <dd className="tabular text-rose-700">{formatTaka(overdue)}</dd>
          </div>
        )}
        <div className="flex items-baseline gap-1.5">
          <dt className="text-ink/50">Credit limit</dt>
          <dd className="tabular text-ink/80">{limit === null ? "No limit" : formatTaka(limit)}</dd>
        </div>
        <div className="flex items-baseline gap-1.5">
          <dt className="text-ink/50">Terms</dt>
          <dd className="tabular text-ink/80">{customer.payment_terms_days} days</dd>
        </div>
      </dl>
      {onHold && (
        <div
          role="alert"
          className={cn(
            "px-3 py-2 rounded-md ring-1 text-[13px] flex flex-wrap items-center gap-x-4 gap-y-2",
            customer.status === "blocked" ? "bg-rose-50 ring-rose-200 text-rose-900" : "bg-amber-50 ring-amber-200 text-amber-900",
          )}
        >
          <span className="flex items-center gap-2">
            <Ban size={14} aria-hidden />
            {customer.status === "blocked" ? "Customer is blocked." : "Customer is on credit hold."} The order will be
            refused unless an admin overrides.
          </span>
          <label className="inline-flex items-center gap-2 font-medium">
            <input type="checkbox" checked={overrideHold} onChange={(e) => onOverride(e.target.checked)} />
            Override hold (admin)
          </label>
          {holdRefused && !overrideHold && <span className="text-[12px]">Refused by the server — tick override to book anyway.</span>}
        </div>
      )}
      {!onHold && (overLimit || overdue > 0) && (
        <p className="px-3 py-2 rounded-md ring-1 ring-amber-200 bg-amber-50 text-amber-900 text-[13px] flex items-center gap-2">
          <AlertTriangle size={14} aria-hidden />
          {overLimit
            ? `This order takes the balance to ${formatTaka(after)}, over the ${formatTaka(limit ?? 0)} credit limit.`
            : `${formatTaka(overdue)} is overdue — consider collecting before delivering.`}
        </p>
      )}
    </div>
  );
}
