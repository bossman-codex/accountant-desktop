import type { ReactNode } from "react";
import type { ApiError } from "../../shared/ipc.types";
import type { BatchResult } from "../../shared/ledger.types";
import { Button } from "../components/Button";
import { InlineNotice } from "../components/InlineNotice";
import { StatusBadge } from "../components/StatusBadge";
import { PageHeader } from "../layout/PageHeader";
import { describeMasterDataError } from "../master-data/errors";
import { ErrorState, LoadingState } from "../ui/states";
import { money } from "./format";

/** Standard ERP page frame: header with actions, optional parameter bar, body. */
export function BooksPage({
  title,
  actions,
  params,
  notice,
  children,
}: {
  title: string;
  actions?: ReactNode;
  params?: ReactNode;
  notice?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="page books-page">
      <PageHeader title={title} actions={actions} />
      {params ? <div className="books-params">{params}</div> : null}
      <div className="books-body">
        {notice}
        {children}
      </div>
    </div>
  );
}

export function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="books-section" aria-label={title}>
      <div className="books-section__head">
        <h2 className="section-heading">{title}</h2>
        {aside ? <div className="books-section__aside">{aside}</div> : null}
      </div>
      {children}
    </section>
  );
}

const STATUS_TONES: Record<
  string,
  "neutral" | "success" | "info" | "warning" | "danger"
> = {
  draft: "neutral",
  approved: "info",
  posted: "success",
  partially_paid: "info",
  paid: "success",
  voided: "neutral",
  reversed: "warning",
};

const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  approved: "Approved",
  posted: "Posted",
  partially_paid: "Part paid",
  paid: "Paid",
  voided: "Voided",
  reversed: "Reversed",
};

export function EntryStatus({ status }: { status: string }) {
  return (
    <StatusBadge tone={STATUS_TONES[status] ?? "neutral"}>
      {STATUS_LABELS[status] ?? status}
    </StatusBadge>
  );
}

/** Right-aligned accounting figure. */
export function Money({
  value,
  strong,
}: {
  value: string | null | undefined;
  strong?: boolean;
}) {
  return (
    <span className={`money${strong ? " money--strong" : ""}`}>
      {money(value)}
    </span>
  );
}

/** Checkbox cell for selecting drafts in a register table. */
export function SelectBox({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <input
      type="checkbox"
      className="select-box"
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onClick={(event) => event.stopPropagation()}
      onChange={(event) => onChange(event.target.checked)}
    />
  );
}

export function LoadOrError({
  status,
  error,
  onRetry,
  noun,
}: {
  status: string;
  error: ApiError | null;
  onRetry: () => void;
  noun: string;
}) {
  if (status === "loading")
    return <LoadingState variant="block" label={`Loading ${noun}…`} />;
  if (status === "error" && error)
    return (
      <ErrorState
        title={`${noun[0]!.toUpperCase()}${noun.slice(1)} could not be loaded`}
        description={describeMasterDataError(error)}
        onRetry={onRetry}
      />
    );
  return null;
}

/** Summary of a batch operation: how many succeeded, and the first failures. */
export function BatchNotice({
  result,
  verb,
  onDismiss,
  extra,
}: {
  result: BatchResult<unknown>;
  verb: string;
  onDismiss: () => void;
  extra?: string;
}) {
  const failures = result.results.filter((r) => !r.ok);
  const title = failures.length
    ? `${result.succeeded} ${verb}, ${failures.length} not ${verb}. Rows that were not ${verb} stay on the sheet; select a red row number to see why.`
    : `${result.succeeded} ${verb}.`;
  return (
    <InlineNotice
      tone={failures.length || extra ? "warning" : "info"}
      title={extra ? `${title} ${extra}` : title}
      actions={
        <Button variant="ghost" size="sm" onClick={onDismiss}>
          Dismiss
        </Button>
      }
    />
  );
}

export function ErrorNotice({
  error,
  onDismiss,
}: {
  error: ApiError | string;
  onDismiss: () => void;
}) {
  return (
    <InlineNotice
      tone="danger"
      title={typeof error === "string" ? error : describeMasterDataError(error)}
      actions={
        <Button variant="ghost" size="sm" onClick={onDismiss}>
          Dismiss
        </Button>
      }
    />
  );
}

/** Report review reasons, shown quietly under the title (never as a modal). */
export function ReviewReasons({ reasons }: { reasons: string[] }) {
  if (!reasons.length) return null;
  const readable = reasons.map((r) =>
    r
      .replace(/^REPORT_/, "")
      .replace(/_/g, " ")
      .toLowerCase(),
  );
  return (
    <p className="review-reasons">
      Needs accountant confirmation: {readable.join("; ")}.
    </p>
  );
}
