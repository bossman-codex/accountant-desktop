import { useMemo, useRef, useState, type FormEvent } from "react";
import type {
  LedgerLine,
  MatchCandidate,
  ReconciliationMatch,
  ReconciliationSummary,
  StatementLine,
} from "../../shared/reconciliation.types";
import { useIdentity } from "../app/identity";
import { navigate, recordRoute } from "../app/router";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { InlineNotice } from "../components/InlineNotice";
import { StatusBadge } from "../components/StatusBadge";
import { isZero, money, shortDate, sourceLabel } from "../books/format";
import { ConfirmationDialog } from "../ui/ConfirmationDialog";
import { DataTable, type DataTableColumn } from "../ui/DataTable";
import { Dialog } from "../ui/Dialog";
import { RecordHeader } from "../ui/RecordHeader";
import { RecordToolbar } from "../ui/RecordToolbar";
import { Tabs, TabPanel } from "../ui/Tabs";
import { TextArea } from "../ui/TextArea";
import { useToasts } from "../ui/Toasts";
import { FormActions, FormRow } from "../ui/form/FormLayout";
import { DetailList, RecordStatus } from "../master-data/components";
import { useDesktop, useQuery } from "../master-data/hooks";
import {
  DATE_BASIS_LABELS,
  describeReconciliationError,
  directionLabel,
  matchTypeLabel,
  reviewSummary,
} from "./reconciliation-labels";

type Tab = "statement" | "ledger" | "matched";

const moneyIn = (l: { direction: string; amount: string }) =>
  l.direction === "inflow" ? money(l.amount) : "";
const moneyOut = (l: { direction: string; amount: string }) =>
  l.direction === "outflow" ? money(l.amount) : "";

const ledgerSource = (l: LedgerLine) =>
  l.isReversal ? `${sourceLabel(l.sourceType)} reversal` : sourceLabel(l.sourceType);

/** A difference as people read it: zero is "Agrees", anything else is shown. */
function Difference({ value }: { value: string }) {
  return isZero(value) ? (
    <StatusBadge tone="success">Agrees</StatusBadge>
  ) : (
    <span className="num">{money(value)}</span>
  );
}

/**
 * One bank statement reconciled against the ledger. The statement is the
 * bank's evidence and the ledger is the books; this page only pairs them up.
 * It never creates, edits or posts an accounting entry: a missing entry is
 * recorded in the books first, then matched here.
 */
