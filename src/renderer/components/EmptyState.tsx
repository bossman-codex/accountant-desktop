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

/*
 * Migrated to Tailwind. Unchanged: the dashed outline that marks a region as
 * empty rather than broken, and the tighter solid-bordered compact variant.
 */
export function EmptyState({
  title,
  text,
  action,
  size = "default",
  className,
}: EmptyStateProps) {
  const compact = size === "compact";
  return (
    <div
      className={[
        "text-center rounded-md border",
        compact
          ? "px-4 py-3 border-solid border-border"
          : "px-4 py-6 border-dashed border-border-strong",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <p className="text-ui-section text-text">{title}</p>
      {text ? <p className="mt-1 text-ui-secondary text-text-secondary">{text}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
