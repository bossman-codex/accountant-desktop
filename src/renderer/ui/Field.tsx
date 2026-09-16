import { useId, type ReactNode } from "react";

/** Attributes a Field hands to its control so errors/help are associated. */
export interface FieldControlProps {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
  "aria-required"?: true;
}

export interface FieldProps {
  /** Control id. Generated when omitted. */
  id?: string;
  label: string;
  required?: boolean;
  help?: string;
  error?: string | null;
  /** Keep the label for assistive tech but do not show it (toolbars, grid cells). */
  hideLabel?: boolean;
  className?: string;
  children: (control: FieldControlProps) => ReactNode;
}

/**
 * Consistent label / control / help / inline-error pattern. Validation text
 * renders directly under the affected control, never in a page-level box.
 */
export function Field({
  id,
  label,
  required,
  help,
  error,
  hideLabel,
  className,
  children,
}: FieldProps) {
  const generated = useId();
  const controlId = id ?? `field-${generated}`;
  const helpId = help ? `${controlId}-help` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const describedBy = [errorId, helpId].filter(Boolean).join(" ") || undefined;
  const control: FieldControlProps = {
    id: controlId,
    ...(describedBy ? { "aria-describedby": describedBy } : {}),
    ...(error ? { "aria-invalid": true as const } : {}),
    ...(required ? { "aria-required": true as const } : {}),
  };
  const classes = ["field", error ? "field--invalid" : "", className]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={classes}>
      <label
        className={hideLabel ? "visually-hidden" : "field__label"}
        htmlFor={controlId}
      >
        {label}
        {required ? (
          <span className="field__required" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>
      {children(control)}
      {error ? (
        <p id={errorId} className="field__error">
          {error}
        </p>
      ) : null}
      {help ? (
        <p id={helpId} className="field__help">
          {help}
        </p>
      ) : null}
    </div>
  );
}
