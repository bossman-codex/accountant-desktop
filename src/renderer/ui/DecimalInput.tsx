import { useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { parseDecimal, type DecimalRules, type DecimalText } from "./decimal";
import { Field } from "./Field";

/**
 * Value contract for decimal-style inputs. `text` is exactly what the user
 * typed (or the normalised form after blur); `value` is canonical decimal
 * text when the input is valid, otherwise null; `error` explains why not.
 */
export interface DecimalValue {
  text: string;
  value: DecimalText | null;
  error: string | null;
}

export interface DecimalInputProps extends DecimalRules {
  id?: string;
  label: string;
  /** Current text. Parents normally store the last `DecimalValue.text`. */
  value: string;
  onChange: (next: DecimalValue) => void;
  placeholder?: string;
  help?: string;
  /** Parent-supplied error; overrides the input's own parse error. */
  error?: string | null;
  required?: boolean;
  disabled?: boolean;
  hideLabel?: boolean;
  /** Leading adornment such as a currency code. */
  adornment?: ReactNode;
  variant?: "default" | "cell";
  className?: string;
  inputRef?: Ref<HTMLInputElement>;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  onBlur?: () => void;
  "aria-label"?: string;
  "data-grid-cell"?: string;
}

export function evaluateDecimal(
  text: string,
  rules: DecimalRules,
  required: boolean | undefined,
): DecimalValue {
  if (text.trim() === "")
    return { text, value: null, error: required ? "Enter a value." : null };
  const parsed = parseDecimal(text, rules);
  return parsed.ok
    ? { text, value: parsed.value, error: null }
    : { text, value: null, error: parsed.error };
}

/**
 * Generic decimal entry for quantities, rates and other non-money numbers.
 * Text is never converted to a JavaScript number.
 */
export function DecimalInput({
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
  adornment,
  variant = "default",
  className,
  inputRef,
  onKeyDown,
  onBlur,
  scale,
  fixedScale,
  allowNegative,
  allowZero,
  ...rest
}: DecimalInputProps) {
  const rules: DecimalRules = { scale, fixedScale, allowNegative, allowZero };
  const [touched, setTouched] = useState(false);
  const evaluated = evaluateDecimal(value, rules, required);
  const shownError = error ?? (touched ? evaluated.error : null);

  const handleBlur = () => {
    setTouched(true);
    // Normalise valid text (e.g. "1000." -> "1000", "0.1" -> "0.10" for money).
    if (evaluated.value !== null && evaluated.value !== value)
      onChange({ text: evaluated.value, value: evaluated.value, error: null });
    onBlur?.();
  };

  return (
    <Field
      id={id}
      label={label}
      required={required}
      help={help}
      error={shownError}
      hideLabel={hideLabel}
      className={[variant === "cell" ? "field--cell" : "", className]
        .filter(Boolean)
        .join(" ")}
    >
      {(control) => (
        <span
          className={`input input--numeric${disabled ? " input--disabled" : ""}`}
        >
          {adornment ? (
            <span className="input__adornment" aria-hidden="true">
              {adornment}
            </span>
          ) : null}
          <input
            {...control}
            {...rest}
            ref={inputRef}
            className="input__control input__control--right"
            type="text"
            inputMode="decimal"
            value={value}
            placeholder={placeholder}
            disabled={disabled}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) =>
              onChange(evaluateDecimal(event.target.value, rules, required))
            }
            onKeyDown={onKeyDown}
            onBlur={handleBlur}
          />
        </span>
      )}
    </Field>
  );
}
