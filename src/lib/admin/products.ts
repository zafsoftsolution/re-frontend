/**
 * Admin product rows, normalised at the API boundary.
 *
 * Rakib Enterprise sells garment-machine spare parts. The rebuilt API no
 * longer sends the fashion-era `colors` / `sizes` arrays, `images` can be
 * missing, and `price` is null for quote-only parts when the caller is not
 * staff. Every admin screen that lists products (purchase orders, POS
 * orders, …) goes through `normalizeAdminProduct` so pages never index into
 * an undefined array.
 */

export interface VariantColor {
  name: string;
  hex?: string;
}

export interface VariantSize {
  label: string;
}

export interface AdminProductRow {
  id: string;
  name: string;
  sku: string;
  slug: string;
  part_number: string;
  alt_part_numbers: string[];
  /** Null for quote-only parts shown to non-staff; admin normally gets a number. */
  price: number | string | null;
  cost_price?: number | string | null;
  currency: string;
  images: string[];
  /** Legacy apparel variants — always arrays (empty for spare parts). */
  colors: VariantColor[];
  sizes: VariantSize[];
  status?: string;
  /** ISO-2 country of origin ("" = not set). */
  origin_country: string;
  quality_grade?: string;
  /** Unit of measure ("PCS" default) — default for new invoice lines. */
  unit: string;
  total_stock: number;
  available_qty: number;
  availability?: string;
}

function strArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x !== "") : [];
}

function objArray<T>(v: unknown, key: string): T[] {
  return Array.isArray(v)
    ? (v.filter((x) => x && typeof x === "object" && typeof (x as Record<string, unknown>)[key] === "string") as T[])
    : [];
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function normalizeAdminProduct(raw: unknown): AdminProductRow {
  const p = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const price = p.price;
  return {
    ...(p as object),
    id: String(p.id ?? ""),
    name: String(p.name ?? ""),
    sku: String(p.sku ?? ""),
    slug: String(p.slug ?? ""),
    part_number: typeof p.part_number === "string" ? p.part_number : "",
    alt_part_numbers: strArray(p.alt_part_numbers),
    price: price === undefined || price === "" ? null : (price as number | string | null),
    cost_price: (p.cost_price as number | string | null | undefined) ?? null,
    currency: typeof p.currency === "string" && p.currency ? p.currency : "BDT",
    images: strArray(p.images),
    origin_country: typeof p.origin_country === "string" ? p.origin_country.toUpperCase() : "",
    unit: typeof p.unit === "string" && p.unit.trim() ? p.unit.trim().toUpperCase() : "PCS",
    colors: objArray<VariantColor>(p.colors, "name"),
    sizes: objArray<VariantSize>(p.sizes, "label"),
    total_stock: num(p.total_stock),
    available_qty: num(p.available_qty ?? p.total_stock),
  } as AdminProductRow;
}

/** True when the product has colour/size variants worth a picker. */
export function hasVariants(p: Pick<AdminProductRow, "colors" | "sizes">): boolean {
  return p.colors.length > 0 || p.sizes.length > 0;
}

/** Default (color, size) for a new line: first variant, or "" for parts —
 *  the backend keys variant-less stock rows with color="" / size="". */
export function defaultVariant(p: Pick<AdminProductRow, "colors" | "sizes">): { color: string; size: string } {
  return { color: p.colors[0]?.name ?? "", size: p.sizes[0]?.label ?? "" };
}

/** "B1101-012-000 · SKU-1 · TW" / "SKU-1" — the identifier line in pickers.
 *  The trailing code is the country of origin, when known. */
export function productIdentLine(
  p: Pick<AdminProductRow, "part_number" | "sku"> & { origin_country?: string | null },
): string {
  const base = p.part_number && p.part_number !== p.sku ? `${p.part_number} · ${p.sku}` : p.sku;
  const origin = (p.origin_country ?? "").toUpperCase();
  return origin ? (base ? `${base} · ${origin}` : origin) : base;
}

/** Unit cost to pre-fill on a purchase line: cost price, else sale price, else 0. */
export function defaultUnitCost(p: Pick<AdminProductRow, "cost_price" | "price">): string {
  const pick = [p.cost_price, p.price].find(
    (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v)),
  );
  return String(pick ?? 0);
}

/** "Navy · M" for legacy apparel rows, "" for spare parts (no variants). */
export function variantLabel(color?: string | null, size?: string | null): string {
  return [color, size].filter((v) => !!v && String(v).trim()).join(" · ");
}
