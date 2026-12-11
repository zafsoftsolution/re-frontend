"use client";

/**
 * Small presentational pieces shared by the customer / receivables screens:
 * badges, money cells, KPI tiles, tab bar, aging table and state blocks.
 */

import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { AlertTriangle, Building2, Loader2, RefreshCw, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatTaka } from "@/lib/format";
import {
  AGING_LABELS,
  CUSTOMER_STATUS_LABEL,
  CUSTOMER_TYPE_LABEL,
  num,
  type AgingBuckets,
  type CustomerStatus,
  type CustomerType,
} from "@/lib/customers";

const PILL =
  "inline-flex items-center gap-1 text-[10px] tracking-[0.18em] uppercase px-2 py-0.5 rounded-full ring-1 whitespace-nowrap";

export function TypeBadge({ type, className }: { type: CustomerType; className?: string }) {
  const Icon = type === "company" ? Building2 : User;
  return (
    <span
      className={cn(
        PILL,
        type === "company"
          ? "bg-indigo-50 text-indigo-700 ring-indigo-200"
          : "bg-ink/5 text-ink/65 ring-ink/15",
        className,
      )}
    >
      <Icon size={10} aria-hidden />
      {CUSTOMER_TYPE_LABEL[type] ?? type}
    </span>
  );
}

const STATUS_TONE: Record<CustomerStatus, string> = {
  active: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  on_hold: "bg-amber-50 text-amber-800 ring-amber-200",
  blocked: "bg-rose-50 text-rose-700 ring-rose-200",
};

export function CustomerStatusBadge({ status }: { status: CustomerStatus }) {
  return (
    <span className={cn(PILL, STATUS_TONE[status] ?? "bg-ink/5 text-ink/65 ring-ink/15")}>
      {CUSTOMER_STATUS_LABEL[status] ?? status}
    </span>
  );
}

export function PostingBadge({ status }: { status: string }) {
  return (
    <span
      className={cn(
        PILL,
        status === "void"
          ? "bg-rose-50 text-rose-700 ring-rose-200 line-through decoration-rose-400/60"
          : "bg-emerald-50 text-emerald-700 ring-emerald-200",
      )}
    >
      {status === "void" ? "Void" : "Posted"}
    </span>
  );
}

/** Taka amount, right-aligned tabular; tone by sign / overdue. */
export function Money({
  value,
  tone = "auto",
  className,
  strong,
}: {
  value: string | number | null | undefined;
  /** auto: red when > 0 and `overdue`; credit (negative) shows emerald. */
  tone?: "auto" | "danger" | "muted" | "plain";
  className?: string;
  strong?: boolean;
}) {
  const n = num(value);
  return (
    <span
      className={cn(
        "tabular whitespace-nowrap",
        strong && "font-semibold",
        tone === "danger" && "text-rose-700",
        tone === "muted" && "text-ink/45",
        tone === "auto" && (n < 0 ? "text-emerald-700" : "text-navy"),
        tone === "plain" && "text-ink/85",
        className,
      )}
    >
      {formatTaka(n)}
    </span>
  );
}

/** Balance with a "Cr" hint when the customer is in credit (advance). */
export function BalanceCell({ balance, overdue }: { balance: string; overdue?: string }) {
  const b = num(balance);
  const o = num(overdue);
  return (
    <div className="text-right">
      <Money value={b} tone={o > 0 ? "danger" : b === 0 ? "muted" : "auto"} strong={b !== 0} />
      {o > 0 ? (
        <p className="text-[11px] text-rose-700/80 tabular whitespace-nowrap">{formatTaka(o)} overdue</p>
      ) : b < 0 ? (
        <p className="text-[11px] text-emerald-700/80">Advance</p>
      ) : null}
    </div>
  );
}

