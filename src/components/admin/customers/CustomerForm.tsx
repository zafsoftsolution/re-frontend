"use client";

/**
 * Customer create / edit form (full page) and the minimal quick-create
 * dialog used from the sales-order builder.
 *
 * Type switch (Individual / Company) changes the field set; phone is
 * validated with libphonenumber (any country, Bangladesh default); a debounced `check-duplicates` call
 * shows likely matches with "open existing" links, and an exact phone / BIN
 * clash refused by the server can be overridden with "Create anyway".
 */

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ExternalLink, Loader2, Plus, Star, Trash2, X } from "lucide-react";
import AdminDialog from "@/components/admin/ui/AdminDialog";
import { djangoAdmin, type AdminUserShape, type PaginatedResponse } from "@/lib/django-admin";
import { cn } from "@/lib/utils";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { formatPhone, isValidPhone } from "@/lib/phone";
import {
  CUSTOMER_STATUS_LABEL,
  EMPTY_ADDRESS,
  SEGMENT_LABEL,
  apiErrorMessage,
  apiFieldErrors,
  customersApi,
  isDuplicateError,
  useApi,
  type CustomerAddress,
  type CustomerContact,
  type CustomerContactInput,
  type CustomerDetail,
  type CustomerInput,
  type CustomerSegment,
  type CustomerStatus,
  type CustomerType,
  type DuplicateMatch,
} from "@/lib/customers";
import { Card, ErrorBlock, FieldError, Label, TypeBadge, btnCls, inputCls } from "./CustomerBits";

// ─── Duplicate check ────────────────────────────────────────────────────────

