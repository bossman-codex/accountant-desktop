import { useMemo, useState, type ReactNode } from "react";
import type { ApiError, Result } from "../../shared/ipc.types";
import type { BatchResult } from "../../shared/ledger.types";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { ConfirmationDialog } from "../ui/ConfirmationDialog";
import { DataTable, type DataTableColumn } from "../ui/DataTable";
import { BatchNotice, BooksPage, ErrorNotice, SelectBox } from "./components";

/**
 * A books register: the table of what has been recorded. Records are browsed,
 * searched, filtered, selected and opened here; creating one opens a
 * structured form (docs/ui-architecture.md). Drafts can be ticked and posted
 * or voided together, which is an action on saved records — not data entry.
 */
export interface RegisterPageProps<T> {
  title: string;
  /** Control shown before the filters, e.g. receipts / payments. */
  switcher?: ReactNode;
  /** Search and filter controls. */
  filters?: ReactNode;
  /** Primary action, normally "New …". Hidden by the caller without permission. */
  primary?: ReactNode;
  label: string;
  columns: readonly DataTableColumn<T>[];
  items: readonly T[];
  itemId: (item: T) => string;
  loading?: boolean;
  /** Rendered instead of the table when the list failed. */
  error?: ReactNode;
  /** One sentence for the empty table, e.g. the period with nothing in it. */
  empty: string;
  /**
   * Shown instead of `empty` when the register is empty because the user is
   * searching or filtering, so "no results" never reads as "no records".
   */
  noResults?: {
    /** What was searched for, shown back to the user. */
    term?: string | null;
    /** True when any filter other than the search is narrowing the list. */
    filtered?: boolean;
    /** Returns the register to its unfiltered state. */
    onClear: () => void;
  };
  /**
   * Offered in the empty state of a register that has nothing in it yet, so a
   * new company has a way in rather than a dead end. Normally the same control
   * as `primary`.
   */
  emptyAction?: ReactNode;
  onOpen?: (item: T) => void;
  /** Summary line under the table, e.g. a period or a paging note. */
  status?: ReactNode;
  onChanged: () => void;
  /** Ticked drafts can be posted or voided together. */
  drafts?: {
    isDraft: (item: T) => boolean;
    noun: [string, string];
    canPost: boolean;
    post?: (ids: string[]) => Promise<Result<BatchResult<unknown>>>;
    voidDraft?: (id: string) => Promise<Result<unknown>>;
  };
}

