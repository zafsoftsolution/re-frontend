import { toLatinDigits } from "@/lib/part-number";

export interface TypedLine {
  pn: string;
  desc: string;
  qty: string;
  model: string;
}

const NUM = String.raw`\d{1,3}(?:,\d{3})+|\d{1,7}`;
const UNIT = String.raw`(?:pcs?|pieces?|nos?|sets?|pairs?|পিস|সেট|টি)\.?`;
const QTY = new RegExp(`^(${NUM})$`);
const QTY_WITH_UNIT = new RegExp(`^(${NUM})\\s*${UNIT}$`, "i");
const QTY_AT_END = new RegExp(`^(.+?)\\s*(?:[,;=]|\\s[x×*])\\s*(${NUM})\\s*(?:${UNIT})?$`, "i");

type Column = keyof TypedLine | "serial";
const HEADERS: [Column, RegExp][] = [
  ["serial", /^(?:sl|s\/?n|serial|#|ক্রমিক|ক্র)\b\.?\s*(?:no\.?|number|নং)?$/i],
  ["qty", /^(?:order(?:ed)?\s+)?(?:qty|quantity|pcs|pieces)\b|^পরিমাণ/i],
  ["model", /\bmodel\b|^machine\b|মডেল|^মেশিন/i],
  ["pn", /^(?:oem\s+)?(?:part|item|article|parts)\s*(?:no|number|code|#)|^(?:p\/n|pn|code)$|^পার্ট\s*(?:নং|নম্বর)/i],
  ["desc", /desc|^(?:part|item|product|parts)?\s*name$|^(?:item|parts?|product|details?|particulars)$|বিবরণ|^নাম|পার্টসের নাম/i],
];

const quantity = (cell: string): string | null => {
  const v = toLatinDigits(cell);
  const m = QTY.exec(v) ?? QTY_WITH_UNIT.exec(v);
  return m ? m[1].replace(/,/g, "") : null;
};

/** Column meanings when the first row is a header row, else null. */
function headerColumns(row: string[]): (Column | null)[] | null {
  const cols = row.map((c) => HEADERS.find(([, re]) => re.test(c))?.[0] ?? null);
  const known = cols.filter(Boolean).length;
  return known >= 2 && known >= row.filter(Boolean).length / 2 ? cols : null;
}

/**
 * A list pasted from Excel, WhatsApp or an email → one line per row. A
 * single-line field would otherwise join all rows into one long number.
 * Returns [] for an ordinary one-line paste.
 *
 * Columns: by the header row if there is one, else the form's own order
 * (part no., description, qty, model). A wrong quantity is worse than none:
 * when two numbers could be it, both stay in the description and the
 * quantity is left blank for the buyer.
 */
export function parsePastedLines(raw: string): TypedLine[] {
  const text = raw.replace(/\r\n?/g, "\n").replace(/^\n+|\s+$/g, "");
  if (!/[\n\t]/.test(text)) return [];
  let rows = text
    .split("\n")
    .map((r) => r.split("\t").map((c) => c.trim()))
    .filter((r) => r.some(Boolean));

  const header = rows[0].length > 1 ? headerColumns(rows[0]) : null;
  if (header) return rows.slice(1).map((r) => fromHeader(header, r));

  // Leading serial-number column (1, 2, 3 …).
  if (rows.length > 1 && rows.every((r, i) => r.length > 1 && toLatinDigits(r[0]) === String(i + 1))) rows = rows.map((r) => r.slice(1));
  return rows.map(fromPosition);
}

function fromHeader(cols: (Column | null)[], cells: string[]): TypedLine {
  const line: TypedLine = { pn: "", desc: "", qty: "", model: "" };
  const extra: string[] = [];
  cells.forEach((cell, i) => {
    const col = cols[i];
    if (!cell || col === "serial") return;
    if (col === "qty") {
      const q = quantity(cell);
      if (q) line.qty = q;
      else extra.push(cell);
    } else if (col && !line[col]) line[col] = cell;
    else extra.push(cell);
  });
  line.desc = [line.desc, ...extra].filter(Boolean).join(" ").slice(0, 500);
  return line;
}

function fromPosition(cells: string[]): TypedLine {
  const [head = "", ...rest] = cells;
  let first = head;
  let qty = "1";
  let model = "";
  let others = rest;
  if (rest.some(Boolean)) {
    const at = rest.flatMap((c, i) => (quantity(c) ? [i] : []));
    const withUnit = at.filter((i) => QTY_WITH_UNIT.test(toLatinDigits(rest[i])));
    // rest[1] is the form's quantity column, rest[2] its model column.
    const pick = withUnit.length === 1 ? withUnit[0] : at.length === 1 ? at[0] : rest.length <= 3 && at.includes(1) ? 1 : -1;
    if (pick >= 0) {
      qty = quantity(rest[pick])!;
      if (pick === 1 && rest.length === 3) model = rest[2];
      others = rest.filter((c, i) => i !== pick && !(model && i === 2));
    } else if (at.length) qty = "";
  } else {
    const m = QTY_AT_END.exec(toLatinDigits(first));
    if (m) {
      first = m[1];
      qty = m[2].replace(/,/g, "");
    }
  }
  // Words without a digit are a description ("bobbin case"), not a number.
  const isNumber = /\d/.test(toLatinDigits(first)) && first.length <= 120;
  return {
    pn: isNumber ? first : "",
    desc: (isNumber ? others : [first, ...others]).filter(Boolean).join(" ").slice(0, 500),
    qty,
    model: model.slice(0, 200),
  };
}

/** Longest encoded message we put in a wa.me link; very long URLs fail to open. */
const MAX_ENCODED = 3000;

/** WhatsApp message with the whole request: quote-list parts, then typed lines. */
export function rfqWhatsappText(
  header: string,
  items: readonly { partNumber: string; name: string; qty: number; note: string }[],
  lines: readonly TypedLine[],
): string {
  const rows = [
    ...items.map((i) => `${i.partNumber ? `[${i.partNumber}] ` : ""}${i.name} × ${i.qty}${i.note ? ` — ${i.note}` : ""}`),
    ...lines.map((l) => {
      const what = [l.pn.trim() && `[${l.pn.trim()}]`, l.desc.trim(), l.model.trim() && `(${l.model.trim()})`].filter(Boolean).join(" ");
      return `${what} × ${l.qty.trim() || "?"}`;
    }),
  ];
  let text = header;
  for (const [n, row] of rows.entries()) {
    const next = `${text}\n${n + 1}. ${row}`;
    if (encodeURIComponent(next).length > MAX_ENCODED) return `${text}\n… +${rows.length - n}`;
    text = next;
  }
  return text;
}