export function ReconciliationWorkspace({ id }: { id: string }) {
  const desktop = useDesktop();
  const toasts = useToasts();
  const { can } = useIdentity();
  const summary = useQuery(
    desktop ? () => desktop.reconciliation.get(id) : null,
    `reconciliation:${id}`,
  );
  const data = summary.data;
  const statementId = data?.bankStatementId ?? null;
  const bankAccountId = data?.bankAccountId ?? null;
  const statement = useQuery(
    desktop && statementId ? () => desktop.reconciliation.statement(statementId) : null,
    `bank-statement:${statementId ?? "none"}`,
  );
  const account = useQuery(
    desktop && bankAccountId ? () => desktop.bankAccounts.get(bankAccountId) : null,
    `bank-account:${bankAccountId ?? "none"}`,
  );
  const [tab, setTab] = useState<Tab>("statement");
  const [selectedMatch, setSelectedMatch] = useState<string | null>(null);
  const [matching, setMatching] = useState<StatementLine | null>(null);
  const [unmatching, setUnmatching] = useState<ReconciliationMatch | null>(null);
  const [confirmComplete, setConfirmComplete] = useState(false);
  const [busy, setBusy] = useState<"auto" | "complete" | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const back = () =>
    bankAccountId
      ? navigate(recordRoute("bank-accounts", bankAccountId))
      : navigate("#/bank-accounts");
  const backLink = { label: account.data?.accountName ?? "Bank account", onSelect: back };

  if (summary.status !== "ready" || !data)
    return (
      <div className="page">
        <RecordHeader title="Reconciliation" back={backLink} />
        <RecordStatus
          status={summary.status === "error" ? "error" : "loading"}
          error={summary.error}
          noun="reconciliation"
          onRetry={summary.reload}
          onBack={back}
        />
      </div>
    );

  const open = data.status === "in_progress";
  const reconcile = can("bank.reconcile") && open;
  const statementLines = new Map(
    (statement.data?.transactions ?? []).map((t) => [t.id, t] as const),
  );
  const reviewFor = new Map(
    data.reviewRequiredItems.map((r) => [r.bankTransactionId, r.reasons] as const),
  );
  const toMatch = data.unmatchedBankItems;
  const ledgerOnly = data.unmatchedLedgerItems;
  const matched = data.matchedItems;
  const selectedMatchRow = matched.find((m) => m.id === selectedMatch) ?? null;

  const autoMatch = async () => {
    if (!desktop || busy) return;
    setBusy("auto");
    setFailure(null);
    const result = await desktop.reconciliation.autoMatch(id);
    setBusy(null);
    if (!result.ok) return setFailure(describeReconciliationError(result.error));
    summary.reload();
    const { created, needsReview } = result.data;
    toasts.confirm(
      created ? `Matched ${created} ${created === 1 ? "line" : "lines"}` : "No new exact matches",
      needsReview ? `${needsReview} still need matching by hand` : undefined,
    );
  };

  const complete = async () => {
    if (!desktop || busy) return;
    setBusy("complete");
    setFailure(null);
    const result = await desktop.reconciliation.complete(id);
    setBusy(null);
    setConfirmComplete(false);
    if (!result.ok) return setFailure(describeReconciliationError(result.error));
    summary.reload();
    toasts.confirm("Reconciliation completed");
  };

  const status = !open ? (
    data.changedSinceCompletion ? (
      <StatusBadge tone="warning">Completed · ledger changed since</StatusBadge>
    ) : (
      <StatusBadge tone="success">Completed</StatusBadge>
    )
  ) : (
    <StatusBadge tone="info">In progress</StatusBadge>
  );

  return (
    <div className="page">
      <RecordHeader
        title={statement.data?.statementReference ?? "Bank statement"}
        subtitle={`${account.data?.accountName ?? "Bank account"} · ${shortDate(data.periodStart)} – ${shortDate(data.periodEnd)}`}
        status={status}
        back={backLink}
        meta={`Ledger entries compared by ${DATE_BASIS_LABELS[data.dateBasis].toLowerCase()} · ${data.currencyCode}${data.completedAt ? ` · completed ${shortDate(data.completedAt)}` : ""}`}
        actions={
          reconcile ? (
            <RecordToolbar
              label="Reconciliation actions"
              primary={{
                id: "auto",
                label: busy === "auto" ? "Matching…" : "Match automatically",
                onSelect: autoMatch,
                disabled: busy !== null || toMatch.length === 0,
              }}
              secondary={[
                {
                  id: "complete",
                  label: "Complete reconciliation",
                  onSelect: () => setConfirmComplete(true),
                  disabled: busy !== null || !data.canComplete,
                },
              ]}
            />
          ) : undefined
        }
      />
      <div className="record-body">
        <Notices data={data} />
        {failure ? <InlineNotice tone="danger" title={failure} /> : null}

        <section className="record-section" aria-labelledby="rc-balances">
          <h2 id="rc-balances" className="section-heading">Balances</h2>
          <BalanceTable data={data} />
          <DetailList
            items={[
              {
                label: "Statement lines add up",
                value: isZero(data.statementActivityDifference) ? (
                  <StatusBadge tone="success">Yes</StatusBadge>
                ) : (
                  <span>
                    No: <span className="num">{money(data.statementActivityDifference)}</span>{" "}
                    of the change in the statement balance isn't covered by its lines
                  </span>
                ),
              },
              { label: "Statement lines still to match", value: String(toMatch.length) },
              {
                label: "Ledger entries not on the statement",
                value: String(ledgerOnly.length),
              },
            ]}
          />
        </section>

        <section className="record-section" aria-label="Lines">
          <Tabs
            label="Reconciliation lines"
            idPrefix="rc"
            value={tab}
            onChange={(v) => setTab(v as Tab)}
            tabs={[
              { id: "statement", label: "Statement lines to match", count: toMatch.length },
              { id: "ledger", label: "Ledger entries not on statement", count: ledgerOnly.length },
              { id: "matched", label: "Matched", count: matched.length },
            ]}
          />
          <TabPanel id="statement" idPrefix="rc" active={tab === "statement"}>
            {reconcile ? (
              // A click (or Enter) on a line opens matching, as rows do everywhere.
              <p className="muted">
                Open a line to match it to the ledger entry it belongs to.
              </p>
            ) : null}
            <StatementLinesTable
              rows={toMatch}
              review={reviewFor}
              selectedKey={matching?.id ?? null}
              onSelect={() => undefined}
              onActivate={reconcile ? (row) => setMatching(row) : undefined}
            />
          </TabPanel>
          <TabPanel id="ledger" idPrefix="rc" active={tab === "ledger"}>
            <p className="muted">
              Entries in the books for this period with no statement line matched
              to them yet. A bank charge or interest the books don't have yet
              must first be recorded as an entry in the books; then match it here.
            </p>
            <LedgerTable rows={ledgerOnly} reconciliationId={id} />
          </TabPanel>
          <TabPanel id="matched" idPrefix="rc" active={tab === "matched"}>
            {reconcile ? (
              // Actions sit on the left: the toast stack owns the bottom-right corner.
              <div className="flex items-center gap-3">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!selectedMatchRow}
                  onClick={() => selectedMatchRow && setUnmatching(selectedMatchRow)}
                >
                  Remove match…
                </Button>
                <span className="muted">Matches can be removed while the reconciliation is in progress.</span>
              </div>
            ) : null}
            <MatchedTable
              rows={matched}
              lines={statementLines}
              selectedKey={selectedMatch}
              onSelect={setSelectedMatch}
            />
          </TabPanel>
        </section>
      </div>

      <MatchDialog
        // A fresh form for every line.
        key={matching?.id ?? "none"}
        reconciliationId={id}
        line={matching}
        onClose={() => setMatching(null)}
        onMatched={() => {
          setMatching(null);
          summary.reload();
          toasts.confirm("Line matched");
        }}
      />
      <UnmatchDialog
        reconciliationId={id}
        match={unmatching}
        line={unmatching ? statementLines.get(unmatching.bankTransactionId) ?? null : null}
        onClose={() => setUnmatching(null)}
        onRemoved={() => {
          setUnmatching(null);
          setSelectedMatch(null);
          summary.reload();
          toasts.confirm("Match removed");
        }}
      />
      <ConfirmationDialog
        open={confirmComplete}
        title="Complete reconciliation?"
        description="Every line is matched and the balances agree. Completing records this reconciliation as final. It can't be reopened or changed afterwards."
        confirmLabel="Complete reconciliation"
        onConfirm={complete}
        onCancel={() => setConfirmComplete(false)}
        busy={busy === "complete"}
      />
    </div>
  );
}

