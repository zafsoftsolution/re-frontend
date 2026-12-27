import { describe, expect, it } from "vitest";
import { parsePastedLines, rfqWhatsappText } from "@/components/rfq/rfq-lines";

const line = (pn: string, desc: string, qty: string) => ({ pn, desc, qty, model: "" });

describe("parsePastedLines", () => {
  it("leaves an ordinary paste to the browser", () => {
    expect(parsePastedLines("B1109-552-H00")).toEqual([]);
    expect(parsePastedLines("B1109-552-H00\n")).toEqual([]);
  });

  it("reads Excel rows, with or without a serial column", () => {
    expect(parsePastedLines("B1109-552-H00\tHook\t10\r\n229-32506\t5\r\n")).toEqual([line("B1109-552-H00", "Hook", "10"), line("229-32506", "", "5")]);
    expect(parsePastedLines("1\tB1109\t10\n2\tB1110\t4")).toEqual([line("B1109", "", "10"), line("B1110", "", "4")]);
  });

  it("reads chat lists with quantities, words and Bangla digits", () => {
    expect(parsePastedLines("B1109-552-H00 x 10 pcs\n\n229-32506, ৫\nbobbin case = 20\nDDL-8700")).toEqual([
      line("B1109-552-H00", "", "10"),
      line("229-32506", "", "5"),
      line("", "bobbin case", "20"),
      line("DDL-8700", "", "1"),
    ]);
  });
});

describe("parsePastedLines: quantities are never guessed", () => {
  const full = (pn: string, desc: string, qty: string, model: string) => ({ pn, desc, qty, model });

  it("follows the form's column order, so a digit-only model is not a quantity", () => {
    expect(parsePastedLines("2150105\tConnecting rod\t20\t39500")).toEqual([full("2150105", "Connecting rod", "20", "39500")]);
    expect(parsePastedLines("2150105\tConnecting rod\t20\tDDL-8700")).toEqual([full("2150105", "Connecting rod", "20", "DDL-8700")]);
  });

  it("reads units and thousands separators", () => {
    expect(parsePastedLines("B1109-552-H00\tBobbin case\t20 pcs")).toEqual([line("B1109-552-H00", "Bobbin case", "20")]);
    expect(parsePastedLines("2150105\tRod\t1,000")).toEqual([line("2150105", "Rod", "1000")]);
    expect(parsePastedLines("2150105\tRod\t৫০ পিস\nB1109 x 1,000 pcs")).toEqual([line("2150105", "Rod", "50"), line("B1109", "", "1000")]);
  });

  it("uses a header row and does not turn it into a part", () => {
    expect(parsePastedLines("SL\tModel\tPart No\tDescription\tQty\n1\t39500\t2150105\tRod\t20 pcs\n2\t1412\tB1109\tHook\t")).toEqual([
      full("2150105", "Rod", "20", "39500"),
      full("B1109", "Hook", "", "1412"),
    ]);
  });

  it("leaves the quantity blank, and keeps both numbers, when it is ambiguous", () => {
    expect(parsePastedLines("2150105\t20\tRod\t39500")).toEqual([full("2150105", "20 Rod 39500", "", "")]);
  });
});

describe("rfqWhatsappText", () => {
  it("includes the quote list and the typed lines", () => {
    const text = rfqWhatsappText("Quote", [{ partNumber: "B1", name: "Hook", qty: 2, note: "urgent" }], [{ pn: "B2", desc: "feed dog", qty: "3", model: "DDL-8700" }]);
    expect(text).toBe("Quote\n1. [B1] Hook × 2 — urgent\n2. [B2] feed dog (DDL-8700) × 3");
  });

  it("stays short enough for a link and says how many lines are missing", () => {
    const text = rfqWhatsappText("Quote", Array.from({ length: 200 }, (_, i) => ({ partNumber: `B${i}`, name: "হুক", qty: 1, note: "" })), []);
    expect(encodeURIComponent(text).length).toBeLessThan(3050);
    const listed = text.split("\n").length - 2;
    expect(text.endsWith(`… +${200 - listed}`)).toBe(true);
  });
});
