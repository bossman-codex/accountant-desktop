import {
  isVersionConflict,
  useEditSnapshot,
  VersionConflictNotice,
} from "../master-data/version-conflict";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type {
  BalanceSheetData,
  GeneralLedgerData,
  LedgerRow,
  ProfitLossData,
} from "../../shared/ledger.types";
import {
  ACCOUNT_TYPES,
  type Account,
  type AccountType,
  type AccountingSettings,
} from "../../shared/master-data.types";
import { useIdentity } from "../app/identity";
import { moduleRoute, navigate, recordRoute } from "../app/router";
import { useWorkingPeriod } from "../app/working-period";
import { amount, money, shortDate, sourceLabel, sum } from "../books/format";
import { useReport } from "../books/hooks";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { InlineNotice } from "../components/InlineNotice";
import { StatusBadge } from "../components/StatusBadge";
import {
  ACCOUNT_TYPE_LABELS,
  ActiveBadge,
  ListError,
  RecordStatus,
} from "../master-data/components";
import { describeMasterDataError } from "../master-data/errors";
import { useDesktop, useQuery, useRememberedState } from "../master-data/hooks";
import { useAccountBalances } from "../reports/Reports";
import { naturalAmount } from "../reports/report-sheets";
import {
  DataTable,
  type DataTableColumn,
  type DataTableGroup,
  type SortState,
} from "../ui/DataTable";
import { Dialog } from "../ui/Dialog";
import { EntityPicker, type EntityOption } from "../ui/EntityPicker";
import { RecordHeader } from "../ui/RecordHeader";
import { SearchInput } from "../ui/SearchInput";
import { SelectInput } from "../ui/SelectInput";
import { Tabs } from "../ui/Tabs";
import { TextArea } from "../ui/TextArea";
import { TextInput } from "../ui/TextInput";
import { WorkList } from "../ui/WorkList";
import { FormActions, FormRow, FormSection } from "../ui/form/FormLayout";

const LIMIT = 500;
const LEDGER_LIMIT = 100;

const CLASS_TABS = ACCOUNT_TYPES.map((id) => ({
  id,
  label:
    id === "asset"
      ? "Assets"
      : id === "liability"
        ? "Liabilities"
        : id === "expense"
          ? "Expenses"
          : ACCOUNT_TYPE_LABELS[id]!,
}));

const CLASS_TOTAL_LABELS: Record<AccountType, string> = {
  asset: "Total Assets",
  liability: "Total Liabilities",
  equity: "Total Equity",
  revenue: "Total Revenue",
  expense: "Total Expenses",
};

export const ACCOUNT_CATEGORY_OPTIONS: Record<
  AccountType,
  ReadonlyArray<{ value: string; label: string }>
> = {
  asset: [
    { value: "cash", label: "Cash" },
    { value: "bank", label: "Bank" },
    { value: "accounts_receivable", label: "Accounts receivable" },
    { value: "inventory", label: "Inventory" },
    { value: "current_asset", label: "Other current asset" },
    { value: "fixed_asset", label: "Fixed asset" },
  ],
  liability: [
    { value: "accounts_payable", label: "Accounts payable" },
    { value: "tax_payable", label: "Tax payable" },
    { value: "current_liability", label: "Other current liability" },
    { value: "long_term_liability", label: "Long-term liability" },
  ],
  equity: [
    { value: "capital", label: "Capital" },
    { value: "retained_earnings", label: "Retained earnings" },
    { value: "current_earnings", label: "Current earnings" },
    { value: "other_equity", label: "Other equity" },
  ],
  revenue: [
    { value: "sales_revenue", label: "Sales revenue" },
    { value: "service_revenue", label: "Service revenue" },
    { value: "other_income", label: "Other income" },
  ],
  expense: [
    { value: "cost_of_sales", label: "Cost of sales" },
    { value: "direct_cost", label: "Direct cost" },
    { value: "operating_expense", label: "Operating expense" },
    { value: "other_expense", label: "Other expense" },
  ],
};

const categoryLabel = (
  account: Pick<Account, "accountType" | "accountSubtype">,
) =>
  ACCOUNT_CATEGORY_OPTIONS[account.accountType].find(
    (option) => option.value === account.accountSubtype,
  )?.label ??
  (account.accountSubtype
    ? account.accountSubtype.replace(/_/g, " ")
    : ACCOUNT_TYPE_LABELS[account.accountType]!);

