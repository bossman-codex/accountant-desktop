import { useId, type FormEvent, type ReactNode } from "react";

/**
 * Structured form layout for creating and editing accounting records
 * (docs/ui-architecture.md). Tables browse and review records; forms create
 * and edit them. A form is never the module itself: it is opened from a table
 * or a record and returns there when it is finished or cancelled.
 */

/** A titled group of related fields. Restrained rule, never a decorative card. */
export function FormSection({
  title,
  description,
  aside,
  children,
  className,
}: {
  title: string;
  description?: ReactNode;
  /** Right-hand content of the section head, e.g. a running total. */
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <section
      className={["form-section", className].filter(Boolean).join(" ")}
      aria-labelledby={id}
    >
      <div className="form-section__head">
        <h2 id={id} className="section-heading">
          {title}
        </h2>
        {aside ? <div className="form-section__aside">{aside}</div> : null}
      </div>
      {description ? (
        <p className="form-section__description">{description}</p>
      ) : null}
      <div className="form-section__body">{children}</div>
    </section>
  );
}

/**
 * One row of fields. Desktop forms put related short fields side by side;
 * `columns` is the number of equal columns at normal desktop widths, and the
 * row stacks on narrow windows. Widths are bounded by the form, so a date
 * field never stretches across the window.
 */
export function FormRow({
  columns = 2,
  children,
  className,
}: {
  columns?: 1 | 2 | 3 | 4;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={[`form-row form-row--${columns}`, className]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </div>
  );
}

/** Primary and secondary actions for a form. Primary sits last (right). */
export function FormActions({
  children,
  aside,
  className,
}: {
  children: ReactNode;
  /** Left-hand content, e.g. a totals summary or a saving message. */
  aside?: ReactNode;
  className?: string;
}) {
  return (
    <div className={["form-actions", className].filter(Boolean).join(" ")}>
      <div className="form-actions__aside">{aside}</div>
      <div className="form-actions__buttons">{children}</div>
    </div>
  );
}

/**
 * A create/edit form that takes over the workspace, with the record's own
 * heading and a back link to the table it came from. Used where a dialog
 * would be too small (documents with line items).
 */
export function FormPage({
  title,
  subtitle,
  back,
  notice,
  children,
  actions,
  onSubmit,
}: {
  title: string;
  subtitle?: ReactNode;
  back: { label: string; onSelect: () => void };
  /** Form-level message (a failure the fields cannot explain). */
  notice?: ReactNode;
  children: ReactNode;
  actions: ReactNode;
  /** When given, the body is a real <form> and Enter submits it. */
  onSubmit?: (event: FormEvent) => void;
}) {
  const body = (
    <>
      <div className="form-page__body">{children}</div>
      {notice ? <div className="form-page__notice">{notice}</div> : null}
      {actions}
    </>
  );
  return (
    <div className="page form-page">
      <div className="form-page__head">
        <button
          type="button"
          className="form-page__back"
          aria-label={back.label}
          onClick={back.onSelect}
        >
          <span aria-hidden="true">← </span>
          {back.label}
        </button>
        <h1 className="page-header__title">{title}</h1>
        {subtitle ? <p className="form-page__subtitle">{subtitle}</p> : null}
      </div>
      {onSubmit ? (
        <form className="form-page__form" onSubmit={onSubmit} noValidate>
          {body}
        </form>
      ) : (
        <div className="form-page__form">{body}</div>
      )}
    </div>
  );
}

/** Label / value pairs under a line-items table: subtotal, tax, total. */
export function TotalsPanel({
  rows,
  label = "Totals",
}: {
  rows: readonly {
    label: string;
    value: ReactNode;
    strong?: boolean;
    tone?: "danger";
  }[];
  label?: string;
}) {
  return (
    <dl className="totals" aria-label={label}>
      {rows.map((row) => (
        <div
          key={row.label}
          className={[
            "totals__row",
            row.strong ? "totals__row--strong" : "",
            row.tone ? `totals__row--${row.tone}` : "",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          <dt>{row.label}</dt>
          <dd className="num">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
