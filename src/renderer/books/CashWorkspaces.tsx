import { useEffect, useState } from "react";
import type {
  ExpenseSummary,
  PaymentKind,
  PaymentSummary,
} from "../../shared/ledger.types";
import { useIdentity } from "../app/identity";
import { useBranches } from "../app/branches";
import { moduleRoute, navigate, recordRoute } from "../app/router";
import { useWorkingPeriod } from "../app/working-period";
import { Button } from "../components/Button";
import type { DataTableColumn } from "../ui/DataTable";
import { SearchInput } from "../ui/SearchInput";
import { EntryStatus, LoadOrError } from "./components";
import { money, paymentMethodLabel, shortDate } from "./format";
import { ExpenseForm, PaymentForm } from "./forms/CashForms";
import { RegisterPage } from "./RegisterPage";
import { useDebounced, useDesktop, useOrgKey, useQuery } from "./hooks";

/**
 * Receipts, payments and expenses: registers of what has been recorded, with
 * structured forms for recording more. Both post to the ledger as soon as they
 * are recorded, which their forms confirm before sending.
 */

// ---- Receipts & payments -----------------------------------------------------

export function PaymentsWorkspace({
  kind,
  create = false,
}: {
  kind: PaymentKind;
  create?: boolean;
}) {
  return (
    <PaymentsRegister
      kind={kind}
      createRequested={create}
      onKind={(next) =>
        navigate(
          moduleRoute(next === "customer_receipt" ? "receipts" : "payments"),
        )
      }
    />
  );
}

function PaymentsRegister({
  kind,
  createRequested,
  onKind,
}: {
  kind: PaymentKind;
  createRequested: boolean;
  onKind: (kind: PaymentKind) => void;
}) {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  const { can } = useIdentity();
  const { selectedBranchId } = useBranches();
  const period = useWorkingPeriod();
  const receipt = kind === "customer_receipt";
  const labels = receipt
    ? { party: "Customer", bank: "Paid into", noun: "receipt" }
    : { party: "Supplier", bank: "Paid from", noun: "payment" };
  const canCreate = can("payments.create") && !!desktop;
  const [creating, setCreating] = useState(createRequested && canCreate);

  useEffect(() => {
    if (createRequested && canCreate) setCreating(true);
  }, [createRequested, canCreate]);

  // The working period is applied by the accounting service, so the register is
  // the period's payments rather than whichever of the newest 200 fall inside it.
  const list = useQuery(
    desktop
      ? () =>
          desktop.ledger.payments.list({
            paymentType: kind,
            ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
            fromDate: period.fromDate,
            toDate: period.toDate,
            limit: 200,
          })
      : null,
    `${orgKey}:payments:${kind}:${period.fromDate}:${period.toDate}:${selectedBranchId ?? "all"}`,
  );
  const payments = list.data?.items ?? [];

  const columns: DataTableColumn<PaymentSummary>[] = [
    {
      key: "date",
      header: "Date",
      width: "7rem",
      value: (p) => p.paymentDate,
      render: (p) => shortDate(p.paymentDate),
      sortable: true,
    },
    {
      key: "party",
      header: labels.party,
      value: (p) => p.partyName ?? "",
      sortable: true,
    },
    {
      key: "reference",
      header: "Reference",
      width: "9rem",
      value: (p) => p.reference ?? "",
    },
    {
      key: "method",
      header: "Method",
      width: "8rem",
      value: (p) => paymentMethodLabel(p.paymentMethod),
    },
    {
      key: "bank",
      header: labels.bank,
      width: "12rem",
      value: (p) => p.bankAccountName ?? "",
    },
    {
      key: "amount",
      header: "Amount",
      numeric: true,
      width: "9rem",
      value: (p) => p.amount,
      render: (p) => money(p.amount),
    },
    {
      key: "status",
      header: "Status",
      width: "7rem",
      value: (p) => p.status,
      render: (p) => <EntryStatus status={p.status} />,
    },
  ];

  if (creating)
    return (
      <PaymentForm
        kind={kind}
        onCancel={() => {
          setCreating(false);
          if (createRequested)
            navigate(moduleRoute(receipt ? "receipts" : "payments"));
        }}
        // A recorded payment returns to this register, with the service's own
        // figures. The journal it produced stays an internal accounting record.
        onSaved={() => {
          setCreating(false);
          list.reload();
        }}
      />
    );

  return (
    <RegisterPage<PaymentSummary>
      title={receipt ? "Customer receipts" : "Supplier payments"}
      label={receipt ? "Receipts" : "Payments"}
      columns={columns}
      items={payments}
      itemId={(p) => p.id}
      loading={list.status === "loading"}
      error={
        list.status === "error" ? (
          <LoadOrError
            status={list.status}
            error={list.error}
            onRetry={list.reload}
            noun="payments"
          />
        ) : null
      }
      empty={`Nothing recorded from ${shortDate(period.fromDate)} to ${shortDate(period.toDate)}.`}
      onOpen={(p) =>
        p.journalId && navigate(recordRoute("journal", p.journalId))
      }
      onChanged={list.reload}
      switcher={
        <div
          className="register__switch"
          role="radiogroup"
          aria-label="Payment type"
        >
          {/* The chosen side is styled by .register__switch in books.css, which
              keys on role and aria-checked rather than on the button's own
              classes, so it still applies. */}
          <Button
            size="sm"
            role="radio"
            aria-checked={receipt}
            onClick={() => onKind("customer_receipt")}
          >
            Customer receipts
          </Button>
          <Button
            size="sm"
            role="radio"
            aria-checked={!receipt}
            onClick={() => onKind("supplier_payment")}
          >
            Supplier payments
          </Button>
        </div>
      }
      primary={
        canCreate ? (
          <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
            New {labels.noun}
          </Button>
        ) : null
      }
      status={
        <>
          <span>
            {shortDate(period.fromDate)} to {shortDate(period.toDate)}
          </span>
          {list.data?.hasMore ? (
            <span>Showing the first 200. Narrow the working period.</span>
          ) : null}
        </>
      }
    />
  );
}

