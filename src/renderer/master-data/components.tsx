import type { ReactNode } from "react";
import type { ApiError } from "../../shared/ipc.types";
import type { PeriodStatus } from "../../shared/master-data.types";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { StatusBadge } from "../components/StatusBadge";
import { ErrorState, LoadingState } from "../ui/states";
import { describeMasterDataError, isForbidden, isNotFound } from "./errors";

/** Two-column definition list for record details. Empty values show a dash. */
export function DetailList({
  items,
}: {
  items: Array<{ label: string; value: ReactNode }>;
}) {
  return (
    <dl className="detail-list">
      {items.map((item) => (
        <div key={item.label} className="detail-list__row">
          <dt>{item.label}</dt>
          <dd>
            {item.value === null ||
            item.value === undefined ||
            item.value === "" ? (
              <span className="detail-list__empty">—</span>
            ) : (
              item.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Renders the API's isActive flag as text plus tone. */
export function ActiveBadge({ active }: { active: boolean }) {
  return (
    <StatusBadge tone={active ? "success" : "neutral"}>
      {active ? "Active" : "Inactive"}
    </StatusBadge>
  );
}

const PERIOD_TONES: Record<
  PeriodStatus,
  "success" | "warning" | "neutral" | "info"
> = {
  open: "success",
  closing: "warning",
  closed: "neutral",
  locked: "info",
};

/** The API's period status values, capitalised for display. */
export function PeriodStatusBadge({ status }: { status: PeriodStatus }) {
  return (
    <StatusBadge tone={PERIOD_TONES[status]}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </StatusBadge>
  );
}

export const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  asset: "Asset",
  liability: "Liability",
  equity: "Equity",
  revenue: "Revenue",
  expense: "Expense",
};

export const NORMAL_BALANCE_LABELS: Record<string, string> = {
  debit: "Debit",
  credit: "Credit",
};

/** Loading / not found / permission / other failure for a single record. */
export function RecordStatus({
  status,
  error,
  noun,
  onRetry,
  onBack,
}: {
  status: "loading" | "error";
  error: ApiError | null;
  noun: string;
  onRetry: () => void;
  onBack: () => void;
}) {
  if (status === "loading")
    return (
      <div className="page-body">
        <LoadingState variant="block" label={`Loading ${noun}…`} />
      </div>
    );
  if (error && isNotFound(error))
    return (
      <div className="page-body">
        <EmptyState
          title={`This ${noun} could not be found`}
          text="It may have been removed or belong to another company."
          size="compact"
          action={
            <Button variant="secondary" size="sm" onClick={onBack}>
              Back to list
            </Button>
          }
        />
      </div>
    );
  return (
    <div className="page-body">
      <ErrorState
        title={
          error && isForbidden(error)
            ? `You don't have access to this ${noun}`
            : `The ${noun} could not be loaded`
        }
        description={error ? describeMasterDataError(error) : undefined}
        onRetry={error && isForbidden(error) ? undefined : onRetry}
      />
    </div>
  );
}

/** Table-region failure with retry; permission failures explain without retry. */
export function ListError({
  error,
  onRetry,
  noun,
}: {
  error: ApiError;
  onRetry: () => void;
  noun: string;
}) {
  return (
    <ErrorState
      title={
        isForbidden(error)
          ? `You don't have permission to view ${noun}`
          : `${noun[0]!.toUpperCase()}${noun.slice(1)} could not be loaded`
      }
      description={describeMasterDataError(error)}
      onRetry={isForbidden(error) ? undefined : onRetry}
    />
  );
}

/** Footer under a paged list: count, more-available note, load more. */
export function ListFooter({
  shown,
  hasMore,
  loading,
  onLoadMore,
  noun,
}: {
  shown: number;
  hasMore: boolean;
  loading: boolean;
  onLoadMore: () => void;
  noun: string;
}) {
  return (
    <div className="worklist__footer">
      <span className="topbar__meta">
        {shown} {noun}
        {hasMore ? " shown · more available" : ""}
      </span>
      {hasMore ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={onLoadMore}
          disabled={loading}
        >
          {loading ? "Loading…" : "Load more"}
        </Button>
      ) : null}
    </div>
  );
}