export function KpiTile({
  label,
  value,
  hint,
  tone,
  loading,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "danger" | "success" | "warning";
  loading?: boolean;
}) {
  return (
    <div
      className={cn(
        "bg-white border rounded-lg p-4 min-w-0",
        tone === "danger"
          ? "border-rose-200"
          : tone === "warning"
          ? "border-amber-200"
          : "border-[var(--jmn-line)]",
      )}
    >
      <p className="text-[10px] tracking-[0.3em] uppercase text-ink/50 mb-2 truncate">{label}</p>
      {loading ? (
        <div className="h-7 w-28 rounded bg-[#F4F5F7] animate-pulse" aria-hidden />
      ) : (
        <div
          className={cn(
            "text-xl xl:text-[22px] leading-tight tabular truncate",
            tone === "danger"
              ? "text-rose-700"
              : tone === "success"
              ? "text-emerald-700"
              : tone === "warning"
              ? "text-amber-800"
              : "text-navy",
          )}
        >
          {value}
        </div>
      )}
      {hint && !loading && <p className="mt-1 text-[11px] text-ink/50 truncate">{hint}</p>}
    </div>
  );
}

/**
 * Accessible tab bar (roving tabindex, arrow keys). Render the active
 * panel yourself inside `<TabPanel>` with the same ids.
 */
