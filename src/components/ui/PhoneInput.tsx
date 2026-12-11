"use client";

/**
 * Phone field with a country-code picker (flag). Bangladesh is the default:
 * staff can type "01711-000000" as usual, or pick another country / type
 * "+86 …". `onChange` always receives E.164 ("+8801711000000"), or "" when
 * empty. Older values stored as "01711000000" are accepted and converted.
 */
import { forwardRef, useMemo, type ComponentProps } from "react";
import PhoneNumberInput, { type Country } from "react-phone-number-input";
import flags from "react-phone-number-input/flags";
import "react-phone-number-input/style.css";
import "./phone-input.css";
import { cn } from "@/lib/utils";
import { toLatinDigits } from "@/lib/part-number";
import { DEFAULT_PHONE_COUNTRY, PHONE_COUNTRIES_FIRST, toE164 } from "@/lib/phone";

type Props = {
  value: string | null | undefined;
  onChange: (e164: string) => void;
  id?: string;
  name?: string;
  /** Classes for the number box — pass the form's usual input classes. */
  inputClassName?: string;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  invalid?: boolean;
  autoComplete?: string;
  "aria-describedby"?: string;
  "aria-label"?: string;
  onBlur?: () => void;
  defaultCountry?: Country;
};

// The library hands its own props to this; forwardRef so it can focus it.
// Bangla-keyboard digits (০১৭…) are turned into 0-9 before the library reads
// the value — it would otherwise drop them.
const NumberBox = forwardRef<HTMLInputElement, ComponentProps<"input">>(function NumberBox({ onChange, ...props }, ref) {
  return (
    <input
      ref={ref}
      {...props}
      onChange={(e) => {
        const latin = toLatinDigits(e.target.value);
        if (latin !== e.target.value) e.target.value = latin;
        onChange?.(e);
      }}
    />
  );
});

const ORDER = [...PHONE_COUNTRIES_FIRST, "|", "..."] as ComponentProps<typeof PhoneNumberInput>["countryOptionsOrder"];

export function PhoneInput({
  value,
  onChange,
  inputClassName,
  className,
  invalid,
  disabled,
  defaultCountry = DEFAULT_PHONE_COUNTRY,
  placeholder = "01711-000000",
  autoComplete = "tel",
  ...rest
}: Props) {
  // The library needs E.164; convert legacy "017…" values. Junk stays out.
  const e164 = useMemo(() => {
    const v = toE164(value);
    return v.startsWith("+") ? v : undefined;
  }, [value]);

  return (
    <PhoneNumberInput
      {...rest}
      value={e164}
      onChange={(v) => onChange(v ?? "")}
      defaultCountry={defaultCountry}
      countryOptionsOrder={ORDER}
      flags={flags}
      disabled={disabled}
      placeholder={placeholder}
      autoComplete={autoComplete}
      inputComponent={NumberBox}
      aria-invalid={invalid || undefined}
      countrySelectProps={{ "aria-label": "Country code" }}
      className={cn("re-phone", disabled && "re-phone--disabled", className)}
      numberInputProps={{ className: cn(inputClassName, "tabular") }}
    />
  );
}
