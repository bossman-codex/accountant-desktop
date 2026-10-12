import type { ReactNode } from "react";

export interface InlineNoticeProps {
  tone: "info" | "warning" | "danger";
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}

/*
 * Migrated to Tailwind. The 3px left edge carries the tone; the border and
 * surface are unchanged, so a notice looks identical beside an unmigrated one.
 */
const EDGE: Record<InlineNoticeProps["tone"], string> = {
  info: "border-l-info",
  warning: "border-l-warning",
  danger: "border-l-danger",
};

/** Restrained, single-row notice for the workspace. Not a page-sized error panel. */
export function InlineNotice({
  tone,
  title,
  children,
  actions,
}: InlineNoticeProps) {
  return (
    <div
      className={
        "flex items-start gap-3 px-3 py-2 bg-surface text-text text-ui-secondary " +
        "border border-border border-l-[3px] rounded-sm " +
        EDGE[tone]
      }
      role="status"
    >
      <div className="flex-1 min-w-0">
        <div className="text-ui-label">{title}</div>
        {children ? (
          <div className="mt-0.5 text-text-secondary">{children}</div>
        ) : null}
      </div>
      {actions ? <div className="flex-none flex gap-2">{actions}</div> : null}
    </div>
  );
}
