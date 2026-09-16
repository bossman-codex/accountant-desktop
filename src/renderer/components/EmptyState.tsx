import type { ReactNode } from "react";

export interface EmptyStateProps {
  title: string;
  text?: string;
  /** Optional call to action, e.g. a small secondary button. */
  action?: ReactNode;
  /** compact: tighter padding for table regions and pickers. */
  size?: "default" | "compact";
  className?: string;
}

export function EmptyState({ title, text, action, size = "default", className }: EmptyStateProps) {
  return (
    <div
      className={["empty-state", size === "compact" ? "empty-state--compact" : "", className]
        .filter(Boolean)
        .join(" ")}
    >
      <p className="empty-state__title">{title}</p>
      {text ? <p className="empty-state__text">{text}</p> : null}
      {action ? <div className="empty-state__action">{action}</div> : null}
    </div>
  );
}
