import type { ReactNode } from "react";

export interface PageHeaderProps {
  title: string;
  /** Toolbar slot: compact actions aligned to the right of the title. */
  actions?: ReactNode;
}

/** Compact workspace header: one row, title left, toolbar right. */
export function PageHeader({ title, actions }: PageHeaderProps) {
  return (
    <div className="page-header">
      <h1 className="page-header__title">{title}</h1>
      {actions ? <div className="page-header__actions">{actions}</div> : null}
    </div>
  );
}