/** Group id for accounts whose type is missing or no longer offered. */
const NO_TYPE = "no-type";

/** The group an account is listed under: its type within its class. */
export const accountGroupOf = (
  account: Pick<Account, "accountType" | "accountSubtype">,
): string =>
  ACCOUNT_CATEGORY_OPTIONS[account.accountType].some(
    (option) => option.value === account.accountSubtype,
  )
    ? account.accountSubtype!
    : NO_TYPE;

/*
 * Balance-sheet classes are headed Current / Non-current the way the balance
 * sheet reads. This follows the type names themselves (a fixed asset and a
 * long-term liability are non-current); it is presentation only and does not
 * change how any report classifies an account.
 */
const NON_CURRENT_TYPES = new Set(["fixed_asset", "long_term_liability"]);
const SECTION_LABELS: Partial<
  Record<AccountType, { current: string; nonCurrent: string }>
> = {
  asset: { current: "Current assets", nonCurrent: "Non-current assets" },
  liability: {
    current: "Current liabilities",
    nonCurrent: "Non-current liabilities",
  },
};

export function accountGroups(
  accountClass: AccountType,
): Omit<DataTableGroup, "summary" | "actions">[] {
  const sections = SECTION_LABELS[accountClass];
  return [
    ...ACCOUNT_CATEGORY_OPTIONS[accountClass].map((option) => ({
      id: option.value,
      label: option.label,
      section: sections
        ? NON_CURRENT_TYPES.has(option.value)
          ? sections.nonCurrent
          : sections.current
        : undefined,
    })),
    {
      id: NO_TYPE,
      label: "No type set",
      section: sections ? "Other" : undefined,
    },
  ];
}

interface ListContext {
  search: string;
  accountClass: AccountType;
  status: "active" | "inactive" | "all";
  sort: SortState | null;
}

function useChart(orgKey: string) {
  const desktop = useDesktop();
  return useQuery(
    desktop ? () => desktop.accounts.list({ limit: LIMIT }) : null,
    `${orgKey}:chart-of-accounts`,
  );
}

export function ChartOfAccountsWorkspace({ recordId }: { recordId?: string }) {
  return recordId ? <AccountDetail id={recordId} /> : <AccountClassList />;
}

