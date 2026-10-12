import { useState, type KeyboardEvent, type Ref } from "react";
import { Field } from "./Field";

export interface PasswordInputProps {
  id?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  help?: string;
  error?: string | null;
  required?: boolean;
  disabled?: boolean;
  /** "current-password" for sign-in, "new-password" for creation. */
  autoComplete: "current-password" | "new-password";
  inputRef?: Ref<HTMLInputElement>;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
}

/** Password field with an accessible show/hide toggle. Never echoes the value. */
export function PasswordInput({
  id,
  label,
  value,
  onChange,
  help,
  error,
  required,
  disabled,
  autoComplete,
  inputRef,
  onKeyDown,
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  return (
    <Field id={id} label={label} required={required} help={help} error={error}>
      {(control) => (
        <span className={`input${disabled ? " input--disabled" : ""}`}>
          <input
            {...control}
            ref={inputRef}
            className="input__control"
            type={visible ? "text" : "password"}
            value={value}
            disabled={disabled}
            autoComplete={autoComplete}
            spellCheck={false}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={onKeyDown}
          />
          <button
            type="button"
            className="input__button input__button--text"
            aria-label={
              visible
                ? `Hide ${label.toLowerCase()}`
                : `Show ${label.toLowerCase()}`
            }
            aria-pressed={visible}
            disabled={disabled}
            onClick={() => setVisible((current) => !current)}
          >
            {visible ? "Hide" : "Show"}
          </button>
        </span>
      )}
    </Field>
  );
}
