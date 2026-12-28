"use client";

/**
 * Print with pad · Print on pad · Download PDF · Email… — the things you do with any
 * customer document (invoice, challan, quotation, statement, money receipt,
 * purchase order).
 *
 * - Print with pad: opens the `mode=letterhead` PDF (logo, header and footer
 *   drawn) in a new tab, for printing on plain paper.
 * - Print on pad: fetches the `mode=pad` PDF (body only, no company header)
 *   and opens it in a new tab; the browser's print dialog prints it onto
 *   the pre-printed company pad.
 * - Download PDF: the `mode=letterhead` PDF (body + digital pad).
 * - Email…: dialog prefilled from `/documents/email-defaults/`; the server
 *   renders the letterhead PDF and attaches it.
 */

import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { Download, FileText, Loader2, Mail, Paperclip, Printer, X } from "lucide-react";
import {
  DjangoApiError,
  djangoAdmin,
  downloadPdf,
  openPdfInNewTab,
  type DocMode,
  type DocType,
  type DocumentEmailShape,
} from "@/lib/django-admin";
import AdminDialog, { btn, field } from "@/components/admin/ui/AdminDialog";
import { useToast } from "@/context/FeedbackContext";
import { cn } from "@/lib/utils";
import { ActionBtn } from "./DocBits";

const DOC_LABEL: Record<DocType, string> = {
  invoice: "Invoice",
  challan: "Challan",
  quote: "Quotation",
  statement: "Statement",
  receipt: "Money receipt",
  purchase_order: "Purchase order",
};

const EMAIL_RE = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

export function isValidEmail(s: string): boolean {
  return EMAIL_RE.test(s.trim());
}

/** Split "a@x.com, b@y.com; c@z.com" into trimmed, de-duplicated parts. */
export function splitEmails(raw: string): string[] {
  const out: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const v = part.trim();
    if (v && !out.some((o) => o.toLowerCase() === v.toLowerCase())) out.push(v);
  }
  return out;
}

function errMsg(e: unknown): string {
  if (e instanceof DjangoApiError) {
    const f = Object.entries(e.fields ?? {})
      .map(([k, v]) => `${k}: ${v.join(" ")}`)
      .join(" · ");
    return f || e.message;
  }
  return (e as Error)?.message || "Something went wrong.";
}