function Notices({ data }: { data: ReconciliationSummary }) {
  if (data.status === "completed")
    return data.changedSinceCompletion ? (
      <InlineNotice tone="warning" title="The ledger has changed since this reconciliation was completed.">
        An entry dated in this period was posted or reversed after completion.
        The completed record is kept as it was; the figures below show the
        ledger as it is now.
      </InlineNotice>
    ) : null;
  if (data.completionPolicy === null)
    return (
      <InlineNotice tone="info" title="Completing reconciliations is switched off for now.">
        An accountant needs to confirm the rule for when a reconciliation counts
        as complete. Until then you can import statements, match lines and
        review differences, but not mark a reconciliation complete.
      </InlineNotice>
    );
  if (data.satisfiesStrictCriteria)
    return (
      <InlineNotice tone="info" title="Every line is matched and the balances agree. This reconciliation can be completed." />
    );
  return null;
}

interface BalanceRow {
  key: string;
  label: string;
  statement: string;
  ledger: string;
  difference: string;
}
function BalanceTable({ data }: { data: ReconciliationSummary }) {
  const rows: BalanceRow[] = [
    {
      key: "opening",
      label: `Opening balance · ${shortDate(data.periodStart)}`,
      statement: data.statementOpeningBalance,
      ledger: data.ledgerOpeningBalance,
      difference: data.openingDifference,
    },
    {
      key: "closing",
      label: `Closing balance · ${shortDate(data.periodEnd)}`,
      statement: data.statementClosingBalance,
      ledger: data.ledgerClosingBalance,
      difference: data.difference,
    },
  ];
  const columns: DataTableColumn<BalanceRow>[] = [
    { key: "label", header: "", value: (r) => r.label },
    { key: "statement", header: "Bank statement", numeric: true, width: "10rem", value: (r) => money(r.statement) },
    { key: "ledger", header: "Ledger", numeric: true, width: "10rem", value: (r) => money(r.ledger) },
    {
      key: "difference",
      header: "Difference",
      numeric: true,
      width: "10rem",
      value: (r) => r.difference,
      render: (r) => <Difference value={r.difference} />,
    },
  ];
  return <DataTable label="Statement and ledger balances" columns={columns} rows={rows} rowKey={(r) => r.key} />;
}

