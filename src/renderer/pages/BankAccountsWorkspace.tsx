import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { Account, BankAccount } from "../../shared/master-data.types";
import { useIdentity } from "../app/identity";
import { moduleRoute, navigate, recordRoute } from "../app/router";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { InlineNotice } from "../components/InlineNotice";
import {
  DataTable,
  type DataTableColumn,
  type SortState,
} from "../ui/DataTable";
import { Dialog } from "../ui/Dialog";
import { EntityPicker, type EntityOption } from "../ui/EntityPicker";
import { FilterBar } from "../ui/FilterBar";
import { RecordHeader } from "../ui/RecordHeader";
import { SearchInput } from "../ui/SearchInput";
import { SelectInput } from "../ui/SelectInput";
import { TextInput } from "../ui/TextInput";
import { WorkList } from "../ui/WorkList";
import { FormActions, FormRow, FormSection } from "../ui/form/FormLayout";
import {
  ACCOUNT_TYPE_LABELS,
  ActiveBadge,
  DetailList,
  ListError,
  RecordStatus,
} from "../master-data/components";
import { describeMasterDataError } from "../master-data/errors";
import { useDesktop, useQuery, useRememberedState } from "../master-data/hooks";
import { accountLabel } from "./AccountsWorkspace";
import { BankReconciliationSection } from "../banking/BankReconciliationSection";
import { StatementImportForm } from "../banking/StatementImportForm";
import { useToasts } from "../ui/Toasts";

interface ListContext {
  search: string;
  status: "active" | "inactive" | "all";
  sort: SortState | null;
  selectedKey: string | null;
}

const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "all", label: "All" },
];

const ledgerText = (b: BankAccount) =>
  b.ledgerAccountCode
    ? `${b.ledgerAccountCode} — ${b.ledgerAccountName ?? ""}`
    : "";

export function BankAccountsWorkspace({ recordId }: { recordId?: string }) {
  return recordId ? <BankAccountRecord id={recordId} /> : <BankAccountsList />;
}

/** Active ledger accounts, needed to create a bank account. */
function useLedgerAccounts(orgKey: string) {
  const desktop = useDesktop();
  return useQuery(
    desktop
      ? () => desktop.accounts.list({ limit: 500, isActive: true })
      : null,
    `${orgKey}:ledger-accounts`,
  );
}

// ---- Work list ------------------------------------------------------------
function BankAccountsList() {
  const desktop = useDesktop();
  const { can, snapshot } = useIdentity();
  const orgKey = snapshot?.activeOrganizationId ?? "none";
  const [context, setContext] = useRememberedState<ListContext>(
    `${orgKey}:bank-accounts`,
    { search: "", status: "active", sort: null, selectedKey: null },
  );
  const [creating, setCreating] = useState(false);
  const manage = can("bank_accounts.manage");
  const query = useQuery(
    desktop
      ? () =>
          desktop.bankAccounts.list({
            limit: 200,
            ...(context.status !== "all"
              ? { isActive: context.status === "active" }
              : {}),
          })
      : null,
    `${orgKey}:bank-accounts:${context.status}`,
  );
  const needle = context.search.trim().toLowerCase();
  const rows = useMemo(
    () =>
      (query.data?.items ?? []).filter(
        (b) =>
          needle === "" ||
          b.accountName.toLowerCase().includes(needle) ||
          (b.bankName ?? "").toLowerCase().includes(needle) ||
          ledgerText(b).toLowerCase().includes(needle),
      ),
    [query.data, needle],
  );
  const columns: DataTableColumn<BankAccount>[] = [
    {
      key: "name",
      header: "Account name",
      value: (b) => b.accountName,
      sortable: true,
    },
    {
      key: "bank",
      header: "Bank",
      value: (b) => b.bankName ?? "",
      sortable: true,
      width: "12rem",
    },
    {
      key: "number",
      header: "Account number",
      value: (b) => b.accountNumberMasked ?? "",
      width: "9rem",
    },
    {
      key: "currency",
      header: "Currency",
      value: (b) => b.currencyCode,
      width: "6rem",
    },
    {
      key: "ledger",
      header: "Ledger account",
      value: (b) => ledgerText(b),
      sortable: true,
      width: "16rem",
    },
    {
      key: "status",
      header: "Status",
      value: (b) => (b.isActive ? "Active" : "Inactive"),
      render: (b) => <ActiveBadge active={b.isActive} />,
      width: "7rem",
    },
  ];
  const selected = rows.find((b) => b.id === context.selectedKey) ?? null;
  const open = (id: string) => navigate(recordRoute("bank-accounts", id));
  const filtered = needle !== "" || context.status !== "active";

  return (
    <>
      <WorkList
        title="Bank & cash"
        actions={
          manage ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setCreating(true)}
            >
              <Icon name="plus" />
              New bank account
            </Button>
          ) : undefined
        }
        toolbar={
          <>
            <SearchInput
              label="Search bank accounts"
              placeholder="Account, bank or ledger account"
              value={context.search}
              onChange={(search) => setContext((c) => ({ ...c, search }))}
            />
            <FilterBar
              activeCount={context.status !== "active" ? 1 : 0}
              onClear={() => setContext((c) => ({ ...c, status: "active" }))}
            >
              <SelectInput
                label="Status"
                hideLabel
                value={context.status}
                onChange={(v) =>
                  setContext((c) => ({
                    ...c,
                    status: (v ?? "active") as ListContext["status"],
                  }))
                }
                options={STATUS_OPTIONS}
              />
            </FilterBar>
            <Button
              variant="secondary"
              size="sm"
              disabled={!selected}
              onClick={() => selected && open(selected.id)}
            >
              Open
            </Button>
          </>
        }
        summary={
          query.status === "ready"
            ? `${rows.length} ${rows.length === 1 ? "bank account" : "bank accounts"}${query.data?.hasMore ? " · showing the first 200" : ""}`
            : undefined
        }
      >
        {query.status === "error" ? (
          <ListError
            error={query.error}
            onRetry={query.reload}
            noun="bank accounts"
          />
        ) : (
          <DataTable
            label="Bank accounts"
            columns={columns}
            rows={rows}
            rowKey={(b) => b.id}
            selectedKey={context.selectedKey}
            onSelect={(key) => setContext((c) => ({ ...c, selectedKey: key }))}
            onActivate={open}
            loading={query.status === "loading"}
            sort={context.sort}
            onSortChange={(sort) => setContext((c) => ({ ...c, sort }))}
            emptyState={
              filtered ? (
                <EmptyState
                  title="No bank accounts match"
                  text="Adjust the search or status filter."
                  size="compact"
                />
              ) : (
                <EmptyState
                  title="No bank accounts yet"
                  text="Add the bank and cash accounts this company operates. Each one is linked to a ledger account."
                  size="compact"
                  action={
                    manage ? (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => setCreating(true)}
                      >
                        New bank account
                      </Button>
                    ) : undefined
                  }
                />
              )
            }
          />
        )}
      </WorkList>
      {manage ? (
        <BankAccountEditor
          open={creating}
          orgKey={orgKey}
          onClose={() => setCreating(false)}
          onCreated={(account) => {
            setCreating(false);
            setContext((c) => ({ ...c, selectedKey: account.id }));
            open(account.id);
          }}
        />
      ) : null}
    </>
  );
}

