import type { ReactNode } from "react";
import { Button } from "../components/Button";

export interface LoadingStateProps {
  label?: string;
  /** inline: one short row; block: fills a panel/table region. */
  variant?: "inline" | "block";
  className?: string;
}

/*
 * Migrated to Tailwind. The bar is still a pseudo-element sliding inside a
 * clipped track, and it still stops for `prefers-reduced-motion` — expressed
 * here with `motion-reduce:`, which is the same media query.
 */
const BAR =
  "relative block h-[3px] overflow-hidden rounded-pill bg-border " +
  "after:content-[''] after:absolute after:inset-y-0 after:left-0 " +
  "after:w-2/5 after:bg-primary after:animate-loading-slide " +
  "motion-reduce:after:animate-none motion-reduce:after:w-full " +
  "motion-reduce:after:opacity-40";

/** Restrained loading indicator: text plus a thin indeterminate bar. */
export function LoadingState({
  label = "Loading…",
  variant = "inline",
  className,
}: LoadingStateProps) {
  const block = variant === "block";
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={[
        "flex gap-2 text-text-secondary text-ui-secondary",
        block ? "flex-col items-stretch py-4" : "items-center",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <span
        className={`${BAR} ${block ? "w-full" : "w-24"}`}
        aria-hidden="true"
      />
      <span>{label}</span>
    </div>
  );
}

export interface ErrorStateProps {
  title: string;
  /** Human-readable explanation. Never a stack trace or raw error code. */
  description?: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  variant?: "inline" | "block";
  className?: string;
}

/** Local or workspace-level failure presentation with an optional retry. */
export function ErrorState({
  title,
  description,
  onRetry,
  retryLabel = "Retry",
  variant = "block",
  className,
}: ErrorStateProps) {
  return (
    <div
      role="status"
      className={[
        "flex items-center justify-between gap-3 bg-surface rounded-sm",
        "border border-border border-l-[3px] border-l-danger",
        variant === "inline" ? "px-3 py-2" : "px-4 py-3",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div>
        <p className="text-ui-label text-text">{title}</p>
        {description ? (
          <p className="mt-0.5 text-ui-secondary text-text-secondary">
            {description}
          </p>
        ) : null}
      </div>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
