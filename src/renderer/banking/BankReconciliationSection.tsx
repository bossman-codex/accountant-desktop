import { useMemo, useRef, useState, type FormEvent } from "react";
import type { BankAccount } from "../../shared/master-data.types";
import type {
  BankStatement,
  DateBasis,
  ReconciliationListItem,
} from "../../shared/reconciliation.types";
import { useIdentity } from "../app/identity";
import { navigate, recordRoute } from "../app/router";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { InlineNotice } from "../components/InlineNotice";
import { StatusBadge } from "../components/StatusBadge";
import { money, shortDate } from "../books/format";
import { DataTable, type DataTableColumn } from "../ui/DataTable";
import { Dialog } from "../ui/Dialog";
import { SelectInput } from "../ui/SelectInput";
import { FormActions, FormRow } from "../ui/form/FormLayout";
import { ListError } from "../master-data/components";
import { useDesktop, useQuery } from "../master-data/hooks";
import {
  DATE_BASIS_LABELS,
  describeReconciliationError,
} from "./reconciliation-labels";

interface Row extends BankStatement {
  reconciliation: ReconciliationListItem | null;
}

const LIST_LIMIT = 100;

export function reconciliationStatus(row: Row) {
  if (!row.reconciliation)
    return <StatusBadge tone="neutral">Not started</StatusBadge>;
  return row.reconciliation.status === "completed" ? (
    <StatusBadge tone="success">Completed</StatusBadge>
  ) : (
    <StatusBadge tone="info">In progress</StatusBadge>
  );
}

/**
 * The bank account's statements and their reconciliations, shown on the bank
 * account's own page. Reconciliation is reached from here rather than from the
 * top navigation, which is product-owner controlled.
 */
/**
 * The statements imported for one bank account and their reconciliations.
 * Importing opens a full form page, which the bank account record owns.
 */
export function BankReconciliationSection({
  account,
  onImport,
}: {
  account: BankAccount;
  onImport: () => void;
}) {
  const desktop = useDesktop();
  const { can } = useIdentity();
  const reconcile = can("bank.reconcile");
  const [selected, setSelected] = useState<string | null>(null);
  const [starting, setStarting] = useState<Row | null>(null);

  const statements = useQuery(
    desktop ? () => desktop.reconciliation.statements(account.id) : null,
    `bank-statements:${account.id}`,
  );
  const sessions = useQuery(
    desktop ? () => desktop.reconciliation.list(account.id) : null,
    `reconciliations:${account.id}`,
  );
  const rows = useMemo<Row[]>(() => {
    const bySession = new Map(
      (sessions.data ?? []).map((s) => [s.id, s] as const),
    );
    // Newest statement first.
    return [...(statements.data ?? [])]
      .reverse()
      .map((s) => ({ ...s, reconciliation: bySession.get(s.id) ?? null }));
  }, [statements.data, sessions.data]);
  const reload = () => {
    statements.reload();
    sessions.reload();
  };

  const row = rows.find((r) => r.id === selected) ?? null;
  const open = (r: Row) => {
    if (r.reconciliation)
      navigate(recordRoute("reconciliations", r.reconciliation.sessionId));
    else if (reconcile) setStarting(r);
  };

  const columns: DataTableColumn<Row>[] = [
    { key: "statement", header: "Statement", value: (r) => r.statementReference },
    {
      key: "period",
      header: "Period",
      value: (r) => r.periodStart,
      render: (r) => `${shortDate(r.periodStart)} – ${shortDate(r.periodEnd)}`,
      width: "15rem",
    },
    { key: "opening", header: "Opening balance", numeric: true, width: "9rem", value: (r) => money(r.openingBalance) },
    { key: "closing", header: "Closing balance", numeric: true, width: "9rem", value: (r) => money(r.closingBalance) },
    {
      key: "status",
      header: "Reconciliation",
      width: "9rem",
      value: (r) => r.reconciliation?.status ?? "not_started",
      render: reconciliationStatus,
    },
  ];

  const error = statements.status === "error" ? statements.error : sessions.status === "error" ? sessions.error : null;
  const loading = statements.status === "loading" || sessions.status === "loading";

  return (
    <section className="record-section" aria-labelledby="bank-reconciliation">
      <div className="section-heading-row">
        <h2 id="bank-reconciliation" className="section-heading">
          Statements and reconciliation
        </h2>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={!row}
            onClick={() => row && open(row)}
          >
            {row && !row.reconciliation ? "Start reconciliation" : "Open reconciliation"}
          </Button>
          {reconcile ? (
            <Button variant="primary" size="sm" onClick={onImport}>
              <Icon name="plus" />
              Import statement
            </Button>
          ) : null}
        </div>
      </div>
      {error ? (
        <ListError error={error} onRetry={reload} noun="statements" />
      ) : (
        <DataTable
          label="Bank statements"
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          selectedKey={selected}
          onSelect={(key) => setSelected(key)}
          onActivate={(_key, r) => open(r)}
          loading={loading}
          emptyState={
            <EmptyState
              title="No statements yet"
              text="Import a bank statement to compare the bank's record with the ledger."
              size="compact"
              action={
                reconcile ? (
                  <Button variant="primary" size="sm" onClick={onImport}>
                    Import statement
                  </Button>
                ) : undefined
              }
            />
          }
        />
      )}
      {statements.data && statements.data.length >= LIST_LIMIT ? (
        <p className="muted">Showing the first {LIST_LIMIT} statements.</p>
      ) : null}

      <StartReconciliationDialog
        row={starting}
        onClose={() => setStarting(null)}
      />
    </section>
  );
}