// ---- Record ---------------------------------------------------------------
function BankAccountRecord({ id }: { id: string }) {
  const desktop = useDesktop();
  const toasts = useToasts();
  const { can } = useIdentity();
  const [importing, setImporting] = useState(false);
  const query = useQuery(
    desktop ? () => desktop.bankAccounts.get(id) : null,
    `bank-account:${id}`,
  );
  const ledgerId = query.data?.ledgerAccountId ?? null;
  const ledger = useQuery(
    desktop && ledgerId ? () => desktop.accounts.get(ledgerId) : null,
    `bank-account-ledger:${ledgerId ?? "none"}`,
  );
  const back = () => navigate(moduleRoute("bank-accounts"));

  if (query.status !== "ready" || !query.data)
    return (
      <div className="page">
        <RecordHeader
          title="…"
          back={{ label: "Bank accounts", onSelect: back }}
        />
        <RecordStatus
          status={query.status === "error" ? "error" : "loading"}
          error={query.error}
          noun="bank account"
          onRetry={query.reload}
          onBack={back}
        />
      </div>
    );

  const account = query.data;
  if (importing && can("bank.reconcile"))
    return (
      <StatementImportForm
        bankAccount={account}
        onCancel={() => setImporting(false)}
        onImported={({ lines, needsReview }) => {
          setImporting(false);
          toasts.confirm(
            "Statement imported",
            needsReview
              ? `${lines} ${lines === 1 ? "line" : "lines"} · ${needsReview} without a bank transaction ID will be matched by hand`
              : `${lines} ${lines === 1 ? "line" : "lines"}`,
          );
        }}
      />
    );
  const ledgerAccount: Account | null =
    ledger.status === "ready" ? ledger.data : null;
  return (
    <div className="page">
      <RecordHeader
        title={account.accountName}
        subtitle={account.bankName ?? "Bank not recorded"}
        status={<ActiveBadge active={account.isActive} />}
        back={{ label: "Bank accounts", onSelect: back }}
        meta={
          <>
            Bank account details are fixed once created. ·{" "}
            <a href={recordRoute("ledger", account.ledgerAccountId)}>
              Open ledger
            </a>
          </>
        }
      />
      <div className="record-body">
        <section className="record-section" aria-labelledby="bank-details">
          <h2 id="bank-details" className="section-heading">
            Bank account details
          </h2>
          <DetailList
            items={[
              { label: "Account name", value: account.accountName },
              { label: "Bank", value: account.bankName },
              {
                label: "Account number",
                value: account.accountNumberMasked ? (
                  <span className="num">{account.accountNumberMasked}</span>
                ) : null,
              },
              { label: "Currency", value: account.currencyCode },
              {
                label: "Ledger account",
                value: ledgerAccount ? (
                  <a href={recordRoute("accounts", ledgerAccount.id)}>
                    {accountLabel(ledgerAccount)} ·{" "}
                    {ACCOUNT_TYPE_LABELS[ledgerAccount.accountType]}
                  </a>
                ) : ledger.status === "loading" ? (
                  "Loading…"
                ) : (
                  "Not available"
                ),
              },
              {
                label: "Status",
                value: <ActiveBadge active={account.isActive} />,
              },
            ]}
          />
        </section>
        {can("bank.view") ? (
          <BankReconciliationSection
            account={account}
            onImport={() => setImporting(true)}
          />
        ) : null}
      </div>
    </div>
  );
}

