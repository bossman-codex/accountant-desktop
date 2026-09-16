import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { ApiError } from "../../shared/ipc.types";
import type { ExpenseSummary, PaymentKind, PaymentSummary, TradeDocumentSummary } from "../../shared/ledger.types";
import { useIdentity } from "../app/identity";
import { navigate, recordRoute } from "../app/router";
import { useWorkingPeriod } from "../app/working-period";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { DataTable, type DataTableColumn } from "../ui/DataTable";
import { SearchInput } from "../ui/SearchInput";
import { Tabs } from "../ui/Tabs";
import { TransactionGrid, newGridRow } from "../ui/grid/TransactionGrid";
import type { GridColumn, GridRow } from "../ui/grid/types";
import { BatchNotice, BooksPage, ErrorNotice, LoadOrError, Money, Section } from "./components";
import { isZero, money, shortDate, subtract, sum, today } from "./format";
import { useDebounced, useDesktop, useOrgKey, useQuery, useReferenceData } from "./hooks";

/**
 * Payments and expenses have no draft state in the API: each is created and
 * posted in one transaction. Their registers therefore keep typed rows locally
 * until "Record all", then record row by row and keep failed rows in the grid.
 */

const onRecordKeys = (run: () => void) => (event: KeyboardEvent) => {
  if ((event.ctrlKey || event.metaKey) && (event.key === "Enter" || event.key.toLowerCase() === "s")) {
    event.preventDefault();
    run();
  }
};

type Outcome = { succeeded: number; failed: number };
const outcomeNotice = (outcome: Outcome) => ({ results: [], succeeded: outcome.succeeded, failed: outcome.failed });

// ---- Receipts & payments -----------------------------------------------------
type PaymentLine = { date: string | null; bankAccountId: string | null; documentId: string | null; amount: string | null; reference: string | null };
const blankPayment = (date = today(), bankAccountId: string | null = null): PaymentLine => ({ date, bankAccountId, documentId: null, amount: "", reference: "" });

export function PaymentsWorkspace() {
  const [kind, setKind] = useState<PaymentKind>("customer_receipt");
  return <PaymentsRegister key={kind} kind={kind} onKind={setKind} />;
}

