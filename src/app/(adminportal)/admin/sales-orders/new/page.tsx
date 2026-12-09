"use client";

/**
 * POS-style Sales Order builder: same shape as the purchase-order builder.
 *
 *   1. Header strip: customer (account search or walk-in name / company /
 *      phone), warehouse, payment method.
 *   2. Product search (sale mode: price + available qty). Enter or click
 *      drops a line; the same part again bumps its qty. "Add part not in
 *      catalogue" adds a free-text line.
 *   3. Lines grid: qty stepper, unit price, disc %, tax %, total, and the
 *      stock split ("From stock N / To source M", auto = min(qty, available),
 *      the operator can lower "from stock"). Each line has an optional
 *      collapsible "Sourcing" row: preferred supplier + est. unit cost → live
 *      margin.
 *   4. Sticky totals aside with est. cost / margin and "Issue invoice now".
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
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
  type AdminUserShape,
  type SalesOrderLineInput,
  type SupplierShape,
} from "@/lib/django-admin";
import { useToast } from "@/context/FeedbackContext";
import PageHeader from "@/components/admin/PageHeader";
import { type SelectOption } from "@/lib/admin/product-form";
import {
  CreateProductModal,
  CustomerSearch,
  DocStyles,
  Field,
  ProductQuickSearch,
  QtyStepper,
  Row,
  fmtMoney,
  loadProductFormOptions,
} from "@/components/admin/doc";
import { SALES_PAYMENT_METHODS } from "@/components/admin/sales/SalesBits";
import { cn } from "@/lib/utils";
import {
  normalizeAdminProduct,
  productIdentLine,
  type AdminProductRow,
} from "@/lib/admin/products";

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
    sourcingOpen: true,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────────────────────────────────────

export default function NewSalesOrderPage() {
  const router = useRouter();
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

  // Customer: account OR walk-in snapshot.
  const [account, setAccount] = useState<AdminUserShape | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [customerCompany, setCustomerCompany] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");

  const [warehouseId, setWarehouseId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [notes, setNotes] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [docDiscount, setDocDiscount] = useState("0");
  const [docTax, setDocTax] = useState("0");
  const [docShipping, setDocShipping] = useState("0");
  const [issueInvoice, setIssueInvoice] = useState(true);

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

  function fail(msg: string) {
    setError(msg);
    toast.error(msg);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleSubmit() {
    setError(null);
    if (!account && !customerName.trim() && !customerCompany.trim() && !customerPhone.trim()) {
      return fail("Pick a customer account or enter a name, company or phone");
    }
    if (!warehouseId) return fail("Pick a warehouse");
    if (lines.length === 0) return fail("Add at least one line");
    const unnamed = lines.find((l) => l.line_type === "free_text" && !l.product_name.trim());
    if (unnamed) return fail("Every part not in the catalogue needs a name");
    const zeroQty = lines.find((l) => !(l.quantity > 0));
    if (zeroQty) return fail(`“${zeroQty.product_name}” needs a quantity`);

    const items: SalesOrderLineInput[] = lines.map((l) => {
      const common = {
        quantity: l.quantity,
        unit_price: num(l.unit_price),
        discount_pct: num(l.discount_pct),
        tax_pct: num(l.tax_pct),
        preferred_supplier: l.preferred_supplier || null,
        estimated_unit_cost:
          l.estimated_unit_cost.trim() === "" ? null : num(l.estimated_unit_cost),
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
        customer: account?.id ?? null,
        customer_name: account ? account.full_name || account.email : customerName.trim(),
        customer_company: customerCompany.trim(),
        customer_phone: account ? account.phone_number ?? "" : customerPhone.trim(),
        customer_email: account ? account.email : customerEmail.trim(),
        warehouse: warehouseId,
        payment_method: paymentMethod || undefined,
        notes,
        internal_notes: internalNotes,
        discount: num(docDiscount),
        tax: num(docTax),
        shipping: num(docShipping),
        issue_invoice: issueInvoice,
        items,
      });
      toast.success(
        "Sales order created",
        so.invoice_number ? `${so.order_number} · invoice ${so.invoice_number}` : so.order_number,
      );
      router.push(`/admin/sales-orders/${so.id}`);
    } catch (e) {
      const err = e as Error & { fields?: Record<string, string[]> };
      const fieldMsg =
        err.fields && Object.keys(err.fields).length
          ? `${Object.keys(err.fields)[0]}: ${Object.values(err.fields)[0]?.[0] ?? ""}`
          : null;
      const msg = fieldMsg || err.message || "Couldn't create the sales order.";
      setError(msg);
      toast.error("Couldn't create sales order", msg);
      if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Sales"
        title="New sales order"
        description="Search a part, hit ↵ to add it. Stock on hand is held for this customer; the rest goes to sourcing."
        actions={
          <Link
            href="/admin/sales-orders"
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
                  Customer account
                </span>
                <CustomerSearch value={account} onChange={setAccount} />
              </div>
              {!account && (
                <p className="text-[10px] tracking-[0.18em] uppercase text-ink/40 md:pb-2.5">
                  or walk-in below
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {!account && (
                <Field label="Name">
                  <input
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="input"
                    autoComplete="off"
                  />
                </Field>
              )}
              <Field label="Company">
                <input
                  value={customerCompany}
                  onChange={(e) => setCustomerCompany(e.target.value)}
                  className="input"
                  autoComplete="off"
                />
              </Field>
              {!account && (
                <>
                  <Field label="Phone">
                    <input
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      className="input tabular"
                      autoComplete="off"
                    />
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
                </>
              )}
            </div>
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
            </div>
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
                  {totals.units} unit{totals.units === 1 ? "" : "s"} · {totals.fromStockUnits} from
                  stock · {totals.toSourceUnits} to source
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
                      <th className="text-right font-medium px-2 py-2.5 min-w-[110px]">Unit price</th>
                      <th className="text-right font-medium px-2 py-2.5 min-w-[64px]">Disc %</th>
                      <th className="text-right font-medium px-2 py-2.5 min-w-[64px]">Tax %</th>
                      <th className="text-right font-medium px-2 py-2.5 min-w-[130px]">Total</th>
                      <th className="text-left font-medium px-2 py-2.5 min-w-[150px]">Stock split</th>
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
                        onChange={(patch) => setLine(line.key, patch)}
                        onRemove={() => removeLine(line.key)}
                      />
                    ))}
                  </tbody>
                </table>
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
                placeholder="Printed on the invoice / challan"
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
          </section>

          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting || lines.length === 0}
            className="w-full h-12 rounded-md font-medium hover:opacity-90 disabled:opacity-40 inline-flex items-center justify-center gap-2 text-base transition-colors bg-navy text-cream"
          >
            {submitting && <Loader2 size={14} className="animate-spin" />}
            Create sales order
          </button>
          <p className="text-[11px] text-ink/55 text-center px-2">
            {totals.fromStockUnits} unit{totals.fromStockUnits === 1 ? "" : "s"} will be held from
            stock now; {totals.toSourceUnits} go to the sourcing queue.
          </p>
        </aside>
      </div>

      {createProductOpen && (
        <CreateProductModal
          categories={productOptions.categories}
          brands={productOptions.brands}
          collections={productOptions.collections}
          defaultCurrency={CURRENCY}
          draftKey="so:new:product:create"
          successTitle="Added to order"
          successMessage={(name) => `“${name}” is now on this sales order.`}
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

function SaleLineRows({
  line,
  suppliers,
  onChange,
  onRemove,
}: {
  line: DraftLine;
  suppliers: SupplierShape[];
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
                    {productIdentLine({ part_number: line.part_number, sku: line.sku })}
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
                Sourcing
                {(line.preferred_supplier || estCost !== null) && (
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

        {/* Stock split */}
        <td className="px-2 py-2 align-top">
          {isFree ? (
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
          <td colSpan={8} className="pl-16 pr-4 pb-3 pt-1">
            <div className="flex flex-wrap items-end gap-3">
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
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
