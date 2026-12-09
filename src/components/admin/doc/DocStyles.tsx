"use client";

/**
 * Global input / grid-cell styles shared by the document screens
 * (purchase orders, sales orders). Render once per page:
 * `<DocStyles />`.
 *
 * Focus: the inputs keep their navy border + soft halo, and the 2px blue
 * `:focus-visible` ring from admin.css is no longer suppressed, so keyboard
 * focus looks the same here as in the rest of the admin.
 */
export default function DocStyles() {
  return (
    <style jsx global>{`
      /* Fullscreen entry-mode slide-in. Keep it quick (240ms): the
         operator is mid-workflow, the transition shouldn't get in the way. */
      @keyframes jmn-fullscreen-in {
        from { transform: translateX(2%); opacity: 0; }
        to   { transform: translateX(0);  opacity: 1; }
      }
      .jmn-fullscreen-in {
        animation: jmn-fullscreen-in 240ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      @media (prefers-reduced-motion: reduce) {
        .jmn-fullscreen-in { animation: none; }
      }
      .input {
        width: 100%;
        height: 36px;
        padding: 0 10px;
        border: 1px solid var(--jmn-line);
        border-radius: 6px;
        background: white;
        font-size: 14px;
        color: var(--jmn-ink, #0a0a0a);
      }
      .input:focus {
        border-color: var(--jmn-navy, #0e1a3a);
        box-shadow: 0 0 0 3px rgba(14, 26, 58, 0.08);
      }
      .input:disabled {
        background: #fafafa;
        color: rgba(10, 10, 10, 0.55);
        cursor: not-allowed;
      }
      textarea.input {
        height: auto;
        padding-top: 8px;
        padding-bottom: 8px;
        resize: vertical;
      }
      .tabular {
        font-variant-numeric: tabular-nums;
      }
      .cell-input {
        width: 100%;
        height: 32px;
        padding: 0 8px;
        border: 1px solid transparent;
        border-radius: 4px;
        background: transparent;
        font-size: 14px;
        color: var(--jmn-ink, #0a0a0a);
        font-variant-numeric: tabular-nums;
        text-align: right;
      }
      .cell-input:focus {
        border-color: var(--jmn-navy, #0e1a3a);
        background: white;
        box-shadow: 0 0 0 3px rgba(14, 26, 58, 0.08);
      }
      .cell-input:hover:not(:focus):not(:disabled) {
        background: #fafafa;
      }
      .cell-input:disabled {
        color: rgba(10, 10, 10, 0.55);
        cursor: not-allowed;
      }
      /* Strip the tiny browser spinner arrows from every number cell in
         the lines grid: they're noisy at this size and the qty cell has
         a proper stepper instead. */
      .cell-input[type="number"]::-webkit-outer-spin-button,
      .cell-input[type="number"]::-webkit-inner-spin-button {
        -webkit-appearance: none;
        margin: 0;
      }
      .cell-input[type="number"] {
        -moz-appearance: textfield;
        appearance: textfield;
      }

      /* −/+ qty stepper: invisible until you hover/focus the cell, then
         the buttons fade in so the row stays calm at rest. */
      .qty-stepper {
        display: inline-flex;
        align-items: stretch;
        width: 100%;
        height: 32px;
        border: 1px solid transparent;
        border-radius: 4px;
        overflow: hidden;
        transition: border-color 150ms, background 150ms;
      }
      .qty-stepper:hover {
        background: #fafafa;
      }
      .qty-stepper:focus-within {
        border-color: var(--jmn-navy);
        background: white;
        box-shadow: 0 0 0 3px rgba(14, 26, 58, 0.08);
      }
      /* The inner input has no outline of its own; ring the box instead
         (same rule admin.css applies to focus-within composites). */
      .qty-stepper:has(input:focus-visible) {
        outline: 2px solid var(--re-blue);
        outline-offset: 2px;
      }
      .qty-stepper button {
        width: 28px;
        flex-shrink: 0;
        display: grid;
        place-items: center;
        color: var(--jmn-navy);
        opacity: 0.35;
        transition: opacity 150ms, background 150ms;
      }
      .qty-stepper:hover button,
      .qty-stepper:focus-within button {
        opacity: 1;
      }
      .qty-stepper button:hover:not(:disabled) {
        background: color-mix(in srgb, var(--jmn-navy) 6%, transparent);
      }
      .qty-stepper button:active:not(:disabled) {
        background: color-mix(in srgb, var(--jmn-navy) 12%, transparent);
      }
      .qty-stepper button:disabled {
        opacity: 0.15;
        cursor: not-allowed;
      }
      .qty-stepper-input {
        flex: 1;
        width: 0;
        min-width: 0;
        border: none;
        outline: none;
        background: transparent;
        padding: 0;
        text-align: center;
        font-size: 14px;
        font-variant-numeric: tabular-nums;
        color: var(--jmn-ink, #0a0a0a);
      }
      .qty-stepper-input::-webkit-outer-spin-button,
      .qty-stepper-input::-webkit-inner-spin-button {
        -webkit-appearance: none;
        margin: 0;
      }
      .qty-stepper-input {
        -moz-appearance: textfield;
        appearance: textfield;
      }
      .cell-select {
        width: 100%;
        height: 32px;
        padding: 0 8px;
        border: 1px solid transparent;
        border-radius: 4px;
        background: transparent;
        font-size: 14px;
        color: var(--jmn-ink, #0a0a0a);
      }
      .cell-select:focus {
        border-color: var(--jmn-navy, #0e1a3a);
        background: white;
        box-shadow: 0 0 0 3px rgba(14, 26, 58, 0.08);
      }
      .cell-select:hover:not(:focus) {
        background: #fafafa;
      }
    `}</style>
  );
}