function PaymentsRegister({ kind, onKind }: { kind: PaymentKind; onKind: (kind: PaymentKind) => void }) {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  const { can } = useIdentity();
  const period = useWorkingPeriod();
  const refs = useReferenceData({ banks: true });
  const receipt = kind === "customer_receipt";
  const docKind = receipt ? "invoice" : "bill";
  const canRecord = can("payments.create");

  // Every open document (posted or part paid) is a candidate for settlement.
  const open = useQuery<TradeDocumentSummary[]>(
    desktop
      ? async () => {
          const [posted, part] = await Promise.all([
            desktop.ledger.documents.list({ kind: docKind, query: { status: "posted", limit: 200 } }),
            desktop.ledger.documents.list({ kind: docKind, query: { status: "partially_paid", limit: 200 } }),
          ]);
          if (!posted.ok) return posted;
          if (!part.ok) return part;
          return { ok: true, data: [...posted.data.items, ...part.data.items].filter((d) => !isZero(d.balanceDue)) };
        }
      : null,
    `${orgKey}:open:${docKind}`,
  );
  const openDocs = open.data ?? [];
  const docOptions = openDocs.map((d) => ({ id: d.id, label: `${d.number} · ${d.partyName}`, secondary: `due ${money(d.balanceDue)}` }));

  const list = useQuery(
    desktop ? () => desktop.ledger.payments.list({ paymentType: kind, limit: 200 }) : null,
    `${orgKey}:payments:${kind}`,
  );
  const payments = (list.data?.items ?? []).filter((p) => p.paymentDate >= period.fromDate && p.paymentDate <= period.toDate);

  const [rows, setRows] = useState<GridRow<PaymentLine>[]>(() => [newGridRow(blankPayment())]);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);

  /** Choosing a document proposes its balance due; a smaller amount is a part payment. */
  const onChange = (next: GridRow<PaymentLine>[]) => {
    const previous = new Map(rowsRef.current.map((r) => [r.key, r.values.documentId]));
    setRows(
      next.map((row) => {
        if (row.values.documentId && row.values.documentId !== previous.get(row.key) && isZero(row.values.amount)) {
          const doc = openDocs.find((d) => d.id === row.values.documentId);
          if (doc) return { ...row, values: { ...row.values, amount: doc.balanceDue.replace(/(\.\d{2})\d*$/, "$1") } };
        }
        return row;
      }),
    );
  };

  const filled = rows.filter((r) => r.values.documentId || !isZero(r.values.amount));
  const columns: GridColumn<PaymentLine>[] = [
    { key: "date", header: "Date", kind: "date", width: "9.5rem", required: true },
    { key: "bankAccountId", header: receipt ? "Received into" : "Paid from", kind: "entity", options: refs.bankOptions, loading: refs.loading, width: "13rem", required: true },
    { key: "documentId", header: receipt ? "Invoice" : "Bill", kind: "entity", options: docOptions, loading: open.status === "loading", required: true, emptyState: `No open ${receipt ? "invoices" : "bills"}` },
    { key: "amount", header: "Amount", kind: "money", width: "9rem", required: true },
    { key: "reference", header: "Reference", kind: "text", width: "10rem" },
  ];

  const recordAll = async () => {
    if (!desktop || busy || !canRecord || filled.length === 0) return;
    setBusy(true);
    const kept: GridRow<PaymentLine>[] = [];
    let succeeded = 0;
    for (const row of filled) {
      const v = row.values;
      const doc = openDocs.find((d) => d.id === v.documentId);
      if (!v.date || !v.bankAccountId || !doc || isZero(v.amount)) {
        kept.push({ ...row, rowError: "Enter the date, bank account, document and amount." });
        continue;
      }
      if (subtract(doc.balanceDue, v.amount!).startsWith("-")) {
        kept.push({ ...row, rowError: `More than the ${money(doc.balanceDue)} still due on ${doc.number}.` });
        continue;
      }
      const result = await desktop.ledger.payments.record({
        kind,
        partyId: doc.partyId,
        paymentDate: v.date,
        bankAccountId: v.bankAccountId,
        reference: v.reference?.trim() || null,
        allocations: [{ documentId: doc.id, amount: v.amount! }],
      });
      if (result.ok) succeeded += 1;
      else kept.push({ ...row, rowError: result.error.message });
    }
    setBusy(false);
    const last = filled.at(-1)?.values;
    setRows(kept.length ? kept : [newGridRow(blankPayment(last?.date ?? today(), last?.bankAccountId ?? null))]);
    setOutcome({ succeeded, failed: kept.length });
    open.reload();
    list.reload();
  };

  const tableColumns: DataTableColumn<PaymentSummary>[] = [
    { key: "date", header: "Date", value: (p) => p.paymentDate, render: (p) => shortDate(p.paymentDate), sortable: true, width: "8rem" },
    { key: "party", header: receipt ? "Customer" : "Supplier", value: (p) => p.partyName ?? "", sortable: true },
    { key: "reference", header: "Reference", value: (p) => p.reference ?? "", width: "10rem" },
    { key: "bank", header: "Bank account", value: (p) => p.bankAccountName ?? "", width: "12rem" },
    { key: "amount", header: "Amount", numeric: true, value: (p) => p.amount, render: (p) => money(p.amount), width: "9rem" },
    { key: "journal", header: "Journal", render: (p) => (p.journalId ? <a href={recordRoute("journal", p.journalId)}>Open</a> : ""), width: "6rem" },
  ];

  return (
    <div onKeyDown={onRecordKeys(() => void recordAll())}>
      <BooksPage
        title="Receipts & payments"
        actions={canRecord ? <Button variant="primary" size="sm" disabled={busy || filled.length === 0} onClick={() => void recordAll()} title="Ctrl+Enter">Record all{filled.length ? ` (${filled.length})` : ""}</Button> : undefined}
        params={
          <Tabs
            label="Payment type"
            idPrefix="payments"
            value={kind}
            onChange={(id) => onKind(id as PaymentKind)}
            tabs={[{ id: "customer_receipt", label: "Customer receipts" }, { id: "supplier_payment", label: "Supplier payments" }]}
          />
        }
        notice={
          <>
            {outcome ? <BatchNotice result={outcomeNotice(outcome)} verb="recorded and posted" onDismiss={() => setOutcome(null)} /> : null}
            {failure ? <ErrorNotice error={failure} onDismiss={() => setFailure(null)} /> : null}
          </>
        }
      >
        {canRecord ? (
          <Section title={receipt ? "Receipt entry" : "Payment entry"} aside={<span className="books-hint">Each row settles one {receipt ? "invoice" : "bill"}. Recording posts immediately; corrections are made by reversal.</span>}>
            <TransactionGrid
              label={receipt ? "Receipt entry" : "Payment entry"}
              columns={columns}
              rows={rows}
              onChange={onChange}
              createRow={() => {
                const last = rowsRef.current.at(-1)?.values;
                return blankPayment(last?.date ?? today(), last?.bankAccountId ?? null);
              }}
              minWidth="860px"
              footer={<span className="grid__total">Total {money(sum(filled.map((r) => r.values.amount)))}</span>}
            />
          </Section>
        ) : null}
        <Section title={receipt ? "Receipts in period" : "Payments in period"}>
          {list.status === "error" ? (
            <LoadOrError status={list.status} error={list.error} onRetry={list.reload} noun="payments" />
          ) : (
            <DataTable
              label={receipt ? "Receipts" : "Payments"}
              columns={tableColumns}
              rows={payments}
              rowKey={(p) => p.id}
              onActivate={(_, p) => p.journalId && navigate(recordRoute("journal", p.journalId))}
              loading={list.status === "loading"}
              emptyState={<EmptyState title="Nothing recorded in this period" size="compact" />}
            />
          )}
          {payments.length ? <div className="register-totals"><span>{payments.length} entries</span><span>Total <Money value={sum(payments.map((p) => p.amount))} strong /></span></div> : null}
        </Section>
      </BooksPage>
    </div>
  );
}

