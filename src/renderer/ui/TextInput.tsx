import type { KeyboardEvent, Ref } from "react";
import { Field } from "./Field";

export interface TextInputProps {
  id?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  help?: string;
  error?: string | null;
  required?: boolean;
  disabled?: boolean;
  hideLabel?: boolean;
  /** "cell" removes the outer margin for use inside grid cells. */
  variant?: "default" | "cell";
  className?: string;
  inputRef?: Ref<HTMLInputElement>;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  onBlur?: () => void;
  type?: "text" | "email";
  autoComplete?: string;
  inputMode?: "text" | "email" | "numeric" | "decimal";
  maxLength?: number;
  "aria-label"?: string;
  "data-grid-cell"?: string;
}

export function TextInput({
  id,
  label,
  value,
  onChange,
  placeholder,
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
  type = "text",
  autoComplete = "off",
  ...rest
}: TextInputProps) {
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
        <span className={`input${disabled ? " input--disabled" : ""}`}>
          <input
            {...control}
            {...rest}
            ref={inputRef}
            className="input__control"
            type={type}
            value={value}
            placeholder={placeholder}
            disabled={disabled}
            autoComplete={autoComplete}
            spellCheck={false}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={onKeyDown}
            onBlur={onBlur}
          />
        </span>
      )}
    </Field>
  );
}