function fmtWhen(s: string): string {
  if (!s) return "";
  const d = new Date(s);
  return Number.isNaN(d.getTime())
    ? s
    : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** "Last sent to x@y on 28 Nov 2026, 5:26 pm" (or the last failure). */
export function lastSentLine(rows: DocumentEmailShape[]): string | null {
  const last = rows.find((r) => r.status === "sent");
  if (!last) {
    const failed = rows[0];
    return failed ? `Last attempt failed on ${fmtWhen(failed.sent_at)}` : null;
  }
  return `Last sent to ${last.to.join(", ")} on ${fmtWhen(last.sent_at)}`;
}

export interface DocumentActionsProps {
  docType: DocType;
  /** Object id the backend uses for this doc (order, challan, quote, customer, payment, PO). */
  id: string;
  /** Printed document number, e.g. INV-26-000004. */
  number: string;
  customerEmail?: string;
  /** API path of the PDF for a mode (relative to /api, may carry a query). */
  pdfUrl: (mode: DocMode) => string;
  /** Statement only: the period that is being emailed. */
  statementParams?: { from: string; to: string };
  /** `stack` = full-width buttons for an Actions card; `inline` = compact
   *  labelled row; `icon` = four icon buttons for dense table rows. */
  variant?: "stack" | "inline" | "icon";
  /** Shown in the stack hints, e.g. the invoice number. */
  hint?: string;
  disabled?: boolean;
  /** Called after a successful send (e.g. reload the order timeline). */
  onSent?: (row: DocumentEmailShape) => void;
  className?: string;
  /** Inline only: replaces the compact button style (e.g. a page's own button class). */
  buttonClassName?: string;
  /** Inline only: label of the download button (default "PDF"). */
  pdfLabel?: string;
}

export default function DocumentActions({
  docType,
  id,
  number,
  customerEmail,
  pdfUrl,
  statementParams,
  variant = "stack",
  hint,
  disabled,
  onSent,
  className,
  buttonClassName,
  pdfLabel = "PDF",
}: DocumentActionsProps) {
  const toast = useToast();
  const [busy, setBusy] = useState<"view" | "pad" | "pdf" | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const [sent, setSent] = useState<DocumentEmailShape[] | null>(null);
  const label = DOC_LABEL[docType];
  const lower = label.toLowerCase();

  // The Actions-card variant shows "Last sent …" under the buttons. Inline
  // rows (challans, receipts) only load it when the dialog opens.
  useEffect(() => {
    if (variant !== "stack" || !id) return;
    let alive = true;
    djangoAdmin.documents.sent(docType, id).then(
      (rows) => alive && setSent(rows),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [variant, docType, id]);

  /** `view` = with the pad drawn (plain paper); `pad` = body only (pad paper). */
  async function print(kind: "view" | "pad") {
    setBusy(kind);
    try {
      await openPdfInNewTab(pdfUrl(kind === "view" ? "letterhead" : "pad"));
    } catch (e) {
      toast.error(`Couldn't open the ${lower}`, errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  async function download() {
    setBusy("pdf");
    try {
      const f = await downloadPdf(pdfUrl("letterhead"), `${number || id}.pdf`);
      toast.success(`${label} downloaded`, f);
    } catch (e) {
      toast.error(`Couldn't download the ${lower}`, errMsg(e));
    } finally {
      setBusy(null);
    }
  }

  const last = sent ? lastSentLine(sent) : null;

  const dialog = (
    <EmailDocumentDialog
      open={emailOpen}
      onClose={() => setEmailOpen(false)}
      docType={docType}
      id={id}
      number={number}
      customerEmail={customerEmail}
      statementParams={statementParams}
      onSent={(row, rows) => {
        setSent(rows);
        onSent?.(row);
      }}
    />
  );

  if (variant === "icon") {
    const cls =
      buttonClassName ??
      "h-9 w-9 inline-grid place-items-center rounded-md text-ink/55 hover:text-navy hover:bg-[#F4F5F7] disabled:opacity-40";
    const ref = number ? ` ${number}` : "";
    return (
      <div className={cn("inline-flex items-center gap-0.5", className)}>
        <button
          type="button"
          onClick={() => print("view")}
          disabled={disabled || busy !== null}
          className={cls}
          title="Print with pad (logo and header, plain paper)"
          aria-label={`Print ${lower}${ref} with pad`}
        >
          {busy === "view" ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <FileText size={14} aria-hidden />}
        </button>
        <button
          type="button"
          onClick={() => print("pad")}
          disabled={disabled || busy !== null}
          className={cls}
          title="Print on pad paper (no header)"
          aria-label={`Print ${lower}${ref} on pad`}
        >
          {busy === "pad" ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Printer size={14} aria-hidden />}
        </button>
        <button
          type="button"
          onClick={download}
          disabled={disabled || busy !== null}
          className={cls}
          title="Download PDF (letterhead)"
          aria-label={`Download ${lower}${ref} PDF`}
        >
          {busy === "pdf" ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Download size={14} aria-hidden />}
        </button>
        <button
          type="button"
          onClick={() => setEmailOpen(true)}
          disabled={disabled}
          className={cls}
          title="Email…"
          aria-label={`Email ${lower}${ref}`}
        >
          <Mail size={14} aria-hidden />
        </button>
        {dialog}
      </div>
    );
  }

  if (variant === "inline") {
    const small =
      buttonClassName ??
      "h-9 px-3 rounded-md text-xs border border-[var(--jmn-line)] text-navy hover:bg-[#FAFAFA] inline-flex items-center gap-1.5 disabled:opacity-50";
    const icon = buttonClassName ? 15 : 12;
    return (
      <div className={cn("flex flex-wrap items-center gap-2", className)}>
        <button
          type="button"
          onClick={() => print("view")}
          disabled={disabled || busy !== null}
          className={small}
          title="Opens the PDF with the logo, header and footer, to print on plain paper"
        >
          {busy === "view" ? <Loader2 size={icon} className="animate-spin" /> : <FileText size={icon} aria-hidden />}
          Print with pad
        </button>
        <button
          type="button"
          onClick={() => print("pad")}
          disabled={disabled || busy !== null}
          className={small}
          title="Opens the PDF without the company header, to print on the pad"
        >
          {busy === "pad" ? <Loader2 size={icon} className="animate-spin" /> : <Printer size={icon} aria-hidden />}
          Print on pad
        </button>
        <button
          type="button"
          onClick={download}
          disabled={disabled || busy !== null}
          className={small}
          title={`Download ${lower} PDF (letterhead)`}
        >
          {busy === "pdf" ? <Loader2 size={icon} className="animate-spin" /> : <Download size={icon} aria-hidden />}
          {pdfLabel}
        </button>
        <button
          type="button"
          onClick={() => setEmailOpen(true)}
          disabled={disabled}
          className={small}
          title={`Email ${lower} with the PDF attached`}
        >
          <Mail size={icon} aria-hidden />
          Email
        </button>
        {dialog}
      </div>
    );
  }

  return (
    <div className={cn("space-y-2", className)}>
      <ActionBtn
        icon={<FileText size={14} />}
        label={`Print ${lower} with pad`}
        hint="Logo and header · plain paper"
        busy={busy === "view"}
        disabled={disabled || (busy !== null && busy !== "view")}
        onClick={() => print("view")}
      />
      <ActionBtn
        icon={<Printer size={14} />}
        label={`Print ${lower} on pad`}
        hint="No header · for the printed pad"
        busy={busy === "pad"}
        disabled={disabled || (busy !== null && busy !== "pad")}
        onClick={() => print("pad")}
      />
      <ActionBtn
        icon={<Download size={14} />}
        label={`Download ${lower} (PDF)`}
        hint={hint ? `${hint} · letterhead` : "Letterhead"}
        busy={busy === "pdf"}
        disabled={disabled || (busy !== null && busy !== "pdf")}
        onClick={download}
      />
      <ActionBtn
        icon={<Mail size={14} />}
        label={`Email ${lower}…`}
        hint="PDF attached"
        disabled={disabled}
        onClick={() => setEmailOpen(true)}
      />
      {last && <p className="text-[11px] text-ink/55 px-1 leading-snug break-words">{last}</p>}
      {dialog}
    </div>
  );
}

// ─── Email dialog ───────────────────────────────────────────────────────────

function EmailDocumentDialog({
  open,
  onClose,
  docType,
  id,
  number,
  customerEmail,
  statementParams,
  onSent,
}: {
  open: boolean;
  onClose: () => void;
  docType: DocType;
  id: string;
  number: string;
  customerEmail?: string;
  statementParams?: { from: string; to: string };
  onSent: (row: DocumentEmailShape, rows: DocumentEmailShape[]) => void;
}) {
  if (!open) return null;
  // Remount per open so every open starts from fresh defaults.
  return (
    <EmailDocumentForm
      onClose={onClose}
      docType={docType}
      id={id}
      number={number}
      customerEmail={customerEmail}
      statementParams={statementParams}
      onSent={onSent}
    />
  );
}

function EmailDocumentForm({
  onClose,
  docType,
  id,
  number,
  customerEmail,
  statementParams,
  onSent,
}: {
  onClose: () => void;
  docType: DocType;
  id: string;
  number: string;
  customerEmail?: string;
  statementParams?: { from: string; to: string };
  onSent: (row: DocumentEmailShape, rows: DocumentEmailShape[]) => void;
}) {
  const toast = useToast();
  const uid = useId();
  const label = DOC_LABEL[docType];
  const [loading, setLoading] = useState(true);
  const [to, setTo] = useState<string[]>(customerEmail ? [customerEmail] : []);
  const [cc, setCc] = useState<string[]>([]);
  const [subject, setSubject] = useState(`${label} ${number}`.trim());
  const [message, setMessage] = useState("");
  const [history, setHistory] = useState<DocumentEmailShape[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.allSettled([
      djangoAdmin.documents.emailDefaults(docType, id),
      djangoAdmin.documents.sent(docType, id),
    ]).then(([d, s]) => {
      if (!alive) return;
      if (d.status === "fulfilled") {
        const v = d.value;
        if (v.to?.length) setTo(v.to);
        if (v.cc?.length) setCc(v.cc);
        if (v.subject) setSubject(v.subject);
        if (v.message) setMessage(v.message);
      }
      if (s.status === "fulfilled") setHistory(s.value);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [docType, id]);

  async function send() {
    setError(null);
    const bad = [...to, ...cc].filter((e) => !isValidEmail(e));
    if (!to.length) return setError("Add at least one recipient.");
    if (bad.length) return setError(`Check these addresses: ${bad.join(", ")}`);
    setSending(true);
    try {
      const row = await djangoAdmin.documents.send({
        doc_type: docType,
        id,
        to,
        cc,
        subject: subject.trim() || undefined,
        message: message.trim() || undefined,
        ...(statementParams ? { statement_params: statementParams } : {}),
      });
      toast.success(`${label} emailed`, `${number} → ${to.join(", ")}`);
      const rows = [row, ...history.filter((h) => h.id !== row.id)];
      onSent(row, rows);
      onClose();
    } catch (e) {
      const failed = e instanceof DjangoApiError && (e.status === 502 || e.code === "email_failed");
      const msg = failed
        ? "The mail server refused the message. Check the address or try again later."
        : errMsg(e);
      setError(msg);
      toast.error("Email not sent", msg);
    } finally {
      setSending(false);
    }
  }

  const last = lastSentLine(history);

  return (
    <AdminDialog
      open
      onClose={onClose}
      title={`Email ${label.toLowerCase()}`}
      description={number}
      wide
      footer={
        <>
          <button type="button" onClick={onClose} className={btn.secondary} disabled={sending}>
            Cancel
          </button>
          <button type="button" onClick={send} className={btn.primary} disabled={sending || loading}>
            {sending ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
            Send
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {loading && (
          <p className="text-[13px] text-ink/55 inline-flex items-center gap-2">
            <Loader2 size={13} className="animate-spin" /> Loading recipient…
          </p>
        )}
        <EmailListInput id={`${uid}-to`} label="To" value={to} onChange={setTo} required />
        <EmailListInput id={`${uid}-cc`} label="CC" value={cc} onChange={setCc} />
        <div>
          <label htmlFor={`${uid}-subject`} className={field.label}>
            Subject
          </label>
          <input
            id={`${uid}-subject`}
            className={field.input}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor={`${uid}-message`} className={field.label}>
            Message
          </label>
          <textarea
            id={`${uid}-message`}
            className={field.textarea}
            rows={6}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </div>
        <p className="text-[13px] text-ink/70 inline-flex items-center gap-2 break-all">
          <Paperclip size={14} className="shrink-0 text-ink/45" aria-hidden />
          Attached: {number || label}.pdf (letterhead)
        </p>
        {last && <p className="text-[12px] text-ink/55">{last}</p>}
        {error && (
          <p role="alert" className={field.error}>
            {error}
          </p>
        )}
      </div>
    </AdminDialog>
  );
}

/** Multiple email addresses as removable chips; Enter, comma or blur adds. */
function EmailListInput({
  id,
  label,
  value,
  onChange,
  required,
}: {
  id: string;
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
  required?: boolean;
}) {
  const [draft, setDraft] = useState("");

  function commit(raw = draft) {
    const add = splitEmails(raw).filter(
      (e) => !value.some((v) => v.toLowerCase() === e.toLowerCase()),
    );
    if (add.length) onChange([...value, ...add]);
    setDraft("");
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === "," || e.key === ";") {
      e.preventDefault();
      commit();
    } else if (e.key === "Backspace" && !draft && value.length) {
      onChange(value.slice(0, -1));
    }
  }

  return (
    <div>
      <label htmlFor={id} className={field.label}>
        {label}
        {required && <span className="text-rose-600 ml-1">*</span>}
      </label>
      <div className="min-h-10 px-2 py-1.5 bg-white border border-re-steel-300 focus-within:border-re-blue flex flex-wrap items-center gap-1.5">
        {value.map((e) => (
          <span
            key={e}
            className={cn(
              "inline-flex items-center gap-1 max-w-full pl-2 pr-1 h-7 text-[13px] rounded-sm",
              isValidEmail(e) ? "bg-re-steel-100 text-re-ink" : "bg-rose-50 text-rose-800 ring-1 ring-rose-200",
            )}
          >
            <span className="truncate">{e}</span>
            <button
              type="button"
              onClick={() => onChange(value.filter((v) => v !== e))}
              className="h-6 w-6 grid place-items-center text-ink/55 hover:text-navy"
              aria-label={`Remove ${e}`}
            >
              <X size={12} />
            </button>
          </span>
        ))}
        <input
          id={id}
          type="email"
          inputMode="email"
          autoComplete="email"
          multiple
          value={draft}
          onChange={(e) => {
            const v = e.target.value;
            if (/[,;]/.test(v)) commit(v);
            else setDraft(v);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => draft && commit()}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text");
            if (/[\s,;]/.test(text.trim())) {
              e.preventDefault();
              commit(draft + text);
            }
          }}
          placeholder={value.length ? "" : "name@company.com"}
          className="flex-1 min-w-[10rem] h-7 px-1 text-sm text-re-ink outline-none bg-transparent"
        />
      </div>
      <p className={field.hint}>Separate several addresses with a comma or Enter.</p>
    </div>
  );
}
