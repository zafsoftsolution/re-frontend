"use client";

/**
 * Typeahead over Customer records (`GET customers/?search=`): number, name,
 * trade name, phone, email, BIN, contacts. Keyboard: ↑/↓, Enter, Escape.
 * Shows the pick as a chip with a "Change" button. Optional "+ New
 * customer" row at the bottom of the list for inline quick-create.
 */

import { useEffect, useId, useRef, useState } from "react";
import { Loader2, Plus, Search } from "lucide-react";
import { customersApi, num, type CustomerListRow } from "@/lib/customers";
import { formatTaka } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CustomerStatusBadge, TypeBadge } from "./CustomerBits";
import { formatPhone } from "@/lib/phone";

export default function CustomerPicker({
  value,
  onChange,
  onCreateNew,
  disabled,
  placeholder = "Search customer by name, phone, number or company…",
  autoFocus,
  id,
  compact,
}: {
  value: Pick<CustomerListRow, "id" | "name" | "customer_number"> &
    Partial<CustomerListRow> | null;
  onChange: (c: CustomerListRow | null) => void;
  /** Shows "+ New customer"; receives what was typed. */
  onCreateNew?: (typed: string) => void;
  disabled?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  id?: string;
  compact?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const [fetched, setFetched] = useState<{ q: string; items: CustomerListRow[]; error?: boolean }>({
    q: "",
    items: [],
  });
  const q = search.trim();
  const settled = fetched.q === q;
  const results = q && settled ? fetched.items : [];
  const searching = !!q && !settled;
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listId = useId();

  useEffect(() => {
    if (!q) return;
    let cancelled = false;
    const t = setTimeout(() => {
      customersApi.search(q, 8).then(
        (items) => {
          if (!cancelled) {
            setFetched({ q, items });
            setHighlighted(0);
          }
        },
        () => {
          if (!cancelled) setFetched({ q, items: [], error: true });
        },
      );
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q]);

  function pick(c: CustomerListRow) {
    onChange(c);
    setSearch("");
    setFetched({ q: "", items: [] });
    setOpen(false);
  }

  if (value) {
    return (
      <div
        className={cn(
          "flex items-center justify-between gap-3 bg-white border border-[var(--jmn-line)] rounded-md px-3",
          compact ? "h-9" : "min-h-9 py-1.5",
        )}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="h-6 w-6 rounded-full bg-navy/5 text-navy grid place-items-center text-[11px] font-medium shrink-0">
            {(value.name?.[0] || "?").toUpperCase()}
          </span>
          <p className="text-sm text-navy truncate">
            {value.name}
            <span className="text-[11px] text-ink/45 ml-2 tabular">{value.customer_number}</span>
            {value.phone && <span className="text-[11px] text-ink/45 ml-2 tabular">{formatPhone(value.phone)}</span>}
          </p>
        </div>
        {!disabled && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="text-[11px] tracking-[0.18em] uppercase text-rose-700 hover:text-rose-900 px-1 shrink-0"
          >
            Change
          </button>
        )}
      </div>
    );
  }

  const showCreate = !!onCreateNew && !!q && settled;
  const optionCount = results.length + (showCreate ? 1 : 0);
  const show = open && !!q && (optionCount > 0 || searching || settled);

  return (
    <div className="relative">
      <div className="flex items-center gap-2 px-3 h-9 rounded-md bg-white border border-[var(--jmn-line)] focus-within:border-navy focus-within:ring-2 focus-within:ring-navy/10">
        {searching ? (
          <Loader2 size={14} className="text-ink/45 shrink-0 animate-spin" aria-hidden />
        ) : (
          <Search size={14} className="text-ink/45 shrink-0" aria-hidden />
        )}
        <input
          id={id}
          value={search}
          disabled={disabled}
          autoFocus={autoFocus}
          aria-label={id ? undefined : "Search customers"}
          role="combobox"
          aria-controls={listId}
          aria-expanded={show}
          aria-autocomplete="list"
          aria-activedescendant={show && optionCount > 0 ? `${listId}-opt-${highlighted}` : undefined}
          autoComplete="off"
          onFocus={() => {
            if (closeTimer.current) clearTimeout(closeTimer.current);
            setOpen(true);
          }}
          onBlur={() => {
            closeTimer.current = setTimeout(() => setOpen(false), 150);
          }}
          onChange={(e) => {
            setSearch(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              return;
            }
            if (!show || optionCount === 0) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setHighlighted((h) => Math.min(h + 1, optionCount - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setHighlighted((h) => Math.max(h - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (highlighted < results.length) pick(results[highlighted]);
              else if (showCreate) {
                onCreateNew?.(q);
                setOpen(false);
              }
            }
          }}
          placeholder={placeholder}
          className="flex-1 min-w-0 bg-transparent outline-none text-sm text-navy placeholder:text-ink/40"
        />
      </div>
      {show && (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 mt-1 z-30 bg-white border border-[var(--jmn-line)] rounded-md shadow-lg max-h-80 overflow-y-auto"
        >
          {searching && results.length === 0 && (
            <li className="px-3 py-3 text-sm text-ink/50" role="presentation">
              Searching…
            </li>
          )}
          {settled && fetched.error && (
            <li className="px-3 py-3 text-sm text-rose-700" role="presentation">
              Couldn&apos;t search customers.
            </li>
          )}
          {settled && !fetched.error && results.length === 0 && (
            <li className="px-3 py-3 text-sm text-ink/50" role="presentation">
              No customer matches “{q}”.
            </li>
          )}
          {results.map((c, i) => {
            const bal = num(c.balance);
            const over = num(c.overdue_amount);
            return (
              <li
                key={c.id}
                id={`${listId}-opt-${i}`}
                role="option"
                aria-selected={i === highlighted}
              >
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(c);
                  }}
                  onMouseEnter={() => setHighlighted(i)}
                  className={cn(
                    "w-full text-left px-3 py-2 flex items-start gap-3",
                    i === highlighted && "bg-[#F4F5F7]",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="text-sm text-navy truncate">{c.name}</span>
                      <TypeBadge type={c.customer_type} />
                      {c.status !== "active" && <CustomerStatusBadge status={c.status} />}
                    </span>
                    <span className="block text-[11px] text-ink/50 truncate tabular">
                      {c.customer_number}
                      {c.trade_name ? ` · ${c.trade_name}` : ""}
                      {c.phone ? ` · ${formatPhone(c.phone)}` : ""}
                      {c.primary_contact?.name ? ` · ${c.primary_contact.name}` : ""}
                    </span>
                  </span>
                  <span className="text-right shrink-0">
                    <span
                      className={cn(
                        "block text-[12px] tabular",
                        over > 0 ? "text-rose-700" : bal === 0 ? "text-ink/40" : "text-navy",
                      )}
                    >
                      {formatTaka(bal)}
                    </span>
                    {over > 0 && <span className="block text-[10px] text-rose-700/80">overdue</span>}
                  </span>
                </button>
              </li>
            );
          })}
          {showCreate && (
            <li
              id={`${listId}-opt-${results.length}`}
              role="option"
              aria-selected={highlighted === results.length}
              className="border-t border-[var(--jmn-line)]"
            >
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onCreateNew?.(q);
                  setOpen(false);
                }}
                onMouseEnter={() => setHighlighted(results.length)}
                className={cn(
                  "w-full text-left px-3 py-2.5 flex items-center gap-2 text-sm text-navy",
                  highlighted === results.length && "bg-[#F4F5F7]",
                )}
              >
                <Plus size={14} aria-hidden />
                New customer “{q}”
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
