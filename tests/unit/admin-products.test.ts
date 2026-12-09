import { describe, expect, it } from "vitest";
import {
  defaultUnitCost,
  defaultVariant,
  hasVariants,
  normalizeAdminProduct,
  productIdentLine,
  variantLabel,
} from "@/lib/admin/products";

// Shape the rebuilt /api/site/products/ list actually returns for a part:
// no `colors` / `sizes`, quote-only price may be null.
const apiPart = {
  id: "a1",
  sku: "RE-NP-8700",
  part_number: "B1109-012-000",
  alt_part_numbers: ["NP-8700"],
  name: "Needle Plate for JUKI DDL-8700",
  slug: "needle-plate",
  price: "450.00",
  cost_price: "300.00",
  currency: "BDT",
  images: [],
  total_stock: 7,
  available_qty: 5,
  availability: "in_stock",
};

describe("normalizeAdminProduct", () => {
  it("always yields variant arrays for spare parts (the PO search crash)", () => {
    const p = normalizeAdminProduct(apiPart);
    expect(p.colors).toEqual([]);
    expect(p.sizes).toEqual([]);
    expect(p.images).toEqual([]);
    expect(() => p.colors.length + p.sizes.length).not.toThrow();
    expect(hasVariants(p)).toBe(false);
    expect(p.available_qty).toBe(5);
    expect(p.part_number).toBe("B1109-012-000");
  });

  it("tolerates nulls / garbage and keeps a null quote price", () => {
    const p = normalizeAdminProduct({ id: 1, name: null, price: null, images: null, colors: "x", sizes: [null, { label: "M" }] });
    expect(p.id).toBe("1");
    expect(p.name).toBe("");
    expect(p.price).toBeNull();
    expect(p.images).toEqual([]);
    expect(p.colors).toEqual([]);
    expect(p.sizes).toEqual([{ label: "M" }]);
    expect(p.currency).toBe("BDT");
    expect(p.total_stock).toBe(0);
    expect(normalizeAdminProduct(undefined).colors).toEqual([]);
  });

  it("keeps legacy apparel variants usable", () => {
    const p = normalizeAdminProduct({ ...apiPart, colors: [{ name: "Navy", hex: "#000" }], sizes: [{ label: "M" }] });
    expect(hasVariants(p)).toBe(true);
    expect(defaultVariant(p)).toEqual({ color: "Navy", size: "M" });
  });
});

describe("purchase-line helpers", () => {
  it("defaults variant-less lines to color '' / size '' (stock row key)", () => {
    expect(defaultVariant(normalizeAdminProduct(apiPart))).toEqual({ color: "", size: "" });
  });

  it("pre-fills unit cost from cost price, then price, then 0", () => {
    expect(defaultUnitCost({ cost_price: "300.00", price: "450.00" })).toBe("300.00");
    expect(defaultUnitCost({ cost_price: null, price: "450.00" })).toBe("450.00");
    expect(defaultUnitCost({ cost_price: null, price: null })).toBe("0");
    expect(defaultUnitCost({ cost_price: "", price: "abc" })).toBe("0");
  });

  it("shows the part number next to the SKU", () => {
    expect(productIdentLine({ part_number: "B1109-012-000", sku: "RE-NP-8700" })).toBe("B1109-012-000 · RE-NP-8700");
    expect(productIdentLine({ part_number: "", sku: "RE-NP-8700" })).toBe("RE-NP-8700");
    expect(productIdentLine({ part_number: "X1", sku: "X1" })).toBe("X1");
  });

  it("variantLabel is empty for parts and never renders dangling separators", () => {
    expect(variantLabel("", "")).toBe("");
    expect(variantLabel(null, undefined)).toBe("");
    expect(variantLabel("Navy", "")).toBe("Navy");
    expect(variantLabel("Navy", "M")).toBe("Navy · M");
  });
});
