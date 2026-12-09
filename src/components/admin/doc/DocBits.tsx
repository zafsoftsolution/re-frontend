"use client";

/**
 * Small presentational pieces shared by the document screens (purchase
 * orders, sales orders): form field, totals row, status callout, KPI tile,
 * details row and the actions-card button.
 */

import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/** Caption + control. A wrapping <label> ties the caption to its control. */
export function Field({
  label,
  required,
  hint,
  full,
  className,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  full?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={cn("block", full && "md:col-span-2", className)}>
      <span className="text-[10px] tracking-[0.18em] uppercase text-ink/55 mb-1 block">
        {label}
        {required && <span className="text-rose-600 ml-1">*</span>}
      </span>
      {children}
      {hint && <span className="mt-1 text-[10px] text-ink/45 block">{hint}</span>}
    </label>
  );
}

/** Label · value line in a totals card. */
export function Row({
  label,
  value,
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center justify-between text-sm", className)}>
      <span className="text-ink/65">{label}</span>
      <span className="text-navy tabular">{value}</span>
    </div>
  );
}

export type CalloutTone = "amber" | "blue" | "indigo" | "emerald" | "rose" | "slate";

const CALLOUT_TONES: Record<CalloutTone, string> = {
  amber: "bg-amber-50 ring-amber-200 text-amber-900",
  blue: "bg-blue-50 ring-blue-200 text-blue-900",
  indigo: "bg-indigo-50 ring-indigo-200 text-indigo-900",
  emerald: "bg-emerald-50 ring-emerald-200 text-emerald-900",
  rose: "bg-rose-50 ring-rose-200 text-rose-900",
  slate: "bg-[#F4F5F7] ring-ink/10 text-ink/85",
};

const CALLOUT_ICON_TONES: Record<CalloutTone, string> = {
  amber: "text-amber-700",
  blue: "text-blue-700",
  indigo: "text-indigo-700",
  emerald: "text-emerald-700",
  rose: "text-rose-700",
  slate: "text-ink/55",
};

/** "What to do next" banner at the top of a document. */
export function Callout({
  tone,
  icon,
  children,
}: {
  tone: CalloutTone;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "mb-6 px-4 py-3 rounded-md ring-1 text-sm flex items-start gap-3",
        CALLOUT_TONES[tone],
      )}
    >
      <span className={cn("shrink-0 mt-0.5", CALLOUT_ICON_TONES[tone])}>{icon}</span>
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
}

export function KPI({
  label,
  value,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
}) {
  return (
    <div className="bg-white border border-[var(--jmn-line)] rounded-lg p-4">
      <p className="text-[10px] tracking-[0.3em] uppercase text-ink/45 mb-2">
        {label}
      </p>
      <div className="min-h-[28px] flex items-center">{value}</div>
    </div>
  );
}

/** Label · value line in a Details card. */
export function Meta({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-[11px] tracking-[0.18em] uppercase text-ink/45 mt-0.5">
        {label}
      </span>
      <span className="text-ink/85 text-right max-w-[60%]">{value}</span>
    </div>
  );
}

/** Full-width button in an Actions card. */
export function ActionBtn({
  icon,
  label,
  hint,
  onClick,
  busy,
  primary,
  danger,
  disabled,
}: {
  icon: React.ReactNode;
  label: string;
  hint?: string;
  onClick: () => void;
  busy?: boolean;
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy || disabled}
      className={cn(
        "w-full px-3.5 py-2.5 rounded-md text-sm font-medium transition-colors flex items-center gap-3 text-left",
        primary
          ? "bg-navy text-cream hover:opacity-90"
          : danger
          ? "border border-rose-200 text-rose-700 hover:bg-rose-50"
          : "border border-[var(--jmn-line)] text-navy hover:bg-[#FAFAFA]",
        "disabled:opacity-50",
      )}
    >
      <span className="shrink-0 grid place-items-center">
        {busy ? <Loader2 size={14} className="animate-spin" /> : icon}
      </span>
      {/* Label + hint stack vertically so a narrow sidebar can't wrap the
          label mid-word. Hint truncates if the sidebar is still tiny. */}
      <span className="flex-1 min-w-0 flex flex-col leading-tight">
        <span className="truncate">{label}</span>
        {hint && (
          <span
            className={cn(
              "text-[10px] tracking-[0.14em] uppercase mt-0.5 truncate",
              primary ? "text-cream/70" : danger ? "text-rose-700/70" : "text-ink/45",
            )}
          >
            {hint}
          </span>
        )}
      </span>
    </button>
  );
}

/** Gold section caption used on every doc card. */
export function CardTitle({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <h2 className={cn("text-[10px] tracking-[0.3em] uppercase text-gold", className)}>
      {children}
    </h2>
  );
}