function StartReconciliationDialog({
  row,
  onClose,
}: {
  row: Row | null;
  onClose: () => void;
}) {
  const desktop = useDesktop();
  const [basis, setBasis] = useState<DateBasis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current || !desktop || !row) return;
    if (!basis) return setError("Choose which ledger date to compare.");
    inFlight.current = true;
    setPending(true);
    const result = await desktop.reconciliation.start({
      bankStatementId: row.id,
      dateBasis: basis,
    });
    inFlight.current = false;
    setPending(false);
    if (!result.ok) return setFailure(describeReconciliationError(result.error));
    setBasis(null);
    onClose();
    navigate(recordRoute("reconciliations", result.data.id));
  };

  return (
    <Dialog
      open={row !== null}
      onClose={pending ? () => undefined : () => {
        setBasis(null);
        setError(null);
        setFailure(null);
        onClose();
      }}
      title="Start reconciliation"
      size="sm"
      closeOnEscape={!pending}
      dismissible
    >
      {row ? (
        <form className="dialog-form" onSubmit={submit} noValidate>
          <p>
            Compare <strong>{row.statementReference}</strong> (
            {shortDate(row.periodStart)} – {shortDate(row.periodEnd)}) with the
            ledger entries on this bank account.
          </p>
          <FormRow columns={1}>
            <SelectInput
              label="Compare ledger entries by"
              value={basis}
              onChange={(v) => {
                setBasis((v as DateBasis | null) ?? null);
                setError(null);
              }}
              options={(["posting_date", "transaction_date"] as const).map((value) => ({
                value,
                label: DATE_BASIS_LABELS[value],
              }))}
              placeholder="Choose"
              required
              error={error}
              help="Which date on each ledger entry is compared with the statement line's date. It can't be changed after the reconciliation starts."
              disabled={pending}
            />
          </FormRow>
          {failure ? <InlineNotice tone="danger" title={failure} /> : null}
          <FormActions>
            <Button type="button" variant="secondary" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={pending}>
              {pending ? "Starting…" : "Start reconciliation"}
            </Button>
          </FormActions>
        </form>
      ) : null}
    </Dialog>
  );
}