// ---- Expenses -----------------------------------------------------------------
type ExpenseLine = { date: string | null; supplierId: string | null; expenseAccountId: string | null; bankAccountId: string | null; description: string | null; amount: string | null; reference: string | null };
const blankExpense = (date = today(), bankAccountId: string | null = null): ExpenseLine => ({ date, supplierId: null, expenseAccountId: null, bankAccountId, description: "", amount: "", reference: "" });

export function ExpensesWorkspace() {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  const { can } = useIdentity();
  const period = useWorkingPeriod();
  const refs = useReferenceData({ accounts: true, suppliers: true, banks: true });
  const canRecord = can("expenses.create");
  const [search, setSearch] = useState("");
  const debounced = useDebounced(search.trim(), 250);
  const list = useQuery(
    desktop ? () => desktop.ledger.expenses.list({ fromDate: period.fromDate, toDate: period.toDate, limit: 200, ...(debounced ? { search: debounced } : {}) }) : null,
    `${orgKey}:expenses:${period.fromDate}:${period.toDate}:${debounced}`,
  );
  const expenses = list.data?.items ?? [];
  const [rows, setRows] = useState<GridRow<ExpenseLine>[]>(() => [newGridRow(blankExpense())]);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const filled = useMemo(() => rows.filter((r) => r.values.expenseAccountId || r.values.description || !isZero(r.values.amount)), [rows]);

  const columns: GridColumn<ExpenseLine>[] = [
    { key: "date", header: "Date", kind: "date", width: "9.5rem", required: true },
    { key: "supplierId", header: "Payee", kind: "entity", options: refs.supplierOptions, loading: refs.loading, width: "12rem", placeholder: "Optional" },
    { key: "expenseAccountId", header: "Expense account", kind: "entity", options: refs.accountOptions, loading: refs.loading, width: "13rem", required: true },
    { key: "bankAccountId", header: "Paid from", kind: "entity", options: refs.bankOptions, loading: refs.loading, width: "11rem", required: true },
    { key: "description", header: "Description", kind: "text", required: true },
    { key: "amount", header: "Amount", kind: "money", width: "9rem", required: true },
    { key: "reference", header: "Reference", kind: "text", width: "8rem" },
  ];

  const recordAll = async () => {
    if (!desktop || busy || !canRecord || filled.length === 0) return;
    setBusy(true);
    const kept: GridRow<ExpenseLine>[] = [];
    let succeeded = 0;
    for (const row of filled) {
      const v = row.values;
      if (!v.date || !v.expenseAccountId || !v.bankAccountId || !v.description?.trim() || isZero(v.amount)) {
        kept.push({ ...row, rowError: "Enter the date, expense account, bank account, description and amount." });
        continue;
      }
      const result = await desktop.ledger.expenses.record({
        expenseDate: v.date,
        supplierId: v.supplierId,
        expenseAccountId: v.expenseAccountId,
        bankAccountId: v.bankAccountId,
        amount: v.amount!,
        description: v.description.trim(),
        reference: v.reference?.trim() || null,
      });
      if (result.ok) succeeded += 1;
      else kept.push({ ...row, rowError: result.error.message });
    }
    setBusy(false);
    const last = filled.at(-1)?.values;
    setRows(kept.length ? kept : [newGridRow(blankExpense(last?.date ?? today(), last?.bankAccountId ?? null))]);
    setOutcome({ succeeded, failed: kept.length });
    list.reload();
  };

  const tableColumns: DataTableColumn<ExpenseSummary>[] = [
    { key: "date", header: "Date", value: (e) => e.expenseDate, render: (e) => shortDate(e.expenseDate), sortable: true, width: "8rem" },
    { key: "payee", header: "Payee", value: (e) => e.payeeName ?? "", width: "12rem" },
    { key: "description", header: "Description", value: (e) => e.description },
    { key: "account", header: "Expense account", value: (e) => `${e.expenseAccountCode} — ${e.expenseAccountName}`, width: "14rem" },
    { key: "bank", header: "Paid from", value: (e) => e.bankAccountName ?? "", width: "10rem" },
    { key: "amount", header: "Amount", numeric: true, value: (e) => e.total, render: (e) => money(e.total), width: "9rem" },
  ];

  return (
    <div onKeyDown={onRecordKeys(() => void recordAll())}>
      <BooksPage
        title="Expenses"
        actions={canRecord ? <Button variant="primary" size="sm" disabled={busy || filled.length === 0} onClick={() => void recordAll()} title="Ctrl+Enter">Record all{filled.length ? ` (${filled.length})` : ""}</Button> : undefined}
        notice={outcome ? <BatchNotice result={outcomeNotice(outcome)} verb="recorded and posted" onDismiss={() => setOutcome(null)} /> : undefined}
      >
        {canRecord ? (
          <Section title="Expense entry" aside={<span className="books-hint">For costs already paid. Money owed to a supplier belongs in Purchases.</span>}>
            <TransactionGrid
              label="Expense entry"
              columns={columns}
              rows={rows}
              onChange={setRows}
              createRow={() => {
                const last = rowsRef.current.at(-1)?.values;
                return blankExpense(last?.date ?? today(), last?.bankAccountId ?? null);
              }}
              minWidth="1100px"
              footer={<span className="grid__total">Total {money(sum(filled.map((r) => r.values.amount)))}</span>}
            />
          </Section>
        ) : null}
        <Section title="Expenses in period" aside={<SearchInput label="Search expenses" placeholder="Description, reference or payee" value={search} onChange={setSearch} />}>
          {list.status === "error" ? (
            <LoadOrError status={list.status} error={list.error} onRetry={list.reload} noun="expenses" />
          ) : (
            <DataTable
              label="Expenses"
              columns={tableColumns}
              rows={expenses}
              rowKey={(e) => e.id}
              onActivate={(_, e) => e.journalId && navigate(recordRoute("journal", e.journalId))}
              loading={list.status === "loading"}
              emptyState={<EmptyState title="No expenses in this period" size="compact" />}
            />
          )}
          {expenses.length ? <div className="register-totals"><span>{expenses.length} expenses</span><span>Total <Money value={sum(expenses.map((e) => e.total))} strong /></span></div> : null}
        </Section>
      </BooksPage>
    </div>
  );
}