export function useDuplicateCheck(
  q: { phone: string; email: string; bin: string; name: string },
  excludeId?: string,
) {
  const phone = q.phone.trim();
  const email = q.email.trim();
  const bin = q.bin.trim();
  const name = q.name.trim().length >= 3 ? q.name.trim() : "";
  const key = [phone, email, bin, name].join("|");
  const empty = !phone && !email && !bin && !name;
  const [result, setResult] = useState<{ key: string; matches: DuplicateMatch[] }>({ key: "", matches: [] });

  useEffect(() => {
    if (empty) return;
    let cancelled = false;
    const t = setTimeout(() => {
      customersApi.checkDuplicates({ phone, email, bin, name }).then(
        (matches) => {
          if (!cancelled) setResult({ key, matches });
        },
        () => {
          if (!cancelled) setResult({ key, matches: [] });
        },
      );
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [key, empty, phone, email, bin, name]);

  const matches = empty ? [] : result.matches.filter((m) => m.id !== excludeId);
  return { matches, checking: !empty && result.key !== key };
}

function reasonLabel(r: string): string {
  const map: Record<string, string> = {
    phone: "same phone",
    email: "same email",
    bin: "same BIN",
    bin_number: "same BIN",
    name: "similar name",
  };
  return map[r] ?? r;
}

export function DuplicatePanel({
  matches,
  checking,
  forceAllowed,
  force,
  onForce,
}: {
  matches: DuplicateMatch[];
  checking?: boolean;
  /** Show the "Create anyway" switch (after the server refused). */
  forceAllowed?: boolean;
  force?: boolean;
  onForce?: (v: boolean) => void;
}) {
  if (matches.length === 0 && !forceAllowed) {
    return checking ? (
      <p className="text-[12px] text-ink/45 flex items-center gap-1.5" aria-live="polite">
        <Loader2 size={12} className="animate-spin" aria-hidden /> Checking for existing customers…
      </p>
    ) : null;
  }
  return (
    <div role="status" aria-live="polite" className="rounded-md ring-1 ring-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <p className="font-medium flex items-center gap-2">
        <AlertTriangle size={14} aria-hidden />
        Possible duplicate{matches.length === 1 ? "" : "s"} — open the existing customer instead?
      </p>
      <ul className="mt-2 space-y-1.5">
        {matches.slice(0, 5).map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link
              href={`/admin/customers/${m.id}`}
              target="_blank"
              className="inline-flex items-center gap-1 text-navy font-medium hover:underline"
            >
              {m.name}
              <ExternalLink size={11} aria-hidden />
              <span className="sr-only">(opens in a new tab)</span>
            </Link>
            <span className="text-[11px] tabular text-amber-900/70">
              {m.customer_number}
              {m.phone ? ` · ${formatPhone(m.phone)}` : ""}
              {m.bin_number ? ` · BIN ${m.bin_number}` : ""}
            </span>
            <TypeBadge type={m.customer_type} />
            {m.reasons.length > 0 && (
              <span className="text-[11px] text-amber-900/80">({m.reasons.map(reasonLabel).join(", ")})</span>
            )}
          </li>
        ))}
      </ul>
      {forceAllowed && onForce && (
        <label className="mt-3 flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={!!force} onChange={(e) => onForce(e.target.checked)} />
          It&apos;s a different customer — create anyway
        </label>
      )}
    </div>
  );
}

// ─── Full form ──────────────────────────────────────────────────────────────

type ContactDraft = CustomerContactInput & { key: string; id?: string };

function rid() {
  return Math.random().toString(36).slice(2, 10);
}

function contactDraft(c?: CustomerContact): ContactDraft {
  return {
    key: rid(),
    id: c?.id,
    name: c?.name ?? "",
    designation: c?.designation ?? "",
    phone: c?.phone ?? "",
    email: c?.email ?? "",
    is_primary: c?.is_primary ?? false,
    receives_statements: c?.receives_statements ?? false,
    notes: c?.notes ?? "",
  };
}

function sameAddress(a: CustomerAddress, b: CustomerAddress) {
  return (Object.keys(EMPTY_ADDRESS) as (keyof CustomerAddress)[]).every(
    (k) => (a[k] || "").trim() === (b[k] || "").trim(),
  );
}

export default function CustomerForm({
  initial,
  onSaved,
  onCancel,
}: {
  initial?: CustomerDetail;
  onSaved: (c: CustomerDetail) => void;
  onCancel: () => void;
}) {
  const uid = useId();
  const editing = !!initial;
  const [type, setType] = useState<CustomerType>(initial?.customer_type ?? "company");
  const [name, setName] = useState(initial?.name ?? "");
  const [tradeName, setTradeName] = useState(initial?.trade_name ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [altPhone, setAltPhone] = useState(initial?.alt_phone ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");
  const [website, setWebsite] = useState(initial?.website ?? "");
  const [bin, setBin] = useState(initial?.bin_number ?? "");
  const [tin, setTin] = useState(initial?.tin_number ?? "");
  const [tradeLicense, setTradeLicense] = useState(initial?.trade_license_no ?? "");
  const [nid, setNid] = useState(initial?.nid_number ?? "");
  const [billing, setBilling] = useState<CustomerAddress>(initial?.billing_address ?? { ...EMPTY_ADDRESS });
  const [shipping, setShipping] = useState<CustomerAddress>(initial?.shipping_address ?? { ...EMPTY_ADDRESS });
  const [shipSame, setShipSame] = useState(
    initial ? sameAddress(initial.billing_address, initial.shipping_address) : true,
  );
  const [segment, setSegment] = useState<CustomerSegment | "">(initial?.segment ?? "");
  const [status, setStatus] = useState<CustomerStatus>(initial?.status ?? "active");
  const [creditLimit, setCreditLimit] = useState(initial?.credit_limit ?? "");
  const [terms, setTerms] = useState(initial ? String(initial.payment_terms_days) : "");
  const [openingBalance, setOpeningBalance] = useState(
    initial && Number(initial.opening_balance) !== 0 ? initial.opening_balance : "",
  );
  const [openingDate, setOpeningDate] = useState(initial?.opening_balance_date ?? "");
  const [manager, setManager] = useState(initial?.account_manager?.id ?? "");
  const [tags, setTags] = useState<string[]>(initial?.tags ?? []);
  const [tagInput, setTagInput] = useState("");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [contacts, setContacts] = useState<ContactDraft[]>(
    initial?.contacts.length ? initial.contacts.map(contactDraft) : [],
  );

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [dupRefused, setDupRefused] = useState(false);
  const [force, setForce] = useState(false);
  const [saving, setSaving] = useState(false);

  const dup = useDuplicateCheck(
    { phone, email, bin: type === "company" ? bin : "", name },
    initial?.id,
  );

  const staff = useApi("staff-users", () =>
    djangoAdmin.users
      .list({ account_type: "staff", ordering: "first_name" })
      .then((d) => (d as PaginatedResponse<AdminUserShape>).results ?? (d as unknown as AdminUserShape[])),
  );

  const fid = (k: string) => `${uid}-${k}`;

  function validate(): Record<string, string> {
    const e: Record<string, string> = {};
    if (!name.trim()) e.name = type === "company" ? "Legal name is required." : "Name is required.";
    if (!phone.trim()) e.phone = "Phone is required.";
    else if (!isValidPhone(phone)) e.phone = "Enter a valid phone number, e.g. 01711-123456.";
    if (altPhone.trim() && !isValidPhone(altPhone)) e.alt_phone = "Not a valid phone number.";
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) e.email = "Not a valid email.";
    if (creditLimit !== "" && Number(creditLimit) < 0) e.credit_limit = "Can't be negative.";
    if (terms !== "" && (!Number.isInteger(Number(terms)) || Number(terms) < 0))
      e.payment_terms_days = "Whole days, 0 or more.";
    if (openingBalance !== "" && Number(openingBalance) !== 0 && !openingDate)
      e.opening_balance_date = "Date the opening balance applies from.";
    contacts.forEach((c, i) => {
      if (!c.name.trim() && (c.phone.trim() || c.email.trim())) e[`contact-${i}-name`] = "Name required.";
      if (c.phone.trim() && !isValidPhone(c.phone)) e[`contact-${i}-phone`] = "Invalid number.";
    });
    return e;
  }

  async function syncContacts(customerId: string) {
    const drafts = type === "company" ? contacts.filter((c) => c.name.trim()) : [];
    const before = initial?.contacts ?? [];
    const keep = new Set(drafts.map((d) => d.id).filter(Boolean));
    const failures: string[] = [];
    for (const old of before) {
      if (!keep.has(old.id)) {
        await customersApi.contacts.remove(customerId, old.id).catch(() => failures.push(old.name));
      }
    }
    for (const d of drafts) {
      const payload: CustomerContactInput = {
        name: d.name.trim(),
        designation: d.designation.trim(),
        phone: d.phone.trim(),
        email: d.email.trim(),
        is_primary: d.is_primary,
        receives_statements: d.receives_statements,
        notes: d.notes.trim(),
      };
      if (d.id) {
        const old = before.find((b) => b.id === d.id);
        const changed =
          !old ||
          (Object.keys(payload) as (keyof CustomerContactInput)[]).some((k) => payload[k] !== old[k]);
        if (changed) await customersApi.contacts.update(customerId, d.id, payload).catch(() => failures.push(d.name));
      } else {
        await customersApi.contacts.create(customerId, payload).catch(() => failures.push(d.name));
      }
    }
    return failures;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = validate();
    setErrors(v);
    setSubmitError(null);
    if (Object.keys(v).length) {
      const first = Object.keys(v)[0];
      document.getElementById(fid(first))?.focus();
      return;
    }
    const input: CustomerInput = {
      customer_type: type,
      name: name.trim(),
      trade_name: type === "company" ? tradeName.trim() : "",
      phone: phone.trim(),
      alt_phone: altPhone.trim(),
      email: email.trim(),
      website: type === "company" ? website.trim() : "",
      bin_number: type === "company" ? bin.trim() : "",
      tin_number: tin.trim(),
      trade_license_no: type === "company" ? tradeLicense.trim() : "",
      nid_number: type === "individual" ? nid.trim() : "",
      billing_address: billing,
      shipping_address: shipSame ? billing : shipping,
      segment,
      status,
      credit_limit: creditLimit === "" ? null : String(creditLimit),
      opening_balance: openingBalance === "" ? "0" : String(openingBalance),
      opening_balance_date: openingDate || null,
      account_manager: manager || null,
      tags,
      notes: notes.trim(),
    };
    if (terms !== "") input.payment_terms_days = Number(terms);
    if (!editing && force) input.force = true;

    setSaving(true);
    try {
      const saved = editing ? await customersApi.update(initial.id, input) : await customersApi.create(input);
      const failures = await syncContacts(saved.id);
      if (failures.length) {
        setSubmitError(`Saved, but these contacts couldn't be saved: ${failures.join(", ")}. Fix them on the Contacts tab.`);
      }
      onSaved(saved);
    } catch (err) {
      if (!editing && isDuplicateError(err)) setDupRefused(true);
      setErrors(apiFieldErrors(err));
      setSubmitError(apiErrorMessage(err, "Couldn't save the customer."));
    } finally {
      setSaving(false);
    }
  }

  function setContact(key: string, patch: Partial<ContactDraft>) {
    setContacts((prev) =>
      prev.map((c) => {
        if (patch.is_primary && c.key !== key) return { ...c, is_primary: false };
        return c.key === key ? { ...c, ...patch } : c;
      }),
    );
  }

  function addTag() {
    const t = tagInput.trim().replace(/,$/, "");
    if (t && !tags.includes(t)) setTags([...tags, t]);
    setTagInput("");
  }

  const text = (
    key: string,
    label: string,
    value: string,
    set: (v: string) => void,
    opts: { required?: boolean; type?: string; hint?: string; className?: string; placeholder?: string; inputMode?: "tel" | "email" | "url" | "numeric" } = {},
  ) => (
    <div className={opts.className}>
      <Label htmlFor={fid(key)} required={opts.required}>
        {label}
      </Label>
      <input
        id={fid(key)}
        type={opts.type ?? "text"}
        inputMode={opts.inputMode}
        value={value}
        placeholder={opts.placeholder}
        onChange={(e) => set(e.target.value)}
        aria-invalid={!!errors[key]}
        aria-describedby={errors[key] ? fid(`${key}-err`) : opts.hint ? fid(`${key}-hint`) : undefined}
        className={cn(inputCls, errors[key] && "border-rose-400")}
        autoComplete="off"
      />
      {opts.hint && !errors[key] && (
        <p id={fid(`${key}-hint`)} className="mt-1 text-[11px] text-ink/45">
          {opts.hint}
        </p>
      )}
      <FieldError id={fid(`${key}-err`)}>{errors[key]}</FieldError>
    </div>
  );

  const phoneField = (key: string, label: string, value: string, set: (v: string) => void, opts: { required?: boolean } = {}) => (
    <div>
      <Label htmlFor={fid(key)} required={opts.required}>
        {label}
      </Label>
      <PhoneInput
        id={fid(key)}
        value={value}
        onChange={set}
        invalid={!!errors[key]}
        aria-describedby={errors[key] ? fid(`${key}-err`) : undefined}
        inputClassName={cn(inputCls, errors[key] && "border-rose-400")}
      />
      <FieldError id={fid(`${key}-err`)}>{errors[key]}</FieldError>
    </div>
  );

  const addressFields = (a: CustomerAddress, set: (a: CustomerAddress) => void, prefix: string) => (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {text(`${prefix}-line1`, "Address line 1", a.line1, (v) => set({ ...a, line1: v }), { className: "sm:col-span-2", placeholder: "House / road / factory" })}
      {text(`${prefix}-line2`, "Address line 2", a.line2, (v) => set({ ...a, line2: v }), { className: "sm:col-span-2" })}
      {text(`${prefix}-area`, "Area / thana", a.area, (v) => set({ ...a, area: v }))}
      {text(`${prefix}-city`, "City", a.city, (v) => set({ ...a, city: v }))}
      {text(`${prefix}-district`, "District", a.district, (v) => set({ ...a, district: v }))}
      {text(`${prefix}-postcode`, "Postcode", a.postcode, (v) => set({ ...a, postcode: v }), { inputMode: "numeric" })}
    </div>
  );

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      {submitError && <ErrorBlock message={submitError} />}

      {/* Type */}
      <div role="radiogroup" aria-label="Customer type" className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
        {(
          [
            ["company", "Company", "Garment factory or business — legal name, BIN, contacts"],
            ["individual", "Individual", "Mechanic, technician or walk-in buyer"],
          ] as const
        ).map(([k, title, hint]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={type === k}
            onClick={() => setType(k)}
            className={cn(
              "text-left rounded-lg p-4 ring-1 bg-white transition-colors",
              type === k ? "ring-2 ring-navy" : "ring-[var(--jmn-line)] hover:ring-navy/30",
            )}
          >
            <span className="flex items-center gap-2">
              <span
                className={cn(
                  "h-4 w-4 rounded-full ring-1 grid place-items-center",
                  type === k ? "ring-navy" : "ring-ink/25",
                )}
                aria-hidden
              >
                {type === k && <span className="h-2 w-2 rounded-full bg-navy" />}
              </span>
              <span className="text-sm font-medium text-navy">{title}</span>
            </span>
            <span className="block mt-1 ml-6 text-[12px] text-ink/55">{hint}</span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-6 items-start">
        <div className="space-y-6 min-w-0">
          <Card title={type === "company" ? "Company" : "Person"}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {text("name", type === "company" ? "Legal name" : "Full name", name, setName, {
                required: true,
                className: type === "company" ? "" : "sm:col-span-2",
              })}
              {type === "company" &&
                text("trade_name", "Trade name", tradeName, setTradeName, { hint: "Name on the factory gate, if different" })}
              {phoneField("phone", "Phone", phone, setPhone, { required: true })}
              {phoneField("alt_phone", "Alternate phone", altPhone, setAltPhone)}
              {text("email", "Email", email, setEmail, { type: "email", inputMode: "email" })}
              {type === "company"
                ? text("website", "Website", website, setWebsite, { inputMode: "url" })
                : text("nid_number", "NID", nid, setNid, { hint: "Staff-only. Never printed or shown publicly." })}
            </div>
            <div className="mt-4">
              <DuplicatePanel
                matches={dup.matches}
                checking={dup.checking}
                forceAllowed={dupRefused}
                force={force}
                onForce={setForce}
              />
            </div>
          </Card>

          {type === "company" && (
            <Card title="Tax & registration">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {text("bin_number", "BIN (VAT)", bin, setBin)}
                {text("tin_number", "e-TIN", tin, setTin)}
                {text("trade_license_no", "Trade licence #", tradeLicense, setTradeLicense)}
              </div>
            </Card>
          )}

          {type === "company" && (
            <Card
              title={`Contacts (${contacts.length})`}
              actions={
                <button
                  type="button"
                  onClick={() =>
                    setContacts((p) => [...p, { ...contactDraft(), is_primary: p.length === 0 }])
                  }
                  className={btnCls.secondary}
                >
                  <Plus size={14} aria-hidden /> Add contact
                </button>
              }
            >
              {contacts.length === 0 ? (
                <p className="text-sm text-ink/50">
                  Add the people you deal with — purchase manager, accounts, store keeper.
                </p>
              ) : (
                <ul className="space-y-3">
                  {contacts.map((c, i) => (
                    <li key={c.key} className="rounded-md ring-1 ring-[var(--jmn-line)] p-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        {text(`contact-${i}-name`, "Name", c.name, (v) => setContact(c.key, { name: v }))}
                        {text(`contact-${i}-designation`, "Designation", c.designation, (v) => setContact(c.key, { designation: v }))}
                        {phoneField(`contact-${i}-phone`, "Phone", c.phone, (v) => setContact(c.key, { phone: v }))}
                        {text(`contact-${i}-email`, "Email", c.email, (v) => setContact(c.key, { email: v }), { type: "email" })}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-4 text-[13px] text-ink/75">
                        <label className="inline-flex items-center gap-2">
                          <input
                            type="radio"
                            name={fid("primary")}
                            checked={c.is_primary}
                            onChange={() => setContact(c.key, { is_primary: true })}
                          />
                          <Star size={12} className={c.is_primary ? "text-gold" : "text-ink/30"} aria-hidden />
                          Primary
                        </label>
                        <label className="inline-flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={c.receives_statements}
                            onChange={(e) => setContact(c.key, { receives_statements: e.target.checked })}
                          />
                          Receives statements
                        </label>
                        <button
                          type="button"
                          onClick={() => setContacts((p) => p.filter((x) => x.key !== c.key))}
                          className="ml-auto inline-flex items-center gap-1 text-rose-700 hover:text-rose-900 text-[12px]"
                        >
                          <Trash2 size={12} aria-hidden /> Remove
                          <span className="sr-only">contact {c.name}</span>
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          <Card title="Addresses">
            <p className="text-[11px] tracking-[0.16em] uppercase text-ink/50 mb-2">Billing</p>
            {addressFields(billing, setBilling, "billing")}
            <label className="mt-4 flex items-center gap-2 text-sm text-ink/80">
              <input type="checkbox" checked={shipSame} onChange={(e) => setShipSame(e.target.checked)} />
              Shipping address same as billing
            </label>
            {!shipSame && (
              <div className="mt-4">
                <p className="text-[11px] tracking-[0.16em] uppercase text-ink/50 mb-2">Shipping / delivery</p>
                {addressFields(shipping, setShipping, "shipping")}
              </div>
            )}
          </Card>
        </div>

        {/* Right column */}
        <div className="space-y-6 xl:sticky xl:top-4">
          <Card title="Credit & terms">
            <div className="grid grid-cols-2 gap-3">
              {text("credit_limit", "Credit limit (৳)", creditLimit ?? "", setCreditLimit, {
                type: "number",
                hint: "Blank = no limit",
              })}
              {text("payment_terms_days", "Terms (days)", terms, setTerms, {
                type: "number",
                hint: editing ? undefined : type === "company" ? "Blank = site default" : "Blank = 0 (cash)",
              })}
              {text("opening_balance", "Opening balance (৳)", openingBalance, setOpeningBalance, {
                type: "number",
                hint: "+ they owe us · − advance",
              })}
              {text("opening_balance_date", "As of", openingDate ?? "", setOpeningDate, { type: "date" })}
              <div>
                <Label htmlFor={fid("status")}>Status</Label>
                <select
                  id={fid("status")}
                  value={status}
                  onChange={(e) => setStatus(e.target.value as CustomerStatus)}
                  className={inputCls}
                >
                  {(Object.keys(CUSTOMER_STATUS_LABEL) as CustomerStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {CUSTOMER_STATUS_LABEL[s]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor={fid("segment")}>Segment</Label>
                <select
                  id={fid("segment")}
                  value={segment}
                  onChange={(e) => setSegment(e.target.value as CustomerSegment | "")}
                  className={inputCls}
                >
                  <option value="">—</option>
                  {(Object.keys(SEGMENT_LABEL) as CustomerSegment[]).map((s) => (
                    <option key={s} value={s}>
                      {SEGMENT_LABEL[s]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {status !== "active" && (
              <p className="mt-3 text-[12px] text-amber-800 bg-amber-50 ring-1 ring-amber-200 rounded px-3 py-2">
                New sales orders for this customer are refused unless an admin overrides the hold.
              </p>
            )}
          </Card>

          <Card title="Account">
            <div className="space-y-3">
              <div>
                <Label htmlFor={fid("manager")}>Account manager</Label>
                <select
                  id={fid("manager")}
                  value={manager}
                  onChange={(e) => setManager(e.target.value)}
                  className={inputCls}
                >
                  <option value="">— None —</option>
                  {initial?.account_manager &&
                    !(staff.data ?? []).some((u) => u.id === initial.account_manager?.id) && (
                      <option value={initial.account_manager.id}>{initial.account_manager.name || "Current"}</option>
                    )}
                  {(staff.data ?? []).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name || u.email}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor={fid("tags")}>Tags</Label>
                <div className="flex flex-wrap gap-1.5 mb-1.5">
                  {tags.map((t) => (
                    <span key={t} className="inline-flex items-center gap-1 pl-2 pr-1 h-6 rounded-full bg-navy/5 text-[12px] text-navy">
                      {t}
                      <button
                        type="button"
                        onClick={() => setTags(tags.filter((x) => x !== t))}
                        className="h-4 w-4 grid place-items-center rounded-full hover:bg-navy/10"
                        aria-label={`Remove tag ${t}`}
                      >
                        <X size={10} aria-hidden />
                      </button>
                    </span>
                  ))}
                </div>
                <input
                  id={fid("tags")}
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                  onBlur={addTag}
                  placeholder="Type and press Enter"
                  className={inputCls}
                />
              </div>
              <div>
                <Label htmlFor={fid("notes")}>Internal notes</Label>
                <textarea
                  id={fid("notes")}
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className={cn(inputCls, "h-auto py-2")}
                />
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Sticky action bar */}
      <div className="sticky bottom-0 z-20 bg-white/95 backdrop-blur border border-[var(--jmn-line)] rounded-lg shadow-[0_-4px_16px_rgba(0,0,0,0.04)]">
        <div className="px-4 py-3 flex items-center justify-end gap-2">
          {Object.keys(errors).length > 0 && (
            <p className="mr-auto text-[12px] text-rose-700" role="alert">
              Fix the highlighted fields.
            </p>
          )}
          <button type="button" onClick={onCancel} className={btnCls.secondary}>
            Cancel
          </button>
          <button type="submit" disabled={saving || (dupRefused && !force)} className={btnCls.primary}>
            {saving && <Loader2 size={13} className="animate-spin" aria-hidden />}
            {editing ? "Save changes" : dupRefused && force ? "Create anyway" : "Create customer"}
          </button>
        </div>
      </div>
    </form>
  );
}

// ─── Quick create (sales-order builder) ─────────────────────────────────────

export function QuickCreateCustomerDialog({
  initialName = "",
  onClose,
  onCreated,
}: {
  initialName?: string;
  onClose: () => void;
  onCreated: (c: CustomerDetail) => void;
}) {
  const uid = useId();
  const looksLikePhone = /^[+\d][\d\s-]{5,}$/.test(initialName.trim());
  const [type, setType] = useState<CustomerType>("company");
  const [name, setName] = useState(looksLikePhone ? "" : initialName);
  const [phone, setPhone] = useState(looksLikePhone ? initialName : "");
  const [email, setEmail] = useState("");
  const [contactName, setContactName] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [dupRefused, setDupRefused] = useState(false);
  const [force, setForce] = useState(false);
  const [saving, setSaving] = useState(false);
  const dup = useDuplicateCheck({ phone, email, bin: "", name });

  async function submit() {
    const e: Record<string, string> = {};
    if (!name.trim()) e.name = "Name is required.";
    if (!phone.trim()) e.phone = "Phone is required.";
    else if (!isValidPhone(phone)) e.phone = "Enter a valid phone number.";
    setErrors(e);
    setSubmitError(null);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      const c = await customersApi.create({
        customer_type: type,
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        force: force || undefined,
      });
      if (type === "company" && contactName.trim()) {
        await customersApi.contacts
          .create(c.id, {
            name: contactName.trim(),
            designation: "",
            phone: phone.trim(),
            email: email.trim(),
            is_primary: true,
            receives_statements: true,
            notes: "",
          })
          .catch(() => undefined);
      }
      onCreated(c);
    } catch (err) {
      if (isDuplicateError(err)) setDupRefused(true);
      setErrors(apiFieldErrors(err));
      setSubmitError(apiErrorMessage(err, "Couldn't create the customer."));
    } finally {
      setSaving(false);
    }
  }

  const fid = (k: string) => `${uid}-${k}`;
  return (
    <AdminDialog
      open
      onClose={onClose}
      title="New customer"
      description="The essentials now — add addresses, BIN and credit terms later from the customer page."
      footer={
        <>
          <button type="button" onClick={onClose} className={btnCls.secondary}>
            Cancel
          </button>
          <button type="button" onClick={submit} disabled={saving || (dupRefused && !force)} className={btnCls.primary}>
            {saving && <Loader2 size={13} className="animate-spin" aria-hidden />}
            {dupRefused && force ? "Create anyway" : "Create & select"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {submitError && <ErrorBlock message={submitError} />}
        <div role="radiogroup" aria-label="Customer type" className="inline-flex rounded-md ring-1 ring-[var(--jmn-line)] p-0.5">
          {(["company", "individual"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={type === k}
              onClick={() => setType(k)}
              className={cn(
                "h-8 px-4 rounded text-[12px] tracking-[0.1em] uppercase",
                type === k ? "bg-navy text-cream" : "text-ink/60 hover:text-navy",
              )}
            >
              {k === "company" ? "Company" : "Individual"}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <Label htmlFor={fid("name")} required>
              {type === "company" ? "Company legal name" : "Full name"}
            </Label>
            <input id={fid("name")} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} className={inputCls} autoComplete="off" />
            <FieldError id={fid("name-err")}>{errors.name}</FieldError>
          </div>
          <div>
            <Label htmlFor={fid("phone")} required>
              Phone
            </Label>
            <PhoneInput id={fid("phone")} value={phone} onChange={setPhone} invalid={!!errors.phone} inputClassName={inputCls} />
            <FieldError id={fid("phone-err")}>{errors.phone}</FieldError>
          </div>
          <div>
            <Label htmlFor={fid("email")}>Email</Label>
            <input id={fid("email")} type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} autoComplete="off" />
          </div>
          {type === "company" && (
            <div className="sm:col-span-2">
              <Label htmlFor={fid("contact")}>Contact person</Label>
              <input id={fid("contact")} value={contactName} onChange={(e) => setContactName(e.target.value)} className={inputCls} autoComplete="off" />
            </div>
          )}
        </div>
        <DuplicatePanel matches={dup.matches} checking={dup.checking} forceAllowed={dupRefused} force={force} onForce={setForce} />
      </div>
    </AdminDialog>
  );
}
