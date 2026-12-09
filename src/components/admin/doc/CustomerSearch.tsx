"use client";

/**
 * Customer account lookup (debounced) — same search the order-create drawer
 * uses (`/auth/users/?account_type=customer`). Shows the picked customer as
 * a chip with a "Change" button.
 */

import { useEffect, useId, useRef, useState } from "react";
import { Search } from "lucide-react";
import {
  djangoAdmin,
  type AdminUserShape,
  type PaginatedResponse,
} from "@/lib/django-admin";

export default function CustomerSearch({
  value,
  onChange,
  disabled,
}: {
  value: AdminUserShape | null;
  onChange: (u: AdminUserShape | null) => void;
  disabled?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  // Results are keyed to the query they answer; stale responses show nothing.
  const [fetched, setFetched] = useState<{ q: string; items: AdminUserShape[] }>({ q: "", items: [] });
  const q = search.trim();
  const results = q && fetched.q === q ? fetched.items : [];
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listId = useId();

  useEffect(() => {
    if (!q) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const data = await djangoAdmin.users.list({ account_type: "customer", search: q });
        const items =
          (data as PaginatedResponse<AdminUserShape>).results ??
          (data as unknown as AdminUserShape[]);
        if (!cancelled) {
          setFetched({ q, items: items.slice(0, 8) });
          setHighlighted(0);
        }
      } catch {
        if (!cancelled) setFetched({ q, items: [] });
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q]);

  function pick(u: AdminUserShape) {
    onChange(u);
    setSearch("");
    setFetched({ q: "", items: [] });
    setOpen(false);
  }

  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 bg-white border border-[var(--jmn-line)] rounded-md px-3 h-9">
        <div className="flex items-center gap-2 min-w-0">
          <span className="h-6 w-6 rounded-full bg-navy/5 text-navy grid place-items-center text-[11px] font-medium shrink-0">
            {(value.first_name?.[0] || value.email[0] || "?").toUpperCase()}
          </span>
          <p className="text-sm text-navy truncate">
            {value.full_name || value.email}
            <span className="text-[11px] text-ink/45 ml-2">{value.email}</span>
          </p>
        </div>
        {!disabled && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="text-[11px] tracking-[0.18em] uppercase text-rose-700 hover:text-rose-900 px-1"
          >
            Change
          </button>
        )}
      </div>
    );
  }

  const show = open && results.length > 0;

  return (
    <div className="relative">
      <div className="flex items-center gap-2 px-3 h-9 rounded-md bg-white border border-[var(--jmn-line)] focus-within:border-navy">
        <Search size={14} className="text-ink/45 shrink-0" />
        <input
          value={search}
          disabled={disabled}
          aria-label="Search customer account"
          role="combobox"
          aria-controls={listId}
          aria-expanded={show}
          aria-autocomplete="list"
          onFocus={() => {
            if (closeTimer.current) clearTimeout(closeTimer.current);
            setOpen(true);
          }}
          onBlur={() => {
            closeTimer.current = setTimeout(() => setOpen(false), 120);
          }}
          onChange={(e) => {
            setSearch(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (!show) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setHighlighted((h) => Math.min(h + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setHighlighted((h) => Math.max(h - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              const u = results[highlighted];
              if (u) pick(u);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          placeholder="Search customer by email or name…"
          className="flex-1 min-w-0 bg-transparent outline-none text-sm text-navy placeholder:text-ink/40"
        />
      </div>
      {show && (
        <ul id={listId} role="listbox" className="absolute left-0 right-0 mt-1 z-20 bg-white border border-[var(--jmn-line)] rounded-md shadow-lg max-h-64 overflow-y-auto">
          {results.map((u, i) => (
            <li key={u.id} role="option" aria-selected={i === highlighted}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(u);
                }}
                onMouseEnter={() => setHighlighted(i)}
                className={`w-full text-left px-3 py-2 flex items-center gap-3 ${i === highlighted ? "bg-[#F4F5F7]" : ""}`}
              >
                <span className="h-7 w-7 rounded-full bg-navy/5 text-navy grid place-items-center text-xs font-medium shrink-0">
                  {(u.first_name?.[0] || u.email[0] || "?").toUpperCase()}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm text-navy truncate">{u.full_name || u.email}</span>
                  <span className="block text-[11px] text-ink/45 truncate">
                    {u.email}
                    {u.phone_number ? ` · ${u.phone_number}` : ""}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
