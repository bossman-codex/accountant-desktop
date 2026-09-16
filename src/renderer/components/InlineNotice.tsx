import type { ReactNode } from "react";

export interface InlineNoticeProps {
  tone: "info" | "warning" | "danger";
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}

/** Restrained, single-row notice for the workspace. Not a page-sized error panel. */
export function InlineNotice({ tone, title, children, actions }: InlineNoticeProps) {
  return (
    <div className={`notice notice--${tone}`} role="status">
      <div className="notice__body">
        <div className="notice__title">{title}</div>
        {children ? <div className="notice__text">{children}</div> : null}
      </div>
      {actions ? <div className="notice__actions">{actions}</div> : null}
    </div>
  );
}
