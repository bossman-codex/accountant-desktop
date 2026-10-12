import type { ReactNode } from "react";
import { Button } from "../components/Button";

export interface FilterBarProps {
  /** Filter controls (selects, date inputs, pickers). */
  children: ReactNode;
  /** Number of filters currently applied; enables the clear control. */
  activeCount?: number;
  onClear?: () => void;
  label?: string;
  className?: string;
}

/**
 * One compact row that hosts filter controls beside a search box. Domain
 * filters (status, date range, party) are added by later phases as children.
 */
export function FilterBar({
  children,
  activeCount = 0,
  onClear,
  label = "Filters",
  className,
}: FilterBarProps) {
  return (
    <div
      role="group"
      aria-label={label}
      className={["filterbar", className].filter(Boolean).join(" ")}
    >
      {children}
      {onClear ? (
        <Button
          variant="ghost"
          size="sm"
          className="filterbar__clear"
          onClick={onClear}
          disabled={activeCount === 0}
        >
          Clear filters{activeCount > 0 ? ` (${activeCount})` : ""}
        </Button>
      ) : null}
    </div>
  );
}
