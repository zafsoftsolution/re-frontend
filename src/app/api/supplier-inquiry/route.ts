import { NextResponse, type NextRequest } from "next/server";
import { callDjango, checkContentLength, clientIp, drfErrors, filesFromForm, forwardHeaders, RFQ_MAX_BODY, sameOrigin } from "@/lib/forms/forward";
import { checkFiles, fieldErrors } from "@/lib/forms/schemas";
import {
  djangoSupplierBody,
  SUPPLIER_HONEYPOT,
  SUPPLIER_REFERENCE,
  supplierFields,
  supplierFieldsFromDjango,
  supplierLocale,
  supplierSchema,
  supplierThanksPath,
  type SupplierErrorCode,
  type SupplierField,
} from "@/lib/forms/supplier";

type Reply = { ok: true; reference: string } | { ok: false; code: SupplierErrorCode; fields?: Partial<Record<SupplierField, SupplierErrorCode>> };

/**
 * POST /api/supplier-inquiry?lang=en|zh-cn: supplier form → Django
 * POST /api/site/supplier-inquiries/ (never the RFQ or contact endpoints).
 *
 * JSON for the JS form (Accept: application/json); 303 to the noindex
 * …/supplier-partnership/thanks page for the plain <form>. The language is in
 * the query so requests refused before the body is read still land on the
 * right page. As with RFQs the visitor's IP is forwarded and the internal
 * secret is not, so the backend's per-visitor throttle applies.
 */
export async function POST(request: NextRequest) {
  const locale = supplierLocale(request.nextUrl.searchParams.get("lang"));
  const wantsJson = (request.headers.get("accept") ?? "").includes("application/json");

  const reply = (status: number, body: Reply) => {
    if (wantsJson) return NextResponse.json(body, { status });
    const query = body.ok ? `ref=${body.reference}` : `error=${body.code}`;
    // Relative: independent of the host Next sees behind the proxy.
    return new NextResponse(null, { status: 303, headers: { Location: `${supplierThanksPath(locale)}?${query}` } });
  };

  if (!sameOrigin(request.headers, request.url)) return reply(403, { ok: false, code: "failed" });
  const size = checkContentLength(request.headers, RFQ_MAX_BODY, { requireLength: true });
  if (size !== "ok") return reply(size === "too_large" ? 413 : 411, { ok: false, code: size === "too_large" ? "too_large" : "failed" });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return reply(400, { ok: false, code: "failed" });
  }
  const trap = form.get(SUPPLIER_HONEYPOT);
  if (trap !== null && (typeof trap !== "string" || trap.trim())) return reply(400, { ok: false, code: "failed" });

  const parsed = supplierSchema.safeParse(supplierFields(form));
  const fields = (parsed.success ? {} : fieldErrors(parsed.error)) as Partial<Record<SupplierField, SupplierErrorCode>>;
  const files = filesFromForm(form);
  const fileError = checkFiles(files)[0]?.code;
  if (fileError) fields.attachments = fileError;
  if (!parsed.success || fileError) return reply(422, { ok: false, code: parsed.success && fileError ? fileError : "validation", fields });

  let res;
  try {
    res = await callDjango<Record<string, unknown>>("/site/supplier-inquiries/", {
      headers: forwardHeaders({ locale: "en", ip: clientIp(request.headers), userAgent: request.headers.get("user-agent") }),
      body: djangoSupplierBody(parsed.data, files, locale),
      timeoutMs: 45_000,
    });
  } catch {
    return reply(502, { ok: false, code: "unavailable" });
  }

  if (res.ok) {
    const reference = typeof res.data.reference === "string" ? res.data.reference : "";
    if (!SUPPLIER_REFERENCE.test(reference)) return reply(502, { ok: false, code: "unavailable" });
    return reply(201, { ok: true, reference });
  }
  if (res.status === 429) return reply(429, { ok: false, code: "throttled" });
  if (res.status >= 400 && res.status < 500) {
    const mapped = supplierFieldsFromDjango(drfErrors(res.data));
    const known = Object.keys(mapped).length > 0;
    return reply(422, { ok: false, code: mapped.attachments ? "file_rejected" : known ? "validation" : "failed", fields: mapped });
  }
  return reply(502, { ok: false, code: "unavailable" });
}