export function RegisterPage<T>({
  title,
  switcher,
  filters,
  primary,
  label,
  columns,
  items,
  itemId,
  loading,
  error,
  empty,
  onOpen,
  status,
  onChanged,
  drafts,
  noResults,
  emptyAction,
}: RegisterPageProps<T>) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [batch, setBatch] = useState<{
    result: BatchResult<unknown>;
    verb: string;
  } | null>(null);
  const [failure, setFailure] = useState<ApiError | string | null>(null);
  const [confirmVoid, setConfirmVoid] = useState(false);

  // "Nothing recorded" and "nothing matches what you asked for" are different
  // situations and get different words.
  const narrowed = Boolean(noResults?.term?.trim() || noResults?.filtered);

  const draftItems = useMemo(
    () => (drafts ? items.filter(drafts.isDraft) : []),
    [drafts, items],
  );
  const chosen = useMemo(
    () => draftItems.filter((item) => selected.has(itemId(item))),
    [draftItems, selected, itemId],
  );
  const plural = (count: number) =>
    `${count} ${count === 1 ? drafts?.noun[0] : drafts?.noun[1]}`;

  const toggle = (id: string, on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const tableColumns = useMemo<DataTableColumn<T>[]>(() => {
    if (!drafts || !drafts.canPost) return [...columns];
    const tick: DataTableColumn<T> = {
      key: "select",
      header: "",
      width: "2.25rem",
      render: (item) =>
        drafts.isDraft(item) ? (
          <SelectBox
            checked={selected.has(itemId(item))}
            onChange={(on) => toggle(itemId(item), on)}
            label={`Select draft ${itemId(item)}`}
            disabled={busy}
          />
        ) : null,
    };
    return [tick, ...columns];
  }, [columns, drafts, selected, busy, itemId]);

  const post = async () => {
    if (!drafts?.post || chosen.length === 0 || busy) return;
    setBusy(true);
    const result = await drafts.post(chosen.map(itemId));
    setBusy(false);
    if (!result.ok) return setFailure(result.error);
    setSelected(new Set());
    setBatch({ result: result.data, verb: "posted" });
    onChanged();
  };

  const voidDrafts = async () => {
    if (!drafts?.voidDraft || chosen.length === 0) return;
    setBusy(true);
    let voided = 0;
    for (const item of chosen) {
      const result = await drafts.voidDraft(itemId(item));
      if (result.ok) voided += 1;
      else setFailure(result.error);
    }
    setBusy(false);
    setConfirmVoid(false);
    setSelected(new Set());
    setBatch({
      result: { results: [], succeeded: voided, failed: 0 },
      verb: "voided",
    });
    onChanged();
  };

  return (
    <BooksPage
      title={title}
      actions={primary}
      notice={
        <>
          {batch ? (
            <BatchNotice
              result={batch.result}
              verb={batch.verb}
              onDismiss={() => setBatch(null)}
            />
          ) : null}
          {failure ? (
            <ErrorNotice error={failure} onDismiss={() => setFailure(null)} />
          ) : null}
        </>
      }
    >
      <div className="register">
        <div className="register__bar">
          {switcher}
          {filters}
          {drafts && drafts.canPost ? (
            <div
              className="register__draft-actions"
              role="toolbar"
              aria-label="Draft actions"
            >
              {drafts.voidDraft ? (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy || chosen.length === 0}
                  onClick={() => setConfirmVoid(true)}
                >
                  Void drafts
                </Button>
              ) : null}
              {drafts.post ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy || chosen.length === 0}
                  onClick={() => void post()}
                >
                  Post selected{chosen.length ? ` (${chosen.length})` : ""}
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
        {error ?? (
          <DataTable
            label={label}
            columns={tableColumns}
            rows={items}
            rowKey={itemId}
            selectedKey={activeKey}
            onSelect={(key) => setActiveKey(key)}
            {...(onOpen
              ? { onActivate: (_key: string, item: T) => onOpen(item) }
              : {})}
            {...(loading !== undefined ? { loading } : {})}
            emptyState={
              narrowed ? (
                <EmptyState
                  title={
                    noResults?.term
                      ? `No ${label.toLowerCase()} match “${noResults.term}”.`
                      : `No ${label.toLowerCase()} match these filters.`
                  }
                  text="Widen the search, change the filters or clear them to see the rest."
                  size="compact"
                  action={
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => noResults?.onClear()}
                    >
                      Clear {noResults?.term ? "search" : "filters"}
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  title={`No ${label.toLowerCase()} yet`}
                  text={empty}
                  size="compact"
                  {...(emptyAction ? { action: emptyAction } : {})}
                />
              )
            }
          />
        )}
        <div className="register__status">
          <span>
            {items.length} {items.length === 1 ? "record" : "records"}
            {narrowed ? " found" : ""}
          </span>
          {status}
          {chosen.length ? <span>{plural(chosen.length)} selected</span> : null}
          {/*
            Records never disappear without a reason the user can see and undo.
          */}
          {narrowed && noResults ? (
            <button
              type="button"
              className="register__clear"
              onClick={() => noResults.onClear()}
            >
              {noResults.term
                ? `Clear search “${noResults.term}”`
                : "Clear filters"}
            </button>
          ) : null}
        </div>
      </div>
      {drafts?.voidDraft ? (
        <ConfirmationDialog
          open={confirmVoid}
          title={`Void ${plural(chosen.length)}?`}
          description="Voided drafts leave the working list and can never be posted. Their history is kept."
          confirmLabel="Void"
          destructive
          busy={busy}
          onConfirm={() => void voidDrafts()}
          onCancel={() => setConfirmVoid(false)}
        />
      ) : null}
    </BooksPage>
  );
}