function StatementLinesTable({
  rows,
  review,
  selectedKey,
  onSelect,
  onActivate,
}: {
  rows: readonly StatementLine[];
  review: ReadonlyMap<string, string[]>;
  selectedKey: string | null;
  onSelect: (key: string) => void;
  onActivate?: (row: StatementLine) => void;
}) {
  const columns: DataTableColumn<StatementLine>[] = [
    { key: "date", header: "Date", width: "7.5rem", value: (l) => l.transactionDate, render: (l) => shortDate(l.transactionDate), sortable: true },
    { key: "description", header: "Description", value: (l) => l.description, sortable: true },
    { key: "reference", header: "Reference", width: "9rem", value: (l) => l.reference ?? "" },
    { key: "in", header: "Money in", numeric: true, width: "8rem", value: moneyIn },
    { key: "out", header: "Money out", numeric: true, width: "8rem", value: moneyOut },
    {
      key: "why",
      header: "Why it wasn't matched automatically",
      width: "16rem",
      value: (l) => reviewSummary(review.get(l.id) ?? l.reviewReasons),
    },
  ];
  return (
    <DataTable
      label="Statement lines to match"
      columns={columns}
      rows={rows}
      rowKey={(l) => l.id}
      selectedKey={selectedKey}
      onSelect={(key) => onSelect(key)}
      onActivate={onActivate ? (_k, row) => onActivate(row) : undefined}
      emptyState={<EmptyState title="Every statement line is matched" size="compact" />}
    />
  );
}

function LedgerTable({
  rows,
  reconciliationId,
}: {
  rows: readonly LedgerLine[];
  reconciliationId: string;
}) {
  const columns: DataTableColumn<LedgerLine>[] = [
    { key: "date", header: "Date", width: "7.5rem", value: (l) => l.reportDate, render: (l) => shortDate(l.reportDate), sortable: true },
    { key: "source", header: "Entry", width: "9rem", value: ledgerSource },
    { key: "reference", header: "Reference", width: "9rem", value: (l) => l.reference ?? "" },
    {
      key: "description",
      header: "Description",
      value: (l) =>
        l.matchSessionId && l.matchSessionId !== reconciliationId
          ? `${l.description ?? ""} (matched in another reconciliation)`
          : (l.description ?? ""),
    },
    { key: "in", header: "Money in", numeric: true, width: "8rem", value: moneyIn },
    { key: "out", header: "Money out", numeric: true, width: "8rem", value: moneyOut },
  ];
  return (
    <DataTable
      label="Ledger entries not on statement"
      columns={columns}
      rows={rows}
      rowKey={(l) => l.id}
      emptyState={<EmptyState title="Every ledger entry in this period is matched" size="compact" />}
    />
  );
}