function AccountClassList() {
  const desktop = useDesktop();
  const { can, snapshot } = useIdentity();
  const orgKey = snapshot?.activeOrganizationId ?? "none";
  const [context, setContext] = useRememberedState<ListContext>(
    `${orgKey}:chart-class`,
    {
      search: "",
      accountClass: "asset",
      status: "active",
      sort: { key: "name", direction: "asc" },
    },
  );
  /** The new-account dialog, opened with a type already chosen or none. */
  const [creating, setCreating] = useState<{ type?: string } | null>(null);
  const [postingOpen, setPostingOpen] = useState(false);
  const chart = useChart(orgKey);
  const settings = useQuery<AccountingSettings>(
    desktop ? () => desktop.accountingSettings.get() : null,
    `${orgKey}:accounting-settings`,
  );
  const period = useWorkingPeriod();
  const { query: balanceQuery, balances } = useAccountBalances(period.toDate);
  const balanceSheetQuery = useReport<BalanceSheetData>({
    report: "balance-sheet",
    asOfDate: period.toDate,
  });
  const profitLossQuery = useReport<ProfitLossData>({
    report: "profit-loss",
    fromDate: period.fromDate,
    toDate: period.toDate,
  });
  const profitLossBalances = useMemo(
    () =>
      new Map(
        (profitLossQuery.data?.data.accounts ?? []).map((account) => [
          account.id,
          account,
        ]),
      ),
    [profitLossQuery.data],
  );
  const performanceClass =
    context.accountClass === "revenue" || context.accountClass === "expense";
  const visibleBalanceQuery = performanceClass ? profitLossQuery : balanceQuery;
  const visibleBalances = performanceClass ? profitLossBalances : balances;
  const totalQuery = performanceClass ? profitLossQuery : balanceSheetQuery;
  const classTotal = (() => {
    if (context.accountClass === "asset")
      return balanceSheetQuery.data?.data.totals.totalAssets;
    if (context.accountClass === "liability")
      return balanceSheetQuery.data?.data.totals.totalLiabilities;
    if (context.accountClass === "equity")
      return balanceSheetQuery.data?.data.totals.totalEquity;
    if (context.accountClass === "revenue")
      return profitLossQuery.data?.data.totals.revenue;
    return profitLossQuery.data?.data.totals.expense;
  })();
  const totalAmount =
    totalQuery.status === "loading"
      ? "…"
      : totalQuery.status === "error" || classTotal === undefined
        ? "—"
        : money(classTotal);
  const manage = can("accounts.manage");
  const all = chart.data?.items ?? [];
  const needle = context.search.trim().toLocaleLowerCase();
  const classRows = useMemo(
    () =>
      all.filter(
        (account) =>
          account.accountType === context.accountClass &&
          (context.status === "all" ||
            account.isActive === (context.status === "active")) &&
          (needle === "" ||
            account.name.toLocaleLowerCase().includes(needle) ||
            categoryLabel(account).toLocaleLowerCase().includes(needle) ||
            (account.description ?? "").toLocaleLowerCase().includes(needle)),
      ),
    [all, context.accountClass, context.status, needle],
  );

  const balanceOf = (account: Account): string => {
    const balance = visibleBalances.get(account.id);
    return balance ? naturalAmount(balance) : "0";
  };
  const balanceText = (value: () => string) =>
    visibleBalanceQuery.status === "loading"
      ? "…"
      : visibleBalanceQuery.status === "error"
        ? "—"
        : money(value());
  // The type is the group heading, so the table needs only name and balance.
  const columns: DataTableColumn<Account>[] = [
    {
      key: "name",
      header: "Account",
      value: (account) => account.name,
      sortable: true,
    },
    {
      key: "balance",
      header: "Balance",
      numeric: true,
      width: "12rem",
      render: (account) => balanceText(() => balanceOf(account)),
    },
  ];
  const groupRows = new Map<string, Account[]>();
  for (const account of classRows) {
    const id = accountGroupOf(account);
    groupRows.set(id, [...(groupRows.get(id) ?? []), account]);
  }
  // Every type stays visible while browsing the active chart, so an account
  // can be added where it belongs; searches and other statuses show only hits.
  const browsing = needle === "" && context.status === "active";
  const groups: DataTableGroup[] = accountGroups(context.accountClass)
    .filter((group) => group.id !== NO_TYPE || groupRows.has(NO_TYPE))
    .map((group) => {
      const rows = groupRows.get(group.id) ?? [];
      return {
        ...group,
        summary: rows.length
          ? balanceText(() => sum(rows.map(balanceOf)))
          : undefined,
        actions:
          manage && browsing && group.id !== NO_TYPE ? (
            <Button
              size="sm"
              variant="ghost"
              aria-label={`Add ${group.label.toLocaleLowerCase()} account`}
              onClick={() => setCreating({ type: group.id })}
            >
              <Icon name="plus" />
              Add
            </Button>
          ) : undefined,
      };
    });
  const counts = new Map<AccountType, number>(
    ACCOUNT_TYPES.map((type) => [
      type,
      all.filter((account) => account.accountType === type && account.isActive)
        .length,
    ]),
  );
  const needsPostingAccounts =
    settings.status === "ready" &&
    settings.data !== null &&
    (!settings.data.configured || !settings.data.defaultSalesRevenueAccountId);

  return (
    <>
      {needsPostingAccounts ? (
        <InlineNotice
          tone="warning"
          title="Finish choosing the accounts used by invoices and bills"
          actions={
            manage ? (
              <Button size="sm" onClick={() => setPostingOpen(true)}>
                Choose accounts
              </Button>
            ) : undefined
          }
        >
          Receivables, payables and ordinary sales revenue must be assigned
          before every posting workflow is available.
        </InlineNotice>
      ) : null}
      <WorkList
        title="Chart of accounts"
        className="chart-of-accounts"
        actions={
          manage ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setCreating({})}
            >
              <Icon name="plus" />
              New account
            </Button>
          ) : undefined
        }
        toolbar={
          <>
            <div className="chart-of-accounts__tabs">
              <Tabs
                label="Account classes"
                idPrefix="account-class"
                value={context.accountClass}
                tabs={CLASS_TABS.map((tab) => ({
                  ...tab,
                  count: counts.get(tab.id) ?? 0,
                }))}
                onChange={(value) =>
                  setContext((current) => ({
                    ...current,
                    accountClass: value as AccountType,
                    search: "",
                    sort: { key: "name", direction: "asc" },
                  }))
                }
              />
            </div>
            <SearchInput
              label={`Search ${CLASS_TABS.find((tab) => tab.id === context.accountClass)?.label ?? "accounts"}`}
              placeholder="Search this class"
              value={context.search}
              onChange={(search) =>
                setContext((current) => ({ ...current, search }))
              }
            />
            <SelectInput
              label="Status"
              hideLabel
              value={context.status}
              options={[
                { value: "active", label: "Active" },
                { value: "inactive", label: "Inactive" },
                { value: "all", label: "All statuses" },
              ]}
              onChange={(value) =>
                setContext((current) => ({
                  ...current,
                  status: (value ?? "active") as ListContext["status"],
                }))
              }
            />
            {manage ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setPostingOpen(true)}
              >
                Posting accounts
              </Button>
            ) : null}
          </>
        }
        summary={
          chart.status === "ready"
            ? `${classRows.length} ${classRows.length === 1 ? "account" : "accounts"} · ${performanceClass ? `activity ${shortDate(period.fromDate)} to ${shortDate(period.toDate)}` : `balances at ${shortDate(period.toDate)}`}`
            : undefined
        }
      >
        {chart.status === "error" ? (
          <ListError
            error={chart.error}
            onRetry={chart.reload}
            noun="accounts"
          />
        ) : (
          <DataTable
            label={`${CLASS_TABS.find((tab) => tab.id === context.accountClass)?.label ?? "Accounts"} accounts`}
            className="table-region--dense"
            columns={columns}
            rows={classRows}
            groups={{ of: accountGroupOf, list: groups, showEmpty: browsing }}
            rowKey={(account) => account.id}
            onActivate={(id) => navigate(recordRoute("accounts", id))}
            loading={chart.status === "loading"}
            // A remembered sort on a column that is gone (Type) falls back to
            // name order within each group.
            sort={
              context.sort &&
              columns.some((column) => column.key === context.sort!.key)
                ? context.sort
                : { key: "name", direction: "asc" }
            }
            onSortChange={(sort) =>
              setContext((current) => ({ ...current, sort }))
            }
            footer={
              <tr className="table__total-row">
                <th
                  scope="row"
                  colSpan={columns.length - 1}
                  className="table__total-label"
                >
                  {CLASS_TOTAL_LABELS[context.accountClass]}
                </th>
                <td className="table__total-amount num" aria-live="polite">
                  {totalAmount}
                </td>
              </tr>
            }
            emptyState={
              <EmptyState
                title={
                  needle
                    ? "No accounts match"
                    : `No ${context.accountClass} accounts`
                }
                text={
                  needle
                    ? "Try a different name or type."
                    : "Create an account in this class when you need one."
                }
                size="compact"
                action={
                  manage && !needle ? (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => setCreating({})}
                    >
                      New account
                    </Button>
                  ) : undefined
                }
              />
            }
          />
        )}
      </WorkList>
      {manage ? (
        <>
          <AccountDialog
            open={creating !== null}
            initialClass={context.accountClass}
            initialType={creating?.type}
            accounts={all}
            onClose={() => setCreating(null)}
            onSaved={(account) => {
              setCreating(null);
              navigate(recordRoute("accounts", account.id));
            }}
          />
          <PostingAccountsDialog
            open={postingOpen}
            accounts={all}
            settings={settings.data ?? null}
            onClose={() => setPostingOpen(false)}
            onSaved={() => {
              setPostingOpen(false);
              settings.reload();
              chart.reload();
            }}
          />
        </>
      ) : null}
    </>
  );
}

