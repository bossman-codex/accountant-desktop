import type { ReactNode } from "react";
import { Button } from "../components/Button";

export interface LoadingStateProps {
  label?: string;
  /** inline: one short row; block: fills a panel/table region. */
  variant?: "inline" | "block";
  className?: string;
}

/** Restrained loading indicator: text plus a thin indeterminate bar. */
export function LoadingState({ label = "Loading…", variant = "inline", className }: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={["loading", `loading--${variant}`, className].filter(Boolean).join(" ")}
    >
      <span className="loading__bar" aria-hidden="true" />
      <span className="loading__label">{label}</span>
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
      className={["error-state", `error-state--${variant}`, className].filter(Boolean).join(" ")}
    >
      <div className="error-state__body">
        <p className="error-state__title">{title}</p>
        {description ? <p className="error-state__text">{description}</p> : null}
      </div>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