function MatchedTable({
  rows,
  lines,
  selectedKey,
  onSelect,
}: {
  rows: readonly ReconciliationMatch[];
  lines: ReadonlyMap<string, StatementLine>;
  selectedKey: string | null;
  onSelect: (key: string) => void;
}) {
  const line = (m: ReconciliationMatch) => lines.get(m.bankTransactionId);
  const columns: DataTableColumn<ReconciliationMatch>[] = [
    { key: "date", header: "Date", width: "7.5rem", value: (m) => line(m)?.transactionDate ?? "", render: (m) => shortDate(line(m)?.transactionDate) },
    { key: "description", header: "Statement line", value: (m) => line(m)?.description ?? "" },
    {
      key: "in",
      header: "Money in",
      numeric: true,
      width: "8rem",
      value: (m) => (line(m)?.direction === "inflow" ? money(m.matchedAmount) : ""),
    },
    {
      key: "out",
      header: "Money out",
      numeric: true,
      width: "8rem",
      value: (m) => (line(m)?.direction === "outflow" ? money(m.matchedAmount) : ""),
    },
    { key: "how", header: "Matched", width: "7rem", value: (m) => matchTypeLabel(m.matchType) },
    { key: "reason", header: "Reason", width: "14rem", value: (m) => m.reason ?? "" },
    { key: "when", header: "On", width: "7.5rem", value: (m) => shortDate(m.matchedAt) },
  ];
  return (
    <DataTable
      label="Matched lines"
      columns={columns}
      rows={rows}
      rowKey={(m) => m.id}
      selectedKey={selectedKey}
      onSelect={(key) => onSelect(key)}
      emptyState={<EmptyState title="Nothing matched yet" text="Use Match automatically, or match lines one at a time." size="compact" />}
    />
  );
}

function MatchDialog({
  reconciliationId,
  line,
  onClose,
  onMatched,
}: {
  reconciliationId: string;
  line: StatementLine | null;
  onClose: () => void;
  onMatched: () => void;
}) {
  const desktop = useDesktop();
  const lineId = line?.id ?? null;
  const candidates = useQuery(
    desktop && lineId
      ? () => desktop.reconciliation.candidates({ reconciliationId, bankTransactionId: lineId })
      : null,
    `rc-candidates:${reconciliationId}:${lineId ?? "none"}`,
  );
  const [chosen, setChosen] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<{ chosen?: string; reason?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const options = useMemo(
    () => (lineId && candidates.status === "ready" ? candidates.data.candidates : []),
    [candidates, lineId],
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current || !desktop || !line) return;
    const next: typeof errors = {};
    if (!chosen) next.chosen = "Choose the ledger entry this line belongs to.";
    if (!reason.trim()) next.reason = "Say why these belong together.";
    setErrors(next);
    if (next.chosen || next.reason) return;
    inFlight.current = true;
    setPending(true);
    setFailure(null);
    const result = await desktop.reconciliation.match({
      reconciliationId,
      bankTransactionId: line.id,
      journalLineId: chosen!,
      reason: reason.trim(),
    });
    inFlight.current = false;
    setPending(false);
    if (!result.ok) return setFailure(describeReconciliationError(result.error));
    onMatched();
  };

  const columns: DataTableColumn<MatchCandidate>[] = [
    // The dialog is narrow: the reference rides with the description.
    { key: "date", header: "Date", width: "7.5rem", value: (c) => c.reportDate, render: (c) => shortDate(c.reportDate) },
    { key: "source", header: "Entry", width: "5.5rem", value: ledgerSource },
    {
      key: "description",
      header: "Description",
      value: (c) => [c.reference, c.description].filter(Boolean).join(" · "),
    },
    {
      key: "fit",
      header: "",
      width: "8.5rem",
      value: (c) => (c.automaticEligible ? "Exact" : line && c.reportDate !== line.transactionDate ? "Different date" : "Possible"),
      render: (c) =>
        c.automaticEligible ? (
          <StatusBadge tone="success">Exact</StatusBadge>
        ) : line && c.reportDate !== line.transactionDate ? (
          <StatusBadge tone="warning">Different date</StatusBadge>
        ) : (
          <StatusBadge tone="neutral">Possible</StatusBadge>
        ),
    },
  ];

  return (
    <Dialog
      open={line !== null}
      onClose={pending ? () => undefined : onClose}
      title="Match statement line"
      size="md"
      closeOnEscape={!pending}
      dismissible
    >
      {line ? (
        <form className="dialog-form" onSubmit={submit} noValidate>
          <DetailList
            items={[
              { label: "Date", value: shortDate(line.transactionDate) },
              { label: "Description", value: line.description },
              { label: "Reference", value: line.reference },
              {
                label: directionLabel(line.direction),
                value: <span className="num">{money(line.amount)}</span>,
              },
            ]}
          />
          <p className="muted">
            Ledger entries in this period with the same amount, going the same
            way, that aren't matched yet.
          </p>
          {candidates.status === "error" ? (
            <InlineNotice tone="danger" title={describeReconciliationError(candidates.error)} />
          ) : (
            <DataTable
              label="Possible ledger entries"
              columns={columns}
              rows={options}
              rowKey={(c) => c.id}
              selectedKey={chosen}
              onSelect={(key) => {
                setChosen(key);
                setErrors((e) => ({ ...e, chosen: undefined }));
              }}
              loading={candidates.status === "loading"}
              emptyState={
                <EmptyState
                  title="No ledger entry has this amount"
                  text="Record the missing entry in the books first (for example a bank charge, interest or a receipt), then come back and match it."
                  size="compact"
                />
              }
            />
          )}
          {errors.chosen ? <p className="field__error" role="alert">{errors.chosen}</p> : null}
          <FormRow columns={1}>
            <TextArea
              label="Reason"
              value={reason}
              onChange={(v) => {
                setReason(v);
                setErrors((e) => ({ ...e, reason: undefined }));
              }}
              rows={2}
              maxLength={1000}
              required
              placeholder="e.g. Same payment; the bank cleared it two days later."
              help="Kept with the match in the audit trail."
              error={errors.reason}
              disabled={pending}
            />
          </FormRow>
          {failure ? <InlineNotice tone="danger" title={failure} /> : null}
          <FormActions>
            <Button type="button" variant="secondary" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={pending || options.length === 0}>
              {pending ? "Matching…" : "Match"}
            </Button>
          </FormActions>
        </form>
      ) : null}
    </Dialog>
  );
}

