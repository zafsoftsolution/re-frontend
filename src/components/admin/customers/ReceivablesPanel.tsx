"use client";

/**
 * Dashboard "Receivables" card: total receivable, overdue, aging and top
 * debtors from `customers/receivables-summary/`. Renders nothing if the
 * endpoint isn't available (older backend) so the dashboard never breaks.
 */

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { formatTaka } from "@/lib/format";
import { customersApi, num, useApi } from "@/lib/customers";
import { AgingTable, LoadingBlock } from "./CustomerBits";

export default function ReceivablesPanel() {
  const s = useApi("receivables-summary", customersApi.receivablesSummary);
  if (s.error) return null;

  return (
    <section className="bg-white border border-[var(--jmn-line)] rounded-lg p-6">
      <div className="flex items-start justify-between gap-3 mb-5">
        <div>
          <p className="text-[10px] tracking-[0.3em] uppercase text-gold mb-1.5">Accounts</p>
          <h2 className="font-display text-2xl text-navy">Receivables</h2>
        </div>
        <Link
          href="/admin/customers?filter=balance"
          className="text-[11px] tracking-[0.18em] uppercase text-ink/55 hover:text-navy inline-flex items-center gap-1"
        >
          Customers <ArrowUpRight size={12} aria-hidden />
        </Link>
      </div>
      {!s.data ? (
        <LoadingBlock />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.2fr] gap-6">
          <div className="space-y-5">
            <dl className="grid grid-cols-2 gap-4">
              <div>
                <dt className="text-[10px] tracking-[0.3em] uppercase text-ink/50">Total due</dt>
                <dd className="mt-1 text-2xl text-navy tabular">{formatTaka(s.data.total_receivable)}</dd>
                <dd className="text-[11px] text-ink/50">{s.data.customers_with_balance} customers</dd>
              </div>
              <div>
                <dt className="text-[10px] tracking-[0.3em] uppercase text-ink/50">Overdue</dt>
                <dd className={`mt-1 text-2xl tabular ${num(s.data.overdue) > 0 ? "text-rose-700" : "text-navy"}`}>
                  {formatTaka(s.data.overdue)}
                </dd>
              </div>
            </dl>
            <AgingTable aging={s.data.aging} compact />
          </div>
          <div>
            <p className="text-[10px] tracking-[0.3em] uppercase text-ink/50 mb-2">Top debtors</p>
            {s.data.top_debtors.length === 0 ? (
              <p className="text-sm text-ink/50">Nobody owes anything.</p>
            ) : (
              <ol className="divide-y divide-[var(--jmn-line)]">
                {s.data.top_debtors.slice(0, 6).map((d) => (
                  <li key={d.id} className="py-2 flex items-center justify-between gap-3">
                    <Link href={`/admin/customers/${d.id}`} className="min-w-0 text-sm text-navy hover:underline truncate">
                      {d.name}
                      <span className="ml-2 text-[11px] text-ink/45 tabular">{d.customer_number}</span>
                    </Link>
                    <span className="text-right shrink-0">
                      <span className="block text-sm text-navy tabular">{formatTaka(d.balance)}</span>
                      {num(d.overdue_amount) > 0 && (
                        <span className="block text-[11px] text-rose-700 tabular">{formatTaka(d.overdue_amount)} overdue</span>
                      )}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
