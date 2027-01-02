"use client";

import { useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { Check, Loader2 } from "lucide-react";
import type { SupplierCopy, SupplierLocale } from "@/content/supplier";
// Types only: this file must not pull zod into the Chinese page's bundle.
import type { SupplierErrorCode, SupplierField, SupplierType } from "@/lib/forms/supplier";
import { trackLead } from "@/lib/analytics";
import { describedBy, FormField, selectClass, textareaClass } from "@/components/rfq/FormField";
import { inputClass } from "@/components/ui/Input";
import { buttonClass } from "@/components/ui/button-styles";
import { cn } from "@/lib/utils";

type Errors = Partial<Record<SupplierField, SupplierErrorCode>>;
type FormResponse = { ok?: boolean; code?: SupplierErrorCode; reference?: string; fields?: Errors };
type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const focusOnMount = (el: HTMLElement | null) => el?.focus();

export interface SupplierFormProps {
  locale: SupplierLocale;
  copy: SupplierCopy["form"];
  thanks: SupplierCopy["thanks"];
  email: string;
  types: readonly SupplierType[];
  honeypot: string;
  files: { accept: string; extensions: readonly string[]; max: number; maxBytes: number };
}

/**
 * Supplier inquiry form. A plain multipart form that works without
 * JavaScript; with it, errors show next to the fields and the confirmation
 * appears in place. The rules are the HTML constraints plus the route
 * handler's schema, whose error codes are shown in the page's language.
 */
export function SupplierForm({ locale, copy, thanks, email, types, honeypot, files }: SupplierFormProps) {
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState("");
  const [sending, setSending] = useState(false);
  const [reference, setReference] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  const err = (k: SupplierField) => (errors[k] ? (copy.errors[errors[k]] ?? copy.errors.invalid) : undefined);

  function show(next: Errors) {
    setErrors(next);
    setFormError(copy.fixFields);
    // First invalid control in page order.
    const first = Array.from(formRef.current?.elements ?? []).find((el) => (el as Control).name in next);
    (first as HTMLElement | undefined)?.focus();
  }

  function check(form: HTMLFormElement): Errors {
    const found: Errors = {};
    for (const el of Array.from(form.elements) as Control[]) {
      if (!el.name || !el.validity || el.validity.valid) continue;
      found[el.name as SupplierField] = el.validity.valueMissing ? "required" : el.type === "email" ? "email_invalid" : "invalid";
    }
    const picked = Array.from((form.elements.namedItem("attachments") as HTMLInputElement).files ?? []);
    if (picked.length > files.max) found.attachments = "file_count";
    else if (picked.some((f) => !files.extensions.includes(f.name.split(".").pop()?.toLowerCase() ?? ""))) found.attachments = "file_type";
    else if (picked.some((f) => f.size > files.maxBytes)) found.attachments = "file_size";
    else if (picked.some((f) => f.size === 0)) found.attachments = "file_empty";
    return found;
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending) return;
    const form = e.currentTarget;
    const found = check(form);
    if (Object.keys(found).length) return show(found);
    setErrors({});
    setFormError("");
    setSending(true);
    try {
      const r = await fetch(form.action, { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } });
      const d = (await r.json().catch(() => ({}))) as FormResponse;
      if (r.ok && d.ok && d.reference) {
        trackLead("supplier", { reference: d.reference });
        setReference(d.reference);
        return;
      }
      if (d.fields && Object.keys(d.fields).length) return show(d.fields);
      setFormError((d.code && copy.errors[d.code]) || copy.errors.failed);
    } catch {
      setFormError(copy.errors.unavailable);
    } finally {
      setSending(false);
    }
  }

  if (reference) {
    return (
      // Focus moves here: the button that had it is gone.
      <div role="status" tabIndex={-1} ref={focusOnMount} className="border-t-[3px] border-re-stock-in bg-re-steel-50 p-5" data-testid="supplier-sent">
        <p className="flex items-center gap-2 font-semibold">
          <Check aria-hidden className="size-5 text-re-stock-in" />
          {thanks.title}
        </p>
        <p className="mt-1 text-[0.9375rem] text-re-steel-600">{thanks.body}</p>
        <p className="mt-3 text-[0.9375rem]">
          {thanks.reference} <span className="re-mono font-semibold">{reference}</span>
        </p>
        <button type="button" onClick={() => setReference("")} className={buttonClass({ variant: "link" }, "mt-3")}>
          {thanks.another}
        </button>
      </div>
    );
  }

  const row = (name: SupplierField, control: (a11y: { id: string; name: string; "aria-invalid": boolean; "aria-describedby": string | undefined }) => ReactNode, opts: { optional?: boolean } = {}) => {
    const id = `supplier-${name}`;
    return (
      <FormField id={id} label={copy.labels[name]} hint={copy.hints[name]} error={err(name)} optional={opts.optional} optionalLabel={copy.optional}>
        {control({ id, name, "aria-invalid": Boolean(errors[name]), "aria-describedby": describedBy(id, err(name), Boolean(copy.hints[name])) })}
      </FormField>
    );
  };
  const text = (name: SupplierField, props: ComponentProps<"input">) =>
    row(name, (a11y) => <input {...a11y} className={inputClass} {...props} />, { optional: !props.required });

  return (
    // No noValidate: the browser's own checks also cover visitors without JS.
    <form
      name="supplier-form"
      ref={formRef}
      action={`/api/supplier-inquiry?lang=${locale}`}
      method="post"
      encType="multipart/form-data"
      onSubmit={onSubmit}
      onInvalidCapture={(e) => {
        // Replace the browser's bubbles (in the browser's language) with ours.
        e.preventDefault();
        if (formRef.current) show(check(formRef.current));
      }}
      className="relative space-y-5"
      data-testid="supplier-form"
    >
      <div className="grid gap-5 sm:grid-cols-2">
        {text("company_name", { required: true, maxLength: 200, autoComplete: "organization" })}
        {row("supplier_type", (a11y) => (
          <select {...a11y} required defaultValue="" className={selectClass}>
            <option value="" disabled>
              {copy.choose}
            </option>
            {types.map((k) => (
              <option key={k} value={k}>
                {copy.types[k]}
              </option>
            ))}
          </select>
        ))}
        {text("contact_name", { required: true, maxLength: 120, autoComplete: "name" })}
        {text("country", { required: true, maxLength: 80, autoComplete: "country-name" })}
        {text("email", { required: true, type: "email", maxLength: 254, inputMode: "email", autoComplete: "email" })}
        {text("phone", { type: "tel", maxLength: 40, autoComplete: "tel" })}
        {text("wechat_id", { maxLength: 64, autoComplete: "off", autoCapitalize: "none", spellCheck: false })}
        {/* type=text: "example.com" without https:// is fine. */}
        {text("company_website", { maxLength: 290, inputMode: "url", autoComplete: "url", autoCapitalize: "none", spellCheck: false })}
      </div>
      {text("product_categories", { required: true, maxLength: 500 })}
      {row("message", (a11y) => <textarea {...a11y} rows={5} maxLength={5000} className={textareaClass} />, { optional: true })}
      {row(
        "attachments",
        (a11y) => (
          <input
            {...a11y}
            type="file"
            multiple
            accept={files.accept}
            className={cn(
              "block w-full min-w-0 rounded-re border border-dashed border-re-steel-500 p-3 text-[0.9375rem]",
              "file:mr-3 file:h-11 file:cursor-pointer file:border file:border-re-ink file:bg-re-paper file:px-4 file:text-sm file:font-semibold",
            )}
          />
        ),
        { optional: true },
      )}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Leave this empty
          <input name={honeypot} tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      {formError && (
        <p role="alert" className="border-l-[3px] border-re-red px-3 py-2 text-[0.875rem] font-semibold text-re-red-text">
          {formError}
        </p>
      )}
      <p className="text-[0.8125rem] text-re-steel-600">{copy.privacy}</p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <button type="submit" disabled={sending} className={buttonClass({ variant: "primary", size: "lg" })}>
          {sending && <Loader2 aria-hidden className="animate-spin" />}
          {sending ? copy.sending : copy.submit}
        </button>
        <p className="text-[0.9375rem]">
          {copy.emailInstead}{" "}
          <a href={`mailto:${email}`} className="font-semibold break-all text-re-blue hover:underline">
            {email}
          </a>
        </p>
      </div>
    </form>
  );
}
