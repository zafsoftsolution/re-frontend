"use client";

import { Minus, Plus } from "lucide-react";

/**
 * Qty stepper: −/+ buttons around the editable number. Replaces the browser
 * number-input spinner arrows (tiny and ugly) with a tap-friendly control.
 * Typing still works in the middle. Styles live in `DocStyles`.
 */
export default function QtyStepper({
  value,
  onChange,
  min = 1,
  max,
  label = "Quantity",
  disabled,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  /** Accessible name of the number input. */
  label?: string;
  disabled?: boolean;
}) {
  const dec = () => onChange(Math.max(min, (Number(value) || min) - 1));
  const inc = () =>
    onChange(
      max != null
        ? Math.min(max, (Number(value) || 0) + 1)
        : (Number(value) || 0) + 1,
    );
  const atMin = (Number(value) || min) <= min;
  const atMax = max != null && (Number(value) || 0) >= max;

  return (
    <div className="qty-stepper">
      <button
        type="button"
        onClick={dec}
        disabled={disabled || atMin}
        aria-label={`Decrease ${label.toLowerCase()}`}
        tabIndex={-1}
      >
        <Minus size={12} strokeWidth={2.25} />
      </button>
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isNaN(n)) return;
          onChange(Math.max(min, max != null ? Math.min(max, n) : n));
        }}
        onFocus={(e) => e.currentTarget.select()}
        className="qty-stepper-input"
      />
      <button
        type="button"
        onClick={inc}
        disabled={disabled || atMax}
        aria-label={`Increase ${label.toLowerCase()}`}
        tabIndex={-1}
      >
        <Plus size={12} strokeWidth={2.25} />
      </button>
    </div>
  );
}