export function Tabs<K extends string>({
  tabs,
  value,
  onChange,
  label,
  idBase,
  variant = "pill",
}: {
  tabs: { key: K; label: string; count?: number | null }[];
  value: K;
  onChange: (k: K) => void;
  label: string;
  idBase: string;
  variant?: "pill" | "underline";
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  function onKey(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    const k = tabs[next].key;
    onChange(k);
    refs.current[k]?.focus();
  }
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn(
        "flex items-center gap-1 overflow-x-auto",
        variant === "underline" && "border-b border-[var(--jmn-line)] gap-0",
      )}
    >
      {tabs.map((t, i) => {
        const active = t.key === value;
        return (
          <button
            key={t.key}
            ref={(el) => {
              refs.current[t.key] = el;
            }}
            id={`${idBase}-tab-${t.key}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={`${idBase}-panel-${t.key}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(t.key)}
            onKeyDown={(e) => onKey(e, i)}
            className={cn(
              "shrink-0 whitespace-nowrap transition-colors",
              variant === "pill"
                ? cn(
                    "px-3 h-8 rounded-full text-[11px] tracking-[0.18em] uppercase ring-1",
                    active
                      ? "bg-navy text-cream ring-navy"
                      : "bg-white text-ink/65 ring-[var(--jmn-line)] hover:text-navy",
                  )
                : cn(
                    "px-4 h-11 text-[12px] tracking-[0.14em] uppercase border-b-2 -mb-px",
                    active
                      ? "border-re-red text-navy font-medium"
                      : "border-transparent text-ink/55 hover:text-navy",
                  ),
            )}
          >
            {t.label}
            {t.count != null && <span className="ml-2 tabular text-[10px] opacity-75">{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel({
  idBase,
  tabKey,
  children,
}: {
  idBase: string;
  tabKey: string;
  children: ReactNode;
}) {
  return (
    <div
      role="tabpanel"
      id={`${idBase}-panel-${tabKey}`}
      aria-labelledby={`${idBase}-tab-${tabKey}`}
      tabIndex={0}
      className="outline-none"
    >
      {children}
    </div>
  );
}

export function Card({
  title,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("bg-white border border-[var(--jmn-line)] rounded-lg", className)}>
      {(title || actions) && (
        <header className="px-5 py-3.5 border-b border-[var(--jmn-line)] flex flex-wrap items-center justify-between gap-3">
          {title && <h2 className="text-[10px] tracking-[0.3em] uppercase text-gold">{title}</h2>}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn("p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

export function LoadingBlock({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="py-14 grid place-items-center text-ink/45" role="status" aria-live="polite">
      <Loader2 size={20} className="animate-spin" aria-hidden />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="px-4 py-3 rounded-md bg-rose-50 ring-1 ring-rose-200 text-rose-800 text-sm flex flex-wrap items-center justify-between gap-3"
    >
      <span className="flex items-start gap-2 min-w-0">
        <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden />
        <span className="min-w-0 break-words">{message}</span>
      </span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-white ring-1 ring-rose-200 text-xs hover:bg-rose-100"
        >
          <RefreshCw size={12} aria-hidden />
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyRow({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-4 py-10 text-center text-sm text-ink/50">
        {children}
      </td>
    </tr>
  );
}

/** Five-bucket aging table (amounts past due date). */
export function AgingTable({ aging, compact }: { aging: AgingBuckets; compact?: boolean }) {
  const total = AGING_LABELS.reduce((s, b) => s + aging[b.key], 0);
  const id = useId();
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" aria-describedby={id}>
        <caption id={id} className="sr-only">
          Outstanding by days past due
        </caption>
        <thead className="text-[10px] tracking-[0.16em] uppercase text-ink/50">
          <tr>
            {AGING_LABELS.map((b) => (
              <th key={b.key} scope="col" className={cn("text-right font-medium pb-2", compact ? "px-1.5" : "px-3")}>
                {b.label}
              </th>
            ))}
            <th scope="col" className={cn("text-right font-medium pb-2", compact ? "px-1.5" : "px-3")}>
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-[var(--jmn-line)]">
            {AGING_LABELS.map((b, i) => (
              <td key={b.key} className={cn("text-right pt-2", compact ? "px-1.5 text-[13px]" : "px-3")}>
                <Money
                  value={aging[b.key]}
                  tone={aging[b.key] === 0 ? "muted" : i >= 2 ? "danger" : "plain"}
                />
              </td>
            ))}
            <td className={cn("text-right pt-2", compact ? "px-1.5 text-[13px]" : "px-3")}>
              <Money value={total} strong />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** Bordered hint row: label left, value right. */
export function Meta({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5">
      <dt className="text-[11px] tracking-[0.16em] uppercase text-ink/45 mt-0.5 shrink-0">{label}</dt>
      <dd className="text-sm text-ink/85 text-right min-w-0 break-words">{value || "—"}</dd>
    </div>
  );
}

export const inputCls =
  "w-full h-9 px-3 rounded-md border border-[var(--jmn-line)] bg-white text-sm text-navy outline-none focus:border-navy focus:ring-2 focus:ring-navy/10 disabled:bg-[#FAFAFA] disabled:text-ink/50";

export const btnCls = {
  primary:
    "inline-flex items-center justify-center gap-2 h-9 px-4 rounded-md bg-navy text-cream text-sm hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed",
  secondary:
    "inline-flex items-center justify-center gap-2 h-9 px-3 rounded-md text-sm border border-[var(--jmn-line)] bg-white text-navy hover:bg-[#FAFAFA] disabled:opacity-50 disabled:cursor-not-allowed",
  danger:
    "inline-flex items-center justify-center gap-2 h-9 px-3 rounded-md text-sm border border-rose-200 text-rose-700 bg-white hover:bg-rose-50 disabled:opacity-50",
  icon: "h-8 w-8 inline-grid place-items-center rounded-md text-ink/55 hover:text-navy hover:bg-[#F4F5F7] disabled:opacity-40",
};

export function Label({
  htmlFor,
  children,
  required,
}: {
  htmlFor: string;
  children: ReactNode;
  required?: boolean;
}) {
  return (
    <label htmlFor={htmlFor} className="text-[10px] tracking-[0.18em] uppercase text-ink/55 mb-1 block">
      {children}
      {required && (
        <span className="text-rose-600 ml-1" aria-hidden>
          *
        </span>
      )}
    </label>
  );
}

export function FieldError({ id, children }: { id: string; children?: ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} className="mt-1 text-[12px] text-rose-700">
      {children}
    </p>
  );
}
