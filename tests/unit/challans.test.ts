import { describe, expect, it } from "vitest";
import {
  autoChallanToast,
  challanAnchorId,
  challanInvoiceLabel,
  challanItemsSummary,
  challanListQuery,
  challanOrderHref,
  challanPdfPath,
  challanUnits,
  heldUnits,
  isInvoiced,
  postedChallans,
} from "@/lib/challans";

describe("autoChallanToast", () => {
  it("is null when no challan was requested", () => {
    expect(autoChallanToast(undefined)).toBeNull();
    expect(autoChallanToast(null)).toBeNull();
    expect(
      autoChallanToast({ requested: false, created: false, id: null, number: null, units: 0, pending_units: 0 }),
    ).toBeNull();
  });

  it("reports a created challan, with pending units", () => {
    expect(
      autoChallanToast({
        requested: true,
        created: true,
        id: "c1",
        number: "DC-26-000007",
        units: 80,
        pending_units: 20,
      }),
    ).toEqual({
      tone: "success",
      message: "Challan DC-26-000007 created — 80 unit(s) delivered · 20 still to deliver",
    });
  });

  it("omits the pending part when everything was delivered", () => {
    expect(
      autoChallanToast({ requested: true, created: true, id: "c1", number: "DC-1", units: 5, pending_units: 0 })
        ?.message,
    ).toBe("Challan DC-1 created — 5 unit(s) delivered");
  });

  it("explains when nothing was in stock", () => {
    expect(
      autoChallanToast({ requested: true, created: false, id: null, number: null, units: 0, pending_units: 9 }),
    ).toEqual({ tone: "info", message: "No challan yet — nothing in stock to deliver" });
  });
});

describe("challan maths", () => {
  it("uses the server's units, else sums the items", () => {
    expect(challanUnits({ units: 7, items: [] })).toBe(7);
    expect(
      challanUnits({
        items: [
          { order_item: "a", product_name: "A", quantity: 3 },
          { order_item: "b", product_name: "B", quantity: 4 },
        ],
      }),
    ).toBe(7);
  });

  it("sums held units and ignores negatives", () => {
    expect(heldUnits([{ qty_held: 80 }, { qty_held: 0 }, { qty_held: -2 }, { qty_held: 5 }])).toBe(85);
    expect(heldUnits([])).toBe(0);
  });

  it("keeps only posted challans", () => {
    const list = [
      { id: "1", status: "posted" as const },
      { id: "2", status: "cancelled" as const },
      { id: "3", status: "draft" as const },
      { id: "4", status: "posted" as const },
    ];
    expect(postedChallans(list).map((c) => c.id)).toEqual(["1", "4"]);
  });
});

describe("invoice label", () => {
  it("prefers the invoiced flag, falls back to the number", () => {
    expect(isInvoiced({ invoiced: false, invoice_number: "INV-1" })).toBe(false);
    expect(isInvoiced({ invoice_number: "INV-1" })).toBe(true);
    expect(isInvoiced({ invoice_number: null })).toBe(false);
  });

  it("reads Invoice INV-… or Not invoiced", () => {
    expect(challanInvoiceLabel({ invoiced: true, invoice_number: "INV-26-000004" })).toBe(
      "Invoice INV-26-000004",
    );
    expect(challanInvoiceLabel({ invoiced: false, invoice_number: null })).toBe("Not invoiced");
  });
});

describe("links and paths", () => {
  it("builds the challan PDF path with the mode", () => {
    expect(challanPdfPath("o1", "c 9", "pad")).toBe(
      "/inventory/sales-orders/o1/challan-pdf/?challan=c%209&mode=pad",
    );
  });
  it("links the order detail at its challans section", () => {
    expect(challanOrderHref("o1")).toBe("/admin/sales-orders/o1#challans");
    expect(challanAnchorId("c1")).toBe("challan-c1");
  });
});

describe("challanListQuery", () => {
  it("drops 'all', blanks and page 1", () => {
    expect(challanListQuery({ search: "  ", status: "all", invoiced: "all", page: 1 })).toEqual({});
  });
  it("maps every filter", () => {
    expect(
      challanListQuery({
        search: " DC-26 ",
        status: "posted",
        invoiced: "no",
        dateFrom: "2026-12-01",
        dateTo: "2026-12-31",
        page: 3,
        pageSize: 25,
      }),
    ).toEqual({
      search: "DC-26",
      status: "posted",
      invoiced: "no",
      date_from: "2026-12-01",
      date_to: "2026-12-31",
      page: 3,
      page_size: 25,
    });
  });
});

describe("challanItemsSummary", () => {
  const items = ["A", "B", "C", "D", "E"].map((n, i) => ({
    order_item: n,
    product_name: n,
    quantity: i + 1,
  }));
  it("lists up to max items then +N more", () => {
    expect(challanItemsSummary({ items: items.slice(0, 2) })).toBe("A × 1, B × 2");
    expect(challanItemsSummary({ items })).toBe("A × 1, B × 2, C × 3 +2 more");
  });
  it("never contains a price", () => {
    expect(challanItemsSummary({ items })).not.toMatch(/BDT|Tk|৳|\d+\.\d{2}/);
  });
});