function accountPurpose(
  account: Account,
  settings: AccountingSettings | null,
): string | null {
  if (settings?.accountsReceivableAccountId === account.id)
    return "Used for customer invoice receivables";
  if (settings?.accountsPayableAccountId === account.id)
    return "Used for supplier bill payables";
  if (settings?.defaultSalesRevenueAccountId === account.id)
    return "Used as the default revenue account for sales";
  if (account.isSystemAccount)
    return "Protected account used by the accounting system";
  if (account.isProtected) return "Used by an active accounting workflow";
  return null;
}

function AccountDetail({ id }: { id: string }) {
  const desktop = useDesktop();
  const { can, snapshot } = useIdentity();
  const orgKey = snapshot?.activeOrganizationId ?? "none";
  const period = useWorkingPeriod();
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const query = useQuery(
    desktop ? () => desktop.accounts.get(id) : null,
    `${orgKey}:account:${id}`,
  );
  const chart = useChart(orgKey);
  const settings = useQuery<AccountingSettings>(
    desktop ? () => desktop.accountingSettings.get() : null,
    `${orgKey}:accounting-settings`,
  );
  const { query: balanceQuery, balances } = useAccountBalances(period.toDate);
  const ledger = useReport<GeneralLedgerData>({
    report: "general-ledger",
    fromDate: period.fromDate,
    toDate: period.toDate,
    accountId: id,
    limit: LEDGER_LIMIT,
    offset,
  });
  const back = () => navigate(moduleRoute("accounts"));

  if (query.status !== "ready" || !query.data)
    return (
      <div className="page">
        <RecordHeader
          title="Account"
          back={{ label: "Chart of accounts", onSelect: back }}
        />
        <RecordStatus
          status={query.status === "error" ? "error" : "loading"}
          error={query.error}
          noun="account"
          onRetry={query.reload}
          onBack={back}
        />
      </div>
    );

  const account = query.data;
  const manage = can("accounts.manage");
  const purpose = accountPurpose(account, settings.data ?? null);
  const balance = balances.get(account.id)?.normalBalanceAmount;
  const currency = balanceQuery.data?.currencyCode;
  const transactionColumns: DataTableColumn<LedgerRow>[] = [
    {
      key: "date",
      header: "Date",
      value: (row) => row.reportDate,
      render: (row) => shortDate(row.reportDate),
      width: "8rem",
    },
    {
      key: "reference",
      header: "Reference",
      value: (row) => row.reference ?? row.entryNumber,
      render: (row) => (
        <a href={recordRoute("journal", row.journalId)}>
          {row.reference ?? row.entryNumber}
        </a>
      ),
      width: "11rem",
    },
    {
      key: "description",
      header: "Description",
      value: (row) => row.description ?? sourceLabel(row.sourceType),
    },
    {
      key: "debit",
      header: "Debit",
      numeric: true,
      render: (row) => amount(row.debit),
      width: "9rem",
    },
    {
      key: "credit",
      header: "Credit",
      numeric: true,
      render: (row) => amount(row.credit),
      width: "9rem",
    },
    {
      key: "running",
      header: "Balance",
      numeric: true,
      render: (row) => money(row.runningBalance),
      width: "10rem",
    },
  ];
  const rows = ledger.data?.data.rows ?? [];
  const totalRows = ledger.data?.data.totalRows ?? 0;

  const changeStatus = async () => {
    if (!desktop || pending) return;
    setPending(true);
    setMutationError(null);
    const result = await desktop.accounts.update({
      id: account.id,
      changes: { isActive: !account.isActive, version: account.version },
    });
    setPending(false);
    if (!result.ok && isVersionConflict(result.error)) {
      setConfirming(false);
      query.refresh();
      return setMutationError(
        "Someone else changed this account just now. Their changes are shown below; check them and try again.",
      );
    }
    if (!result.ok)
      return setMutationError(describeMasterDataError(result.error));
    setConfirming(false);
    query.reload();
  };

  return (
    <div className="page account-detail">
      <RecordHeader
        title={account.name}
        subtitle={categoryLabel(account)}
        status={
          <span className="badge-row">
            <ActiveBadge active={account.isActive} />
            {account.isProtected ? (
              <StatusBadge tone="info">Protected</StatusBadge>
            ) : null}
          </span>
        }
        back={{ label: "Chart of accounts", onSelect: back }}
        meta={
          <>
            {ACCOUNT_TYPE_LABELS[account.accountType]}
            {purpose ? ` · ${purpose}` : ""}
          </>
        }
        actions={
          manage && !account.isProtected ? (
            <>
              <Button size="sm" onClick={() => setEditing(true)}>
                Edit
              </Button>
              <Button
                size="sm"
                variant={account.isActive ? "danger" : "secondary"}
                onClick={() => setConfirming(true)}
              >
                {account.isActive ? "Deactivate" : "Reactivate"}
              </Button>
            </>
          ) : undefined
        }
      />
      <div className="record-body">
        <section
          className="record-section account-summary"
          aria-labelledby="account-balance-heading"
        >
          <div>
            <h2 id="account-balance-heading" className="section-heading">
              Current ledger balance
            </h2>
            <div className="account-summary__balance num">
              {balanceQuery.status === "loading" ? "…" : money(balance ?? "0")}
              {currency ? <span>{currency}</span> : null}
            </div>
            <p className="muted">
              As at {shortDate(period.toDate)} on the account’s normal side.
            </p>
          </div>
          {account.description ? (
            <p className="account-summary__description">
              {account.description}
            </p>
          ) : null}
        </section>
        <section
          className="record-section"
          aria-labelledby="account-transactions-heading"
        >
          <div className="section-heading-row">
            <div>
              <h2 id="account-transactions-heading" className="section-heading">
                Transactions
              </h2>
              <p className="muted">
                {shortDate(period.fromDate)} to {shortDate(period.toDate)}
              </p>
            </div>
            {ledger.data ? (
              <span className="muted">
                {totalRows} {totalRows === 1 ? "line" : "lines"}
              </span>
            ) : null}
          </div>
          {ledger.status === "error" ? (
            <ListError
              error={ledger.error}
              onRetry={ledger.reload}
              noun="account transactions"
            />
          ) : (
            <DataTable
              label={`Transactions for ${account.name}`}
              columns={transactionColumns}
              rows={rows}
              rowKey={(row) => row.id}
              onActivate={(_, row) =>
                navigate(recordRoute("journal", row.journalId))
              }
              loading={ledger.status === "loading"}
              emptyState={
                <EmptyState
                  title="No transactions in this period"
                  text="Posted ledger lines for this account will appear here."
                  size="compact"
                />
              }
            />
          )}
          {totalRows > LEDGER_LIMIT ? (
            <div className="account-ledger__pagination">
              <Button
                size="sm"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - LEDGER_LIMIT))}
              >
                Previous
              </Button>
              <span className="muted">
                Lines {offset + 1}–{Math.min(offset + LEDGER_LIMIT, totalRows)}{" "}
                of {totalRows}
              </span>
              <Button
                size="sm"
                disabled={offset + LEDGER_LIMIT >= totalRows}
                onClick={() => setOffset(offset + LEDGER_LIMIT)}
              >
                Next
              </Button>
            </div>
          ) : null}
        </section>
        {mutationError ? (
          <InlineNotice tone="danger" title={mutationError} />
        ) : null}
      </div>
      {manage && !account.isProtected ? (
        <>
          <AccountDialog
            open={editing}
            account={account}
            accounts={chart.data?.items ?? []}
            initialClass={account.accountType}
            onRefresh={query.refresh}
            onClose={() => setEditing(false)}
            onSaved={() => {
              setEditing(false);
              query.reload();
            }}
          />
          <Dialog
            open={confirming}
            onClose={pending ? () => undefined : () => setConfirming(false)}
            title={
              account.isActive ? "Deactivate account?" : "Reactivate account?"
            }
            size="sm"
            dismissible
          >
            <div className="dialog-form">
              <p>
                {account.isActive
                  ? "This removes the account from active posting choices. Its transaction history and ledger balance remain available."
                  : "This makes the account available for new postings again."}
              </p>
              <FormActions>
                <Button onClick={() => setConfirming(false)} disabled={pending}>
                  Cancel
                </Button>
                <Button
                  variant={account.isActive ? "danger" : "primary"}
                  onClick={changeStatus}
                  disabled={pending}
                >
                  {pending
                    ? "Saving…"
                    : account.isActive
                      ? "Deactivate"
                      : "Reactivate"}
                </Button>
              </FormActions>
            </div>
          </Dialog>
        </>
      ) : null}
    </div>
  );
}