// ---- Expenses -----------------------------------------------------------------

export function ExpensesWorkspace({
  create = false,
}: { create?: boolean } = {}) {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  const { can } = useIdentity();
  const { selectedBranchId } = useBranches();
  const period = useWorkingPeriod();
  const [search, setSearch] = useState("");
  const canCreate = can("expenses.create") && !!desktop;
  const [creating, setCreating] = useState(create && canCreate);
  const debounced = useDebounced(search.trim(), 250);
  const list = useQuery(
    desktop
      ? () =>
          desktop.ledger.expenses.list({
            ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
            fromDate: period.fromDate,
            toDate: period.toDate,
            limit: 200,
            ...(debounced ? { search: debounced } : {}),
          })
      : null,
    `${orgKey}:expenses:${period.fromDate}:${period.toDate}:${debounced}:${selectedBranchId ?? "all"}`,
  );
  const expenses = list.data?.items ?? [];

  useEffect(() => {
    if (create && canCreate) setCreating(true);
  }, [create, canCreate]);

  const columns: DataTableColumn<ExpenseSummary>[] = [
    {
      key: "date",
      header: "Date",
      width: "7rem",
      value: (e) => e.expenseDate,
      render: (e) => shortDate(e.expenseDate),
      sortable: true,
    },
    {
      key: "payee",
      header: "Payee",
      width: "12rem",
      value: (e) => e.payeeName ?? "",
    },
    {
      key: "description",
      header: "Description",
      value: (e) => e.description,
      sortable: true,
    },
    {
      key: "account",
      header: "Expense account",
      width: "14rem",
      value: (e) => e.expenseAccountName,
    },
    {
      key: "bank",
      header: "Paid from",
      width: "11rem",
      value: (e) => e.bankAccountName ?? "",
    },
    {
      key: "method",
      header: "Method",
      width: "8rem",
      value: (e) => paymentMethodLabel(e.paymentMethod),
    },
    {
      key: "amount",
      header: "Amount",
      numeric: true,
      width: "9rem",
      value: (e) => e.total,
      render: (e) => money(e.total),
    },
    {
      key: "reference",
      header: "Reference",
      width: "8rem",
      value: (e) => e.reference ?? "",
    },
  ];

  if (creating)
    return (
      <ExpenseForm
        onCancel={() => {
          setCreating(false);
          if (create) navigate(moduleRoute("expenses"));
        }}
        // A recorded expense returns to this register, with the service's own
        // figures. The entry it produced stays an internal accounting record.
        onSaved={() => {
          setCreating(false);
          list.reload();
        }}
      />
    );

  return (
    <RegisterPage<ExpenseSummary>
      title="Expenses"
      label="Expenses"
      columns={columns}
      items={expenses}
      itemId={(e) => e.id}
      loading={list.status === "loading"}
      error={
        list.status === "error" ? (
          <LoadOrError
            status={list.status}
            error={list.error}
            onRetry={list.reload}
            noun="expenses"
          />
        ) : null
      }
      empty={`No expenses from ${shortDate(period.fromDate)} to ${shortDate(period.toDate)}.`}
      onOpen={(e) =>
        e.journalId && navigate(recordRoute("journal", e.journalId))
      }
      onChanged={list.reload}
      primary={
        canCreate ? (
          <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
            New expense
          </Button>
        ) : null
      }
      filters={
        <SearchInput
          label="Search expenses"
          placeholder="Description, reference or payee"
          value={search}
          onChange={setSearch}
        />
      }
      status={
        <span>
          {shortDate(period.fromDate)} to {shortDate(period.toDate)}
        </span>
      }
    />
  );
}