function UnmatchDialog({
  reconciliationId,
  match,
  line,
  onClose,
  onRemoved,
}: {
  reconciliationId: string;
  match: ReconciliationMatch | null;
  line: StatementLine | null;
  onClose: () => void;
  onRemoved: () => void;
}) {
  const desktop = useDesktop();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const close = () => {
    setReason("");
    setError(null);
    setFailure(null);
    onClose();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current || !desktop || !match) return;
    if (!reason.trim()) return setError("Say why this match is being removed.");
    inFlight.current = true;
    setPending(true);
    setFailure(null);
    const result = await desktop.reconciliation.unmatch({
      reconciliationId,
      matchId: match.id,
      reason: reason.trim(),
    });
    inFlight.current = false;
    setPending(false);
    if (!result.ok) return setFailure(describeReconciliationError(result.error));
    setReason("");
    onRemoved();
  };

  return (
    <Dialog
      open={match !== null}
      onClose={pending ? () => undefined : close}
      title="Remove match"
      size="sm"
      closeOnEscape={!pending}
      dismissible
    >
      {match ? (
        <form className="dialog-form" onSubmit={submit} noValidate>
          <p>
            {line
              ? `${shortDate(line.transactionDate)} · ${line.description} · ${money(match.matchedAmount)}`
              : money(match.matchedAmount)}{" "}
            goes back to the lines still to match. The removed match stays in
            the history.
          </p>
          <FormRow columns={1}>
            <TextArea
              label="Reason"
              value={reason}
              onChange={(v) => {
                setReason(v);
                setError(null);
              }}
              rows={2}
              maxLength={1000}
              required
              error={error}
              disabled={pending}
            />
          </FormRow>
          {failure ? <InlineNotice tone="danger" title={failure} /> : null}
          <FormActions>
            <Button type="button" variant="secondary" onClick={close} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" disabled={pending}>
              {pending ? "Removing…" : "Remove match"}
            </Button>
          </FormActions>
        </form>
      ) : null}
    </Dialog>
  );
}
