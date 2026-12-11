"use client";

/**
 * Customer statement: period presets (this / last month, this quarter,
 * Bangladesh FY July–June, custom), running-balance table, aging and
 * unallocated credit, plus PDF / CSV download and print.
 */

import { useId, useState } from "react";
import Link from "next/link";
import { Download, FileSpreadsheet, Loader2, Printer } from "lucide-react";
import { useToast } from "@/context/FeedbackContext";
import { formatTaka } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  PERIOD_PRESETS,
  STATEMENT_TYPE_LABEL,
  apiErrorMessage,
  customersApi,
  fiscalYearLabel,
  fiscalYearStart,
  fmtDay,
  num,
  presetRange,
  useApi,
  type PeriodPreset,
  type StatementLine,
} from "@/lib/customers";
import { AgingTable, Card, EmptyRow, ErrorBlock, Label, Money, btnCls, inputCls } from "./CustomerBits";

function docHref(l: StatementLine): string | null {
  if (!l.link_id) return null;
  if (l.type === "invoice") return `/admin/sales-orders/${l.link_id}`;
  if (l.type === "return" || l.type === "refund") return `/admin/returns`;
  return null;
}

export default function StatementPanel({
  customer,
}: {
  customer: { id: string; name: string; customer_number: string };
}) {
  const toast = useToast();
  const uid = useId();
  const [preset, setPreset] = useState<PeriodPreset>("this_fy");
  const initial = presetRange("this_fy");
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [busy, setBusy] = useState<"pdf" | "csv" | "print" | null>(null);

  const valid = !!from && !!to && from <= to;
  const st = useApi(valid ? `statement:${customer.id}:${from}:${to}` : null, () =>
    customersApi.statement(customer.id, from, to),
  );

  function choose(p: PeriodPreset) {
    setPreset(p);
    if (p !== "custom") {
      const r = presetRange(p);
      setFrom(r.from);
      setTo(r.to);
    }
  }

  async function run(kind: "pdf" | "csv" | "print") {
    setBusy(kind);
    try {
      if (kind === "pdf") {
        const f = await customersApi.downloadStatementPdf(customer.id, from, to, customer.customer_number);
        toast.success("Statement downloaded", f);
      } else if (kind === "csv") {
        const f = await customersApi.downloadStatementCsv(customer.id, from, to, customer.customer_number);
        toast.success("Statement exported", f);
      } else {
        await customersApi.printStatement(customer.id, from, to);
      }
    } catch (e) {
      toast.error("Couldn't get the statement", apiErrorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const fyStart = fiscalYearStart(new Date());
  const presetLabel = (v: PeriodPreset, label: string) =>
    v === "this_fy" ? fiscalYearLabel(fyStart) : v === "last_fy" ? fiscalYearLabel(fyStart - 1) : label;

  const data = st.data;

  return (
    <div className="space-y-5">
      <Card bodyClassName="p-4">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <p className="text-[10px] tracking-[0.18em] uppercase text-ink/55 mb-1" id={`${uid}-period`}>
              Period
            </p>
            <div role="radiogroup" aria-labelledby={`${uid}-period`} className="flex flex-wrap gap-1">
              {PERIOD_PRESETS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  role="radio"
                  aria-checked={preset === p.value}
                  onClick={() => choose(p.value)}
                  className={cn(
                    "h-8 px-3 rounded-full text-[11px] tracking-[0.12em] uppercase ring-1",
                    preset === p.value
                      ? "bg-navy text-cream ring-navy"
                      : "bg-white text-ink/65 ring-[var(--jmn-line)] hover:text-navy",
                  )}
                >
                  {presetLabel(p.value, p.label)}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-end gap-2">
            <div>
              <Label htmlFor={`${uid}-from`}>From</Label>
              <input
                id={`${uid}-from`}
                type="date"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setPreset("custom");
                }}
                className={cn(inputCls, "w-40")}
              />
            </div>
            <div>
              <Label htmlFor={`${uid}-to`}>To</Label>
              <input
                id={`${uid}-to`}
                type="date"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setPreset("custom");
                }}
                className={cn(inputCls, "w-40")}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2 ml-auto">
            <button type="button" disabled={!valid || !!busy} onClick={() => run("pdf")} className={btnCls.primary}>
              {busy === "pdf" ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Download size={14} aria-hidden />}
              PDF
            </button>
            <button type="button" disabled={!valid || !!busy} onClick={() => run("csv")} className={btnCls.secondary}>
              {busy === "csv" ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <FileSpreadsheet size={14} aria-hidden />}
              CSV
            </button>
            <button type="button" disabled={!valid || !!busy} onClick={() => run("print")} className={btnCls.secondary}>
              {busy === "print" ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Printer size={14} aria-hidden />}
              Print
            </button>
          </div>
        </div>
        {!valid && <p className="mt-2 text-[12px] text-rose-700">“From” must be on or before “To”.</p>}
      </Card>

      {st.error && <ErrorBlock message={st.error} onRetry={st.reload} />}

      <section className="bg-white border border-[var(--jmn-line)] rounded-lg overflow-hidden" aria-busy={st.loading}>
        <header className="px-5 py-3.5 border-b border-[var(--jmn-line)] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[10px] tracking-[0.3em] uppercase text-gold">
            Statement · {fmtDay(from)} – {fmtDay(to)}
          </h2>
          {st.loading && <Loader2 size={14} className="animate-spin text-ink/45" aria-label="Loading statement" />}
        </header>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[760px]">
            <thead className="bg-[#FAFAFA] text-[10px] tracking-[0.16em] uppercase text-ink/55">
              <tr>
                <th scope="col" className="text-left font-medium px-4 py-2.5 w-28">Date</th>
                <th scope="col" className="text-left font-medium px-3 py-2.5">Type</th>
                <th scope="col" className="text-left font-medium px-3 py-2.5">Number</th>
                <th scope="col" className="text-left font-medium px-3 py-2.5">Description</th>
                <th scope="col" className="text-right font-medium px-3 py-2.5">Debit</th>
                <th scope="col" className="text-right font-medium px-3 py-2.5">Credit</th>
                <th scope="col" className="text-right font-medium px-4 py-2.5">Balance</th>
              </tr>
            </thead>
            <tbody className={cn(st.loading && data && "opacity-60")}>
              {!data ? (
                <EmptyRow colSpan={7}>{st.loading ? "Loading…" : "No statement."}</EmptyRow>
              ) : (
                <>
                  <tr className="border-t border-[var(--jmn-line)] bg-[#FCFCFD]">
                    <td className="px-4 py-2 text-ink/65 tabular">{fmtDay(data.from || from)}</td>
                    <td className="px-3 py-2 text-ink/65" colSpan={5}>
                      Opening balance
                    </td>
                    <td className="px-4 py-2 text-right">
                      <Money value={data.opening_balance} strong />
                    </td>
                  </tr>
                  {data.lines.filter((l) => l.type !== "opening").length === 0 && (
                    <EmptyRow colSpan={7}>No transactions in this period.</EmptyRow>
                  )}
                  {data.lines
                    .filter((l) => l.type !== "opening")
                    .map((l, i) => {
                      const href = docHref(l);
                      return (
                        <tr key={`${l.type}-${l.number}-${i}`} className="border-t border-[var(--jmn-line)] hover:bg-[#FAFAFA]">
                          <td className="px-4 py-2 text-ink/75 tabular whitespace-nowrap">{fmtDay(l.date)}</td>
                          <td className="px-3 py-2 text-ink/75 whitespace-nowrap">{STATEMENT_TYPE_LABEL[l.type] ?? l.type}</td>
                          <td className="px-3 py-2 tabular whitespace-nowrap">
                            {href ? (
                              <Link href={href} className="text-navy hover:underline">
                                {l.number}
                              </Link>
                            ) : (
                              <span className="text-ink/85">{l.number || "—"}</span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-ink/65 max-w-[320px] truncate" title={l.description}>
                            {l.description}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {num(l.debit) ? <Money value={l.debit} tone="plain" /> : <span className="text-ink/25">—</span>}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {num(l.credit) ? <Money value={l.credit} tone="plain" /> : <span className="text-ink/25">—</span>}
                          </td>
                          <td className="px-4 py-2 text-right">
                            <Money value={l.balance} />
                          </td>
                        </tr>
                      );
                    })}
                </>
              )}
            </tbody>
            {data && (
              <tfoot className="border-t-2 border-navy/15 bg-[#FAFAFA]">
                <tr>
                  <th scope="row" colSpan={4} className="px-4 py-2.5 text-left text-[11px] tracking-[0.16em] uppercase text-ink/60 font-medium">
                    Totals · closing balance {fmtDay(data.to || to)}
                  </th>
                  <td className="px-3 py-2.5 text-right">
                    <Money value={data.total_debit} strong tone="plain" />
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <Money value={data.total_credit} strong tone="plain" />
                  </td>
                  <td className="px-4 py-2.5 text-right text-base">
                    <Money value={data.closing_balance} strong />
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-5">
          <Card title={`Aging on ${fmtDay(data.to || to)}`}>
            <AgingTable aging={data.aging} />
          </Card>
          <Card title="On-account credit">
            <p className="text-2xl text-emerald-700 tabular">{formatTaka(data.unallocated_credit)}</p>
            <p className="mt-1 text-[12px] text-ink/55">
              Received but not yet applied to an invoice. It is used automatically against the next invoices.
            </p>
          </Card>
        </div>
      )}
    </div>
  );
}
