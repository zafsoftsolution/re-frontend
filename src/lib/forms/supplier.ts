/**
 * Supplier inquiry form (/supplier-partnership and its Chinese version):
 * validation and request/response mapping for POST /api/supplier-inquiry.
 * Kept apart from the RFQ and contact schemas: other audience, other rules
 * (any country's phone format, the site address is a real field).
 */
import { z } from "zod";
import type { SupplierLocale } from "@/content/supplier";

export const SUPPLIER_TYPES = ["manufacturer", "trading", "exporter", "other"] as const;
export type SupplierType = (typeof SUPPLIER_TYPES)[number];

/** Form control names (also the keys of field errors). */
export type SupplierField =
  | "company_name"
  | "contact_name"
  | "country"
  | "supplier_type"
  | "email"
  | "phone"
  | "wechat_id"
  | "company_website"
  | "product_categories"
  | "message"
  | "attachments";

export type SupplierErrorCode =
  | "required"
  | "email_invalid"
  | "phone_invalid"
  | "website_invalid"
  | "too_long"
  | "invalid"
  | "file_type"
  | "file_size"
  | "file_empty"
  | "file_count"
  | "file_rejected"
  // Whole-request errors.
  | "validation"
  | "too_large"
  | "throttled"
  | "unavailable"
  | "failed";

/** Honeypot field name, same as the backend's HONEYPOT_FIELD. */
export const SUPPLIER_HONEYPOT = "subject_line";

const line = (max: number) =>
  z
    .string()
    .transform((v) => v.replace(/\s+/g, " ").trim())
    .pipe(z.string().max(max, "too_long"));
const required = (max: number) => line(max).refine((v) => v !== "", "required");

function isWebsite(v: string): boolean {
  if (/\s/.test(v)) return false;
  try {
    const u = new URL(v.includes("://") ? v : `https://${v}`);
    return /^https?:$/.test(u.protocol) && u.hostname.includes(".");
  } catch {
    return false;
  }
}

export const supplierSchema = z.object({
  company_name: required(200),
  contact_name: required(120),
  country: required(80),
  supplier_type: z.enum(SUPPLIER_TYPES, "required"),
  email: required(254).refine((v) => v === "" || z.email().safeParse(v).success, "email_invalid"),
  phone: line(40).refine((v) => v === "" || (v.match(/\d/g) ?? []).length >= 5, "phone_invalid"),
  wechat_id: line(64),
  company_website: line(290).refine((v) => v === "" || isWebsite(v), "website_invalid"),
  product_categories: required(500),
  message: z.string().trim().max(5000, "too_long"),
});
export type SupplierValues = z.output<typeof supplierSchema>;

export function supplierLocale(v: unknown): SupplierLocale {
  return v === "zh-cn" ? "zh-cn" : "en";
}

/** Text fields of a posted form, missing ones as "". */
export function supplierFields(form: FormData): Record<keyof SupplierValues, string> {
  const out = {} as Record<keyof SupplierValues, string>;
  for (const k of Object.keys(supplierSchema.shape) as (keyof SupplierValues)[]) {
    const v = form.get(k);
    out[k] = typeof v === "string" ? v : "";
  }
  return out;
}

/** Validated inquiry → Django multipart body. */
export function djangoSupplierBody(v: SupplierValues, files: File[], locale: SupplierLocale): FormData {
  const { company_website, ...rest } = v;
  const fd = new FormData();
  for (const [k, value] of Object.entries(rest)) fd.append(k, value);
  fd.append("website", company_website);
  fd.append("locale", locale);
  for (const f of files) fd.append("attachments", f, f.name);
  return fd;
}

/** Django field errors → form field codes (its messages are English only). */
export function supplierFieldsFromDjango(errors: Record<string, string[]>): Partial<Record<SupplierField, SupplierErrorCode>> {
  const out: Partial<Record<SupplierField, SupplierErrorCode>> = {};
  const invalid: Partial<Record<SupplierField, SupplierErrorCode>> = {
    email: "email_invalid",
    phone: "phone_invalid",
    company_website: "website_invalid",
    attachments: "file_rejected",
  };
  for (const key of Object.keys(errors)) {
    const field = (key === "website" ? "company_website" : key) as SupplierField;
    if (field === "attachments" || Object.hasOwn(supplierSchema.shape, field)) out[field] = invalid[field] ?? "invalid";
  }
  return out;
}

export const SUPPLIER_REFERENCE = /^SUP-[0-9A-F]{10}$/;

/** Site paths of the page and of its no-JS result page. */
export const supplierPath = (locale: SupplierLocale) => (locale === "zh-cn" ? "/zh-cn/supplier-partnership" : "/supplier-partnership");
export const supplierThanksPath = (locale: SupplierLocale) => `${supplierPath(locale)}/thanks`;

/** Whole-request codes a no-JS visitor can land on the thanks page with. */
const RESULT_CODES = ["validation", "too_large", "throttled", "unavailable", "failed", "file_type", "file_size", "file_empty", "file_count", "file_rejected"] as const satisfies readonly SupplierErrorCode[];

export type SupplierResult = { ok: true; reference: string } | { ok: false; code: (typeof RESULT_CODES)[number] };

/**
 * Reads the thanks page's query. Only a well-formed reference counts as
 * success, so opening the bare URL never claims an inquiry was received.
 */
export function supplierResult(query: { ref?: string | string[]; error?: string | string[] }): SupplierResult {
  const one = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v) ?? "";
  const code = RESULT_CODES.find((c) => c === one(query.error));
  const reference = one(query.ref);
  if (!one(query.error) && SUPPLIER_REFERENCE.test(reference)) return { ok: true, reference };
  return { ok: false, code: code ?? "failed" };
}