type AccountField = "name" | "accountClass" | "category";

function AccountDialog({
  open,
  initialClass,
  initialType,
  account,
  accounts,
  onClose,
  onSaved,
  onRefresh,
}: {
  open: boolean;
  initialClass: AccountType;
  /** A new account's type, when it was added from that type's group. */
  initialType?: string;
  account?: Account;
  accounts: readonly Account[];
  onClose: () => void;
  onSaved: (account: Account) => void;
  /** Refetch the account quietly (after a save was refused as outdated). */
  onRefresh?: () => void;
}) {
  const desktop = useDesktop();
  const [name, setName] = useState("");
  const [accountClass, setAccountClass] = useState<AccountType>(initialClass);
  const [category, setCategory] = useState("");
  const [parentId, setParentId] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [more, setMore] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<AccountField, string>>>(
    {},
  );
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);
  // The account as it was when the dialog opened; live refreshes behind the
  // dialog never overwrite what is being typed.
  const snapshot = useEditSnapshot(open, account, onRefresh);
  const start = snapshot.base;

  useEffect(() => {
    if (!open) return;
    const account = start;
    const nextClass = account?.accountType ?? initialClass;
    setName(account?.name ?? "");
    setAccountClass(nextClass);
    const offered = ACCOUNT_CATEGORY_OPTIONS[nextClass];
    setCategory(
      account?.accountSubtype ??
        (offered.some((option) => option.value === initialType)
          ? initialType!
          : offered[0]?.value) ??
        "",
    );
    setParentId(account?.parentAccountId ?? null);
    setDescription(account?.description ?? "");
    setMore(Boolean(account?.parentAccountId || account?.description));
    setErrors({});
    setFailure(null);
  }, [open, start, initialClass, initialType]);

  const parentOptions: EntityOption[] = accounts
    .filter(
      (candidate) =>
        candidate.isActive &&
        candidate.accountType === accountClass &&
        candidate.id !== account?.id,
    )
    .map((candidate) => ({
      id: candidate.id,
      label: candidate.name,
      secondary: categoryLabel(candidate),
    }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!desktop || pending || inFlight.current) return;
    const next: Partial<Record<AccountField, string>> = {};
    if (!name.trim()) next.name = "Enter an account name.";
    if (!category) next.category = "Choose an account type.";
    setErrors(next);
    setFailure(null);
    if (next.name) return nameRef.current?.focus();
    if (Object.keys(next).length) return;
    inFlight.current = true;
    setPending(true);
    const result = account
      ? await desktop.accounts.update({
          id: account.id,
          changes: {
            name: name.trim(),
            accountSubtype: category,
            parentAccountId: more ? parentId : null,
            description: more ? description.trim() || null : null,
            version: snapshot.version,
          },
        })
      : await desktop.accounts.create({
          name: name.trim(),
          accountType: accountClass,
          accountSubtype: category,
          parentAccountId: more ? parentId : null,
          description: more ? description.trim() || null : null,
        });
    inFlight.current = false;
    setPending(false);
    if (result.ok) return onSaved(result.data);
    if (account && isVersionConflict(result.error)) return snapshot.markConflict();
    setFailure(describeMasterDataError(result.error));
  };

  return (
    <Dialog
      open={open}
      onClose={pending ? () => undefined : onClose}
      title={account ? "Edit account" : "New account"}
      size="md"
      closeOnEscape={!pending}
      dismissible
    >
      <form className="dialog-form" onSubmit={submit} noValidate>
        <FormSection title="Account">
          <FormRow columns={1}>
            <TextInput
              label="Account name"
              value={name}
              onChange={(value) => {
                setName(value);
                setErrors((current) => ({ ...current, name: undefined }));
              }}
              required
              maxLength={200}
              error={errors.name}
              inputRef={nameRef}
              disabled={pending}
            />
          </FormRow>
          <FormRow columns={2}>
            <SelectInput
              label="Category"
              value={accountClass}
              onChange={(value) => {
                const next = (value ?? initialClass) as AccountType;
                setAccountClass(next);
                setCategory(ACCOUNT_CATEGORY_OPTIONS[next][0]?.value ?? "");
                setParentId(null);
              }}
              options={CLASS_TABS.map((tab) => ({
                value: tab.id,
                label: tab.label,
              }))}
              disabled={pending || Boolean(account)}
              help={
                account
                  ? "The accounting class is fixed after creation."
                  : undefined
              }
              required
            />
            <SelectInput
              label="Type"
              value={category}
              onChange={(value) => {
                setCategory(value ?? "");
                setErrors((current) => ({ ...current, category: undefined }));
              }}
              options={ACCOUNT_CATEGORY_OPTIONS[accountClass]}
              placeholder="Choose a type"
              required
              error={errors.category}
              disabled={pending}
            />
          </FormRow>
        </FormSection>
        <Button
          className="account-more-options"
          variant="ghost"
          size="sm"
          onClick={() => setMore((value) => !value)}
        >
          {more ? "− Fewer options" : "+ More options"}
        </Button>
        {more ? (
          <FormSection title="More options">
            <FormRow columns={2}>
              <EntityPicker
                label="Parent account"
                value={parentId}
                options={parentOptions}
                onChange={setParentId}
                placeholder="No parent"
                emptyState="No matching account"
                disabled={pending}
              />
              <TextArea
                label="Description"
                value={description}
                onChange={setDescription}
                maxLength={2000}
                rows={2}
                disabled={pending}
              />
            </FormRow>
          </FormSection>
        ) : null}
        {snapshot.conflict ? (
          <VersionConflictNotice
            noun="account"
            waiting={snapshot.waiting}
            onReload={snapshot.reload}
          />
        ) : failure ? (
          <InlineNotice tone="danger" title={failure} />
        ) : null}
        <FormActions>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? "Saving…" : account ? "Save changes" : "Create account"}
          </Button>
        </FormActions>
      </form>
    </Dialog>
  );
}

