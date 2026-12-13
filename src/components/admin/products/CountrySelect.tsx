"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { countryName, countryOptions } from "@/lib/origin";

interface Opt {
  code: string;
  name: string;
  group: "common" | "all";
}

/**
 * Searchable country-of-origin picker (ISO codes). Common sourcing countries
 * first (Japan, Taiwan, China…), then every country A–Z. Type a name or a
 * code ("tw"), ↑ / ↓ to move, Enter to pick, Escape to close.
 */
export default function CountrySelect({
  value,
  onChange,
  id,
  placeholder = "Not set",
  className,
}: {
  value: string;
  onChange: (code: string) => void;
  id?: string;
  placeholder?: string;
  className?: string;
}) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const listId = `${inputId}-list`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  const options = useMemo<Opt[]>(() => {
    const { common, all } = countryOptions("en");
    return [
      ...common.map((c) => ({ ...c, group: "common" as const })),
      ...all.map((c) => ({ ...c, group: "all" as const })),
    ];
  }, []);

  const q = query.trim().toLowerCase();
  const shown = useMemo(() => {
    if (!q) return options;
    const seen = new Set<string>();
    return options.filter((o) => {
      if (seen.has(o.code)) return false;
      const hit = o.code.toLowerCase() === q || o.name.toLowerCase().includes(q);
      if (hit) seen.add(o.code);
      return hit;
    });
  }, [options, q]);

  const close = () => {
    setOpen(false);
    setQuery("");
  };
  const pick = (code: string) => {
    onChange(code);
    close();
  };
  const move = (delta: number) => {
    setActive((i) => {
      const next = Math.max(0, Math.min(shown.length - 1, i + delta));
      listRef.current?.children[next]?.scrollIntoView({ block: "nearest" });
      return next;
    });
  };

  const label = value ? `${countryName(value, "en")} (${value})` : "";

  return (
    <div className={cn("relative", className)}>
      <div className="relative">
        <input
          id={inputId}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && shown[active] ? `${listId}-${active}` : undefined}
          autoComplete="off"
          className="w-full bg-white border border-re-steel-300 pl-3 pr-16 py-2.5 text-sm text-navy outline-none focus:border-re-blue placeholder:text-ink/40"
          value={open ? query : label}
          placeholder={open ? "Type a country or code…" : placeholder}
          onFocus={() => {
            setOpen(true);
            setActive(0);
          }}
          onBlur={() => window.setTimeout(close, 120)}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              if (!open) setOpen(true);
              move(1);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              move(-1);
            } else if (e.key === "Enter") {
              if (open && shown[active]) {
                e.preventDefault();
                pick(shown[active].code);
              }
            } else if (e.key === "Escape") {
              close();
            }
          }}
        />
        <span className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
          {value && (
            <button
              type="button"
              aria-label="Clear country of origin"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick("")}
              className="h-7 w-7 grid place-items-center text-ink/55 hover:text-rose-700"
            >
              <X size={14} />
            </button>
          )}
          <ChevronDown size={14} className="text-ink/55 pointer-events-none" aria-hidden />
        </span>
      </div>
      {open && (
        <ul
          id={listId}
          ref={listRef}
          role="listbox"
          aria-label="Countries"
          className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto bg-white border border-re-steel-300 shadow-lg"
        >
          {shown.length === 0 && <li className="px-3 py-2 text-[13px] text-ink/60">No country matches “{query}”.</li>}
          {shown.map((o, i) => {
            const firstAll = !q && o.group === "all" && shown[i - 1]?.group === "common";
            return (
              <li
                key={`${o.group}-${o.code}`}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={o.code === value}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(o.code)}
                onMouseEnter={() => setActive(i)}
                className={cn(
                  "flex items-center justify-between gap-2 px-3 py-2 text-[13px] cursor-pointer",
                  i === active ? "bg-re-steel-100" : "",
                  firstAll && "border-t border-re-steel-200",
                )}
              >
                <span className="text-navy">{o.name}</span>
                <span className="flex items-center gap-2">
                  <span className="part-no text-[11px] text-ink/55">{o.code}</span>
                  {o.code === value && <Check size={13} className="text-re-blue" aria-hidden />}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Native <select> options for ResourceForm fields (type-ahead works in a
 *  native select): common sourcing countries first, then the rest A–Z. */
export function countrySelectOptions(emptyLabel = "— Not set —"): Array<{ value: string; label: string }> {
  const { common, all } = countryOptions("en");
  const first = new Set(common.map((c) => c.code));
  return [
    { value: "", label: emptyLabel },
    ...common.map((c) => ({ value: c.code, label: `${c.name} (${c.code})` })),
    ...all.filter((c) => !first.has(c.code)).map((c) => ({ value: c.code, label: `${c.name} (${c.code})` })),
  ];
}
