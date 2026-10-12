import type { KeyboardEvent, Ref } from "react";
import { Field } from "./Field";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectInputProps {
  id?: string;
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
  options: readonly SelectOption[];
  /** Text for the empty choice. Omit to make a choice mandatory. */
  placeholder?: string;
  help?: string;
  error?: string | null;
  required?: boolean;
  disabled?: boolean;
  hideLabel?: boolean;
  variant?: "default" | "cell";
  className?: string;
  selectRef?: Ref<HTMLSelectElement>;
  onKeyDown?: (event: KeyboardEvent<HTMLSelectElement>) => void;
  "aria-label"?: string;
  "data-grid-cell"?: string;
}

/** Native select for short, fixed option lists (filters, grid option cells). */
export function SelectInput({
  id,
  label,
  value,
  onChange,
  options,
  placeholder,
  help,
  error,
  required,
  disabled,
  hideLabel,
  variant = "default",
  className,
  selectRef,
  onKeyDown,
  ...rest
}: SelectInputProps) {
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
          className={`input input--select${disabled ? " input--disabled" : ""}`}
        >
          <select
            {...control}
            {...rest}
            ref={selectRef}
            className="input__control"
            value={value ?? ""}
            disabled={disabled}
            onChange={(event) =>
              onChange(event.target.value === "" ? null : event.target.value)
            }
            onKeyDown={onKeyDown}
          >
            {placeholder !== undefined ? (
              <option value="">{placeholder}</option>
            ) : null}
            {options.map((option) => (
              <option
                key={option.value}
                value={option.value}
                disabled={option.disabled}
              >
                {option.label}
              </option>
            ))}
          </select>
        </span>
      )}
    </Field>
  );
}