function PostingAccountsDialog({
  open,
  accounts,
  settings,
  onClose,
  onSaved,
}: {
  open: boolean;
  accounts: readonly Account[];
  settings: AccountingSettings | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const desktop = useDesktop();
  const [receivable, setReceivable] = useState<string | null>(null);
  const [payable, setPayable] = useState<string | null>(null);
  const [revenue, setRevenue] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setReceivable(settings?.accountsReceivableAccountId ?? null);
    setPayable(settings?.accountsPayableAccountId ?? null);
    setRevenue(settings?.defaultSalesRevenueAccountId ?? null);
    setFailure(null);
  }, [open, settings]);

  const options = (type: AccountType): EntityOption[] =>
    accounts
      .filter((account) => account.isActive && account.accountType === type)
      .map((account) => ({
        id: account.id,
        label: account.name,
        secondary: categoryLabel(account),
      }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!desktop || pending || !receivable || !payable || !revenue) {
      if (!receivable || !payable || !revenue)
        setFailure("Choose all three posting accounts.");
      return;
    }
    setPending(true);
    setFailure(null);
    const result = await desktop.accountingSettings.save({
      accountsReceivableAccountId: receivable,
      accountsPayableAccountId: payable,
      defaultSalesRevenueAccountId: revenue,
    });
    setPending(false);
    if (result.ok) return onSaved();
    setFailure(describeMasterDataError(result.error));
  };

  return (
    <Dialog
      open={open}
      onClose={pending ? () => undefined : onClose}
      title="Posting accounts"
      size="md"
      dismissible
    >
      <form className="dialog-form" onSubmit={submit}>
        <FormSection
          title="Accounts used automatically"
          description="These choices remain visible in the chart and are protected while the posting workflows use them."
        >
          <FormRow columns={1}>
            <EntityPicker
              label="Accounts receivable"
              value={receivable}
              options={options("asset")}
              onChange={setReceivable}
              required
              placeholder="Choose an asset account"
            />
            <EntityPicker
              label="Accounts payable"
              value={payable}
              options={options("liability")}
              onChange={setPayable}
              required
              placeholder="Choose a liability account"
            />
            <EntityPicker
              label="Default sales revenue"
              value={revenue}
              options={options("revenue")}
              onChange={setRevenue}
              required
              placeholder="Choose a revenue account"
            />
          </FormRow>
        </FormSection>
        {failure ? <InlineNotice tone="danger" title={failure} /> : null}
        <FormActions>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? "Saving…" : "Save posting accounts"}
          </Button>
        </FormActions>
      </form>
    </Dialog>
  );
}
