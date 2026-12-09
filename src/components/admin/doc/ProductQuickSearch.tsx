"use client";

/**
 * POS-style product quick search shared by the purchase and sales screens.
 *
 * Debounced search, ↑ / ↓ to highlight, Enter to add, Escape to clear.
 * After a pick the box clears and keeps focus so the operator can keep
 * scanning.
 *
 * `mode="purchase"` shows the unit cost + on-hand stock; `mode="sale"`
 * shows the selling price + available (unreserved) qty.
 */

import { useEffect, useRef, useState } from "react";
import { Loader2, ScanLine, X } from "lucide-react";
import { djangoAdmin } from "@/lib/django-admin";
import { cn } from "@/lib/utils";
import {
  defaultUnitCost,
  normalizeAdminProduct,
  productIdentLine,
  type AdminProductRow,
} from "@/lib/admin/products";

export type ProductSearchMode = "purchase" | "sale";

export default function ProductQuickSearch({
  onPick,
  inputRef,
  mode = "purchase",
  placeholder = "Scan or search parts — name, part number, SKU…   (↵ to add)",
  label = "Search parts",
  compact,
}: {
  onPick: (p: AdminProductRow) => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  mode?: ProductSearchMode;
  placeholder?: string;
  /** Accessible name of the search box. */
  label?: string;
  /** Smaller box (h-10) for inline use, e.g. "link product" in a row. */
  compact?: boolean;
}) {
  const ownRef = useRef<HTMLInputElement>(null);
  const ref = inputRef ?? ownRef;
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [results, setResults] = useState<AdminProductRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Only fire searches once the user has actually typed something: keeps
  // the dropdown empty (and hidden) when the box first gains focus.
  const trimmed = query.trim();

  // Typing flips `loading` / clears results in `changeQuery` (an event
  // handler); the effect only sets state from the debounced callback
  // (react-hooks/set-state-in-effect).
  function changeQuery(next: string) {
    setQuery(next);
    const nextTrimmed = next.trim();
    if (nextTrimmed.length === 0) {
      setResults(null);
      setLoading(false);
    } else if (nextTrimmed !== trimmed) {
      setLoading(true);
    }
  }

  useEffect(() => {
    if (trimmed.length === 0) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const data = await djangoAdmin.products.list({
          search: trimmed,
          page_size: 10,
          ordering: "-updated_at",
        });
        if (!cancelled) {
          setResults(data.results.map(normalizeAdminProduct));
          setHighlighted(0);
        }
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trimmed]);

  // Dropdown is visible only when the user is typing AND the box is focused.
  const showDropdown = focused && trimmed.length > 0;

  function commit(p: AdminProductRow) {
    onPick(p);
    changeQuery("");
    ref.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!showDropdown || !results || results.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlighted((h) => Math.min(h + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlighted((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const pick = results[highlighted];
      if (pick) commit(pick);
    } else if (e.key === "Escape") {
      changeQuery("");
    }
  }

  // Close after a short delay so click on a row still registers.
  function handleBlur() {
    closeTimer.current = setTimeout(() => setFocused(false), 120);
  }
  function handleFocus() {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setFocused(true);
  }

  return (
    <div className="relative">
      <div
        className={cn(
          "flex items-center gap-3 px-4 rounded-md bg-white border border-[var(--jmn-line)] focus-within:border-navy focus-within:ring-2 focus-within:ring-navy/10 transition",
          compact ? "h-10" : "h-12",
        )}
      >
        <ScanLine size={compact ? 16 : 18} className="text-navy/65 shrink-0" />
        <input
          ref={ref}
          value={query}
          onChange={(e) => changeQuery(e.target.value)}
          onFocus={handleFocus}
          onBlur={handleBlur}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          aria-label={label}
          className={cn(
            "flex-1 min-w-0 outline-none bg-transparent placeholder:text-ink/40",
            compact ? "text-sm" : "text-base",
          )}
        />
        {loading && <Loader2 size={14} className="animate-spin text-ink/45" />}
        {query && !loading && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => changeQuery("")}
            className="text-ink/45 hover:text-navy"
            aria-label="Clear"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {showDropdown && (
        <div className="absolute z-20 left-0 right-0 mt-1.5 bg-white border border-[var(--jmn-line)] rounded-md shadow-lg overflow-hidden">
          {loading && results === null && (
            <div className="px-4 py-6 text-sm text-ink/45 text-center">
              <Loader2 size={14} className="animate-spin inline mr-2" />
              Searching…
            </div>
          )}
          {!loading && results && results.length === 0 && (
            <div className="px-4 py-6 text-sm text-ink/55 text-center">
              No products match “{trimmed}”.
            </div>
          )}
          {results && results.length > 0 && (
            <ul className="max-h-[420px] overflow-y-auto">
              {results.map((p, i) => {
                const variants = [
                  p.colors.length
                    ? `${p.colors.length} color${p.colors.length === 1 ? "" : "s"}`
                    : null,
                  p.sizes.length
                    ? `${p.sizes.length} size${p.sizes.length === 1 ? "" : "s"}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      // Mousedown so we beat the input's blur/close timer.
                      onMouseDown={(e) => {
                        e.preventDefault();
                        commit(p);
                      }}
                      onMouseEnter={() => setHighlighted(i)}
                      className={cn(
                        "w-full px-4 py-2.5 flex items-center gap-3 text-left border-b border-[var(--jmn-line)] last:border-0 transition-colors",
                        i === highlighted ? "bg-navy/5" : "bg-white",
                      )}
                    >
                      {p.images?.[0] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={p.images[0]}
                          alt=""
                          className="w-10 h-10 rounded object-cover bg-[#F4F5F7] shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded bg-[#F4F5F7] shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-navy truncate">{p.name}</p>
                        <p className="text-[11px] text-ink/55 tabular truncate">
                          {productIdentLine(p)}
                          {variants && (
                            <span className="text-ink/35"> · {variants}</span>
                          )}
                        </p>
                      </div>
                      {mode === "sale" ? (
                        <SalePriceCell p={p} />
                      ) : (
                        <PurchaseCostCell p={p} />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="px-4 py-2 text-[10px] tracking-[0.18em] uppercase text-ink/40 bg-[#FAFAFA] border-t border-[var(--jmn-line)] flex items-center justify-between">
            <span>Use ↑ ↓ to navigate · ↵ to add</span>
            <span className="tabular">{results?.length ?? 0} result{(results?.length ?? 0) === 1 ? "" : "s"}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function PurchaseCostCell({ p }: { p: AdminProductRow }) {
  const stock = p.total_stock;
  const cost = Number(defaultUnitCost(p));
  return (
    <div className="text-right shrink-0">
      <p className="text-sm tabular text-navy">{cost.toFixed(2)}</p>
      <p
        className={cn(
          "text-[10px] tracking-[0.18em] uppercase tabular",
          stock > 0 ? "text-emerald-700" : "text-rose-700",
        )}
      >
        {stock > 0 ? `${stock} in stock` : "out"}
      </p>
    </div>
  );
}

function SalePriceCell({ p }: { p: AdminProductRow }) {
  const available = p.available_qty;
  const price = p.price === null || p.price === undefined ? null : Number(p.price);
  return (
    <div className="text-right shrink-0">
      <p className="text-sm tabular text-navy">
        {price !== null && Number.isFinite(price) ? price.toFixed(2) : "No price"}
      </p>
      <p
        className={cn(
          "text-[10px] tracking-[0.18em] uppercase tabular",
          available > 0 ? "text-emerald-700" : "text-amber-700",
        )}
      >
        {available > 0 ? `${available} available` : "0 available"}
      </p>
    </div>
  );
}
