import type { Ref } from "react";
import { Field } from "./Field";

export interface TextAreaProps {
  id?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
  help?: string;
  error?: string | null;
  required?: boolean;
  disabled?: boolean;
  maxLength?: number;
  className?: string;
  textareaRef?: Ref<HTMLTextAreaElement>;
}

/** Multi-line text on the Field pattern (addresses, descriptions). */
export function TextArea({
  id,
  label,
  value,
  onChange,
  rows = 3,
  placeholder,
  help,
  error,
  required,
  disabled,
  maxLength,
  className,
  textareaRef,
}: TextAreaProps) {
  return (
    <Field
      id={id}
      label={label}
      required={required}
      help={help}
      error={error}
      className={className}
    >
      {(control) => (
        <span
          className={`input input--multiline${disabled ? " input--disabled" : ""}`}
        >
          <textarea
            {...control}
            ref={textareaRef}
            className="input__control input__control--multiline"
            rows={rows}
            value={value}
            placeholder={placeholder}
            disabled={disabled}
            maxLength={maxLength}
            spellCheck={false}
            onChange={(event) => onChange(event.target.value)}
          />
        </span>
      )}
    </Field>
  );
}
