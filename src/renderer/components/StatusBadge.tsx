import type { HTMLAttributes, ReactNode } from "react";
import type { BadgeTone } from "../app/connection";

export interface StatusBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  children: ReactNode;
}

/** Compact status pill. Always carries text; the dot is decorative. */
export function StatusBadge({
  tone = "neutral",
  className,
  children,
  ...rest
}: StatusBadgeProps) {
  const classes = ["badge", tone === "neutral" ? "" : `badge--${tone}`, className]
    .filter(Boolean)
    .join(" ");
  return (
    <span className={classes} data-tone={tone} {...rest}>
      <span className="badge__dot" aria-hidden="true" />
      {children}
    </span>
  );
}
