import type { KeyboardEvent, Ref } from "react";
import { Field } from "./Field";

/** Calendar date as "YYYY-MM-DD", or "" when empty. Never a timestamp. */
export type DateText = string;

export interface DateInputProps {
  id?: string;
  label: string;
  value: DateText;
  onChange: (value: DateText) => void;
  min?: DateText;
  max?: DateText;
  help?: string;
  error?: string | null;
  required?: boolean;
  disabled?: boolean;
  hideLabel?: boolean;
  variant?: "default" | "cell";
  className?: string;
  inputRef?: Ref<HTMLInputElement>;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  "aria-label"?: string;
  "aria-required"?: boolean;
  "data-grid-cell"?: string;
  onBlur?: () => void;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isDateText(value: string): value is DateText {
  return value === "" || ISO_DATE.test(value);
}

/** Locale display for tables and headers; the stored value stays ISO. */
export function formatDateDisplay(value: DateText | null | undefined): string {
  if (!value || !ISO_DATE.test(value)) return "";
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year!, month! - 1, day!);
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
}

/**
 * Wraps the platform date control: users type or pick a date in their locale
 * format with keyboard-navigable segments, and the value contract is a plain
 * calendar date string. Chromium provides one consistent control in Electron.
 */
export function DateInput({
  id,
  label,
  value,
  onChange,
  min,
  max,
  help,
  error,
  required,
  disabled,
  hideLabel,
  variant = "default",
  className,
  inputRef,
  onKeyDown,
  onBlur,
  ...rest
}: DateInputProps) {
  return (
    <Field
      id={id}
      label={label}
      required={required}
      help={help}
      error={error}
      hideLabel={hideLabel}
      className={[variant === "cell" ? "field--cell" : "", className]
        .filter(Boolean)
        .join(" ")}
    >
      {(control) => (
        <span
          className={`input input--date${disabled ? " input--disabled" : ""}`}
        >
          <input
            {...control}
            {...rest}
            ref={inputRef}
            className="input__control"
            type="date"
            value={value}
            min={min}
            max={max}
            disabled={disabled}
            onChange={(event) => {
              const next = event.target.value;
              if (isDateText(next)) onChange(next);
            }}
            onKeyDown={onKeyDown}
            onBlur={onBlur}
          />
        </span>
      )}
    </Field>
  );
}
