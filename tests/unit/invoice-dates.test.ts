import { describe, expect, it } from "vitest";
import { addDays, daysBetween, invoiceDatesError, isIsoDay, shiftDueDate } from "@/lib/invoice-dates";

describe("invoice dates", () => {
  it("adds days across month, year and leap-day ends", () => {
    expect(addDays("2026-12-28", 5)).toBe("2027-01-02");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("", 3)).toBe("");
  });

  it("counts days and rejects things that are not dates", () => {
    expect(daysBetween("2026-12-28", "2027-01-27")).toBe(30);
    expect(daysBetween("2026-12-28", "2026-12-20")).toBe(-8);
    expect(daysBetween(null, "2026-12-20")).toBeNull();
    expect(isIsoDay("2026-02-30")).toBe(false);
    expect(isIsoDay("28-12-2026")).toBe(false);
  });

  it("moves the due date with the invoice date, keeping the terms", () => {
    expect(shiftDueDate("2026-12-28", "2027-01-27", "2027-01-05")).toBe("2027-02-04");
    expect(shiftDueDate("2026-12-28", "2026-12-28", "2027-01-05")).toBe("2027-01-05");
    expect(shiftDueDate("2026-12-28", null, "2027-01-05")).toBe("");
  });

  it("explains a bad pair, and accepts a blank due date", () => {
    expect(invoiceDatesError("", "")).toMatch(/invoice date/);
    expect(invoiceDatesError("2027-01-05", "")).toBeNull();
    expect(invoiceDatesError("2027-01-05", "2027-01-04")).toMatch(/before/);
    expect(invoiceDatesError("2027-01-05", "2027-01-05")).toBeNull();
  });
});
