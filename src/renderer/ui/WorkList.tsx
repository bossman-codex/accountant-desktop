import type { ReactNode } from "react";
import { PageHeader } from "../layout/PageHeader";

export interface WorkListProps {
  title: string;
  /** One concise sentence explaining the work done in this list. */
  description?: ReactNode;
  /** Header actions, typically the primary "New" button. */
  actions?: ReactNode;
  /** Search and filter controls. */
  toolbar?: ReactNode;
  /** Short summary shown at the right of the toolbar, e.g. "6 records". */
  summary?: ReactNode;
  /** Usually a DataTable. */
  children: ReactNode;
  className?: string;
}

/**
 * Work-list pattern: page header, one toolbar row (search + filters), then a
 * table that fills the remaining space. Lists lead to records; the list is
 * where work starts, not a form.
 */
export function WorkList({
  title,
  description,
  actions,
  toolbar,
  summary,
  children,
  className,
}: WorkListProps) {
  return (
    <div className={["worklist", className].filter(Boolean).join(" ")}>
      <PageHeader title={title} actions={actions} />
      {description ? (
        <p className="worklist__description">{description}</p>
      ) : null}
      {toolbar || summary ? (
        <div className="worklist__toolbar">
          <div className="worklist__filters">{toolbar}</div>
          {summary ? <div className="worklist__summary">{summary}</div> : null}
        </div>
      ) : null}
      <div className="worklist__body">{children}</div>
    </div>
  );
}