// ---- Create ---------------------------------------------------------------
function BankAccountEditor({
  open,
  orgKey,
  onClose,
  onCreated,
}: {
  open: boolean;
  orgKey: string;
  onClose: () => void;
  onCreated: (account: BankAccount) => void;
}) {
  const desktop = useDesktop();
  const ledger = useLedgerAccounts(orgKey);
  const [accountName, setAccountName] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [ledgerAccountId, setLedgerAccountId] = useState<string | null>(null);
  const [errors, setErrors] = useState<{
    accountName?: string;
    ledgerAccountId?: string;
  }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const ledgerRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setAccountName("");
    setBankName("");
    setAccountNumber("");
    setLedgerAccountId(null);
    setErrors({});
    setFailure(null);
    ledger.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const options: EntityOption[] = (ledger.data?.items ?? []).map((a) => ({
    id: a.id,
    label: accountLabel(a),
    secondary: ACCOUNT_TYPE_LABELS[a.accountType],
  }));
  const noLedger = ledger.status === "ready" && options.length === 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current || !desktop) return;
    const next: typeof errors = {};
    if (accountName.trim() === "") next.accountName = "Enter the account name.";
    if (!ledgerAccountId)
      next.ledgerAccountId =
        "Choose the ledger account this bank account posts to.";
    setErrors(next);
    setFailure(null);
    if (next.accountName) return nameRef.current?.focus();
    if (next.ledgerAccountId) return ledgerRef.current?.focus();
    inFlight.current = true;
    setPending(true);
    const result = await desktop.bankAccounts.create({
      accountName: accountName.trim(),
      bankName: bankName.trim() || null,
      accountNumber: accountNumber.trim() || null,
      ledgerAccountId: ledgerAccountId!,
    });
    inFlight.current = false;
    setPending(false);
    if (result.ok) return onCreated(result.data);
    if (result.error.code === "INVALID_ACCOUNTING_REFERENCE")
      setErrors({ ledgerAccountId: describeMasterDataError(result.error) });
    else setFailure(describeMasterDataError(result.error));
  };

  return (
    <Dialog
      open={open}
      onClose={pending ? () => undefined : onClose}
      title="New bank account"
      size="md"
      closeOnEscape={!pending}
      dismissible
    >
      {noLedger ? (
        <EmptyState
          title="No ledger accounts are available"
          text="A bank account must be linked to an active ledger account. Create one in the chart of accounts first."
          size="compact"
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onClose();
                navigate(moduleRoute("accounts"));
              }}
            >
              Go to Chart of accounts
            </Button>
          }
        />
      ) : (
        <form className="dialog-form" onSubmit={submit} noValidate>
          <FormSection title="Bank account">
            <FormRow columns={1}>
              <TextInput
                label="Account name"
                value={accountName}
                onChange={(v) => {
                  setAccountName(v);
                  setErrors((e) => ({ ...e, accountName: undefined }));
                }}
                required
                maxLength={200}
                error={errors.accountName}
                inputRef={nameRef}
                disabled={pending}
              />
            </FormRow>
            <FormRow columns={2}>
              <TextInput
                label="Bank"
                value={bankName}
                onChange={setBankName}
                maxLength={200}
                disabled={pending}
              />
              <TextInput
                label="Account number"
                value={accountNumber}
                onChange={setAccountNumber}
                maxLength={50}
                disabled={pending}
                help="Stored by the accounting service; only the last four digits are shown afterwards."
              />
            </FormRow>
          </FormSection>
          <FormSection
            title="Where it posts"
            description="Every bank account is linked to one ledger account in the chart of accounts."
          >
            <FormRow columns={1}>
              <EntityPicker
                label="Ledger account"
                value={ledgerAccountId}
                options={options}
                onChange={(id) => {
                  setLedgerAccountId(id);
                  setErrors((e) => ({ ...e, ledgerAccountId: undefined }));
                }}
                loading={ledger.status === "loading"}
                placeholder="Search the chart of accounts"
                required
                error={errors.ledgerAccountId}
                inputRef={ledgerRef}
                disabled={pending}
                emptyState="No matching active accounts"
              />
            </FormRow>
          </FormSection>
          {failure ? <InlineNotice tone="danger" title={failure} /> : null}
          <FormActions>
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={pending}>
              {pending ? "Creating…" : "Create bank account"}
            </Button>
          </FormActions>
        </form>
      )}
    </Dialog>
  );
}
