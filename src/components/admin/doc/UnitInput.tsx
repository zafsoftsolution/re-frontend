"use client";

import { useId } from "react";

/**
 * Unit of measure for a document line (printed in the invoice / challan
 * "Unit" column). Common units are suggested; any other text is allowed.
 */

export const DOC_UNITS = ["PCS", "SET", "PAIR", "PKT", "BOX", "MTR", "ROLL", "KG", "LTR"] as const;

export const DEFAULT_UNIT = "PCS";

/** Upper-case and trim; empty falls back to PCS. Max 16 chars (backend). */
export function normalizeUnit(v: string | null | undefined): string {
  const s = (v ?? "").trim().toUpperCase().slice(0, 16);
  return s || DEFAULT_UNIT;
}

/** Text input + its own <datalist> of suggestions (unique id per input). */
export default function UnitInput({
  value,
  onChange,
  disabled,
  className = "input",
  id,
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  className?: string;
  id?: string;
  ariaLabel?: string;
}) {
  const auto = useId();
  const listId = `${id ?? auto}-units`;
  return (
    <>
      <input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        onBlur={(e) => onChange(normalizeUnit(e.target.value))}
        list={listId}
        maxLength={16}
        disabled={disabled}
        aria-label={ariaLabel}
        autoCapitalize="characters"
        className={className}
        placeholder={DEFAULT_UNIT}
      />
      <datalist id={listId}>
        {DOC_UNITS.map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>
    </>
  );
}
