import { describe, expect, it } from "vitest";
import { withDocMode, type DocumentEmailShape } from "@/lib/django-admin";
import {
  isValidEmail,
  lastSentLine,
  splitEmails,
} from "@/components/admin/doc/DocumentActions";
import { normalizeUnit } from "@/components/admin/doc/UnitInput";

describe("document PDF mode", () => {
  it("adds mode to a bare path", () => {
    expect(withDocMode("/inventory/orders/1/invoice-pdf/", "pad")).toBe(
      "/inventory/orders/1/invoice-pdf/?mode=pad",
    );
  });
  it("keeps the existing query and replaces an old mode", () => {
    expect(
      withDocMode("/inventory/sales-orders/1/challan-pdf/?challan=c9&mode=pad", "letterhead"),
    ).toBe("/inventory/sales-orders/1/challan-pdf/?challan=c9&mode=letterhead");
  });
});

describe("email recipients", () => {
  it("splits on comma, semicolon and spaces and de-duplicates", () => {
    expect(splitEmails("a@x.com, b@y.com;c@z.com  A@x.com")).toEqual([
      "a@x.com",
      "b@y.com",
      "c@z.com",
    ]);
  });
  it("validates addresses", () => {
    expect(isValidEmail("buyer@factory.com.bd")).toBe(true);
    expect(isValidEmail("buyer@factory")).toBe(false);
    expect(isValidEmail("not an email")).toBe(false);
  });
});

describe("last sent line", () => {
  const row = (over: Partial<DocumentEmailShape>): DocumentEmailShape => ({
    id: "1",
    doc_type: "invoice",
    object_id: "o1",
    number: "INV-26-000004",
    to: ["buyer@factory.com"],
    cc: [],
    subject: "",
    body: "",
    status: "sent",
    error: "",
    sent_by: null,
    sent_at: "2026-11-28T11:26:00Z",
    ...over,
  });
  it("is null with no history", () => {
    expect(lastSentLine([])).toBeNull();
  });
  it("names the last successful recipient", () => {
    expect(lastSentLine([row({ status: "failed", id: "2" }), row({})])).toMatch(
      /^Last sent to buyer@factory\.com on /,
    );
  });
  it("reports a failure when nothing was delivered", () => {
    expect(lastSentLine([row({ status: "failed" })])).toMatch(/^Last attempt failed/);
  });
});

describe("units", () => {
  it("upper-cases, trims and defaults to PCS", () => {
    expect(normalizeUnit(" set ")).toBe("SET");
    expect(normalizeUnit("")).toBe("PCS");
    expect(normalizeUnit(undefined)).toBe("PCS");
  });
});
