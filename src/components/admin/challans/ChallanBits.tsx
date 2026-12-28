import type { ChallanStatus } from "@/lib/django-admin";
import { cn } from "@/lib/utils";

const STATUS_TONE: Record<ChallanStatus, string> = {
  posted: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  draft: "bg-ink/5 text-ink/65 ring-ink/15",
  cancelled: "bg-rose-50 text-rose-700 ring-rose-200",
};

const PILL =
  "inline-flex items-center text-[10px] tracking-[0.18em] uppercase px-2 py-0.5 rounded-full ring-1 whitespace-nowrap";

export function ChallanStatusPill({ status }: { status: ChallanStatus }) {
  return <span className={cn(PILL, STATUS_TONE[status] ?? STATUS_TONE.draft)}>{status}</span>;
}

export function NotInvoicedBadge() {
  return <span className={cn(PILL, "bg-amber-50 text-amber-800 ring-amber-200")}>Not invoiced</span>;
}
