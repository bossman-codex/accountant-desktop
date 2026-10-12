import type { HTMLAttributes, ReactNode } from "react";
import type { BadgeTone } from "../app/connection";

export interface StatusBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  children: ReactNode;
}

/*
 * Migrated to Tailwind. Same 20px pill, same approved badge pairs. `data-tone`
 * stays: tests and tours identify a status by tone, not by colour.
 */
const BASE =
  "inline-flex items-center gap-1.5 h-5 px-2 rounded-pill " +
  "text-ui-label whitespace-nowrap";

const TONES: Record<BadgeTone, string> = {
  neutral: "bg-badge-neutral-bg text-badge-neutral-text",
  success: "bg-badge-success-bg text-badge-success-text",
  warning: "bg-badge-warning-bg text-badge-warning-text",
  danger: "bg-badge-danger-bg text-badge-danger-text",
  info: "bg-badge-info-bg text-badge-info-text",
};

/** Compact status pill. Always carries text; the dot is decorative. */
export function StatusBadge({
  tone = "neutral",
  className,
  children,
  ...rest
}: StatusBadgeProps) {
  const classes = [BASE, TONES[tone], className].filter(Boolean).join(" ");
  return (
    <span className={classes} data-tone={tone} {...rest}>
      <span
        className="w-[7px] h-[7px] flex-none rounded-full bg-current"
        aria-hidden="true"
      />
      {children}
    </span>
  );
}
