import type { ReactNode } from "react";
import { Icon } from "../components/Icon";

export interface RecordHeaderProps {
  /** Primary identifier, e.g. a reference number. */
  title: string;
  /** Secondary line, e.g. the party the record belongs to. */
  subtitle?: string;
  /** Usually a StatusBadge. */
  status?: ReactNode;
  /** Usually a RecordToolbar. */
  actions?: ReactNode;
  /** Link back to the list this record was opened from. */
  back?: { label: string; onSelect: () => void };
  /** Compact metadata rendered under the subtitle. */
  meta?: ReactNode;
  className?: string;
}

/**
 * Header for master/detail record workspaces: back context, title with
 * status, subtitle, and a compact action area. Not a page-sized card.
 */
export function RecordHeader({
  title,
  subtitle,
  status,
  actions,
  back,
  meta,
  className,
}: RecordHeaderProps) {
  return (
    <header className={["record-header", className].filter(Boolean).join(" ")}>
      <div className="record-header__main">
        {back ? (
          <button
            type="button"
            className="record-header__back"
            onClick={back.onSelect}
          >
            <Icon name="back" />
            <span>{back.label}</span>
          </button>
        ) : null}
        <div className="record-header__title-row">
          <h1 className="record-header__title">{title}</h1>
          {status}
        </div>
        {subtitle ? (
          <p className="record-header__subtitle">{subtitle}</p>
        ) : null}
        {meta ? <div className="record-header__meta">{meta}</div> : null}
      </div>
      {actions ? <div className="record-header__actions">{actions}</div> : null}
    </header>
  );
}
