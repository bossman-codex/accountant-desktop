import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { ApiError } from "../../shared/ipc.types";
import {
  ACCOUNT_TYPES,
  type Account,
  type AccountType,
  type AccountingSettings,
  type NormalBalance,
} from "../../shared/master-data.types";
import { useIdentity } from "../app/identity";
import { moduleRoute, navigate, recordRoute } from "../app/router";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { InlineNotice } from "../components/InlineNotice";
import { StatusBadge } from "../components/StatusBadge";
import {
  DataTable,
  type DataTableColumn,
  type SortState,
} from "../ui/DataTable";
import { Dialog } from "../ui/Dialog";
import { EntityPicker, type EntityOption } from "../ui/EntityPicker";
import { FilterBar } from "../ui/FilterBar";
import { RecordHeader } from "../ui/RecordHeader";
import { RecordToolbar } from "../ui/RecordToolbar";
import { SearchInput } from "../ui/SearchInput";
import { SelectInput } from "../ui/SelectInput";
import { TextArea } from "../ui/TextArea";
import { TextInput } from "../ui/TextInput";
import { WorkList } from "../ui/WorkList";
import { FormActions, FormRow, FormSection } from "../ui/form/FormLayout";
import {
  ACCOUNT_TYPE_LABELS,
  ActiveBadge,
  DetailList,
  ListError,
  NORMAL_BALANCE_LABELS,
  RecordStatus,
} from "../master-data/components";
import { describeMasterDataError } from "../master-data/errors";
import { useDesktop, useQuery, useRememberedState } from "../master-data/hooks";
import { useWorkingPeriod } from "../app/working-period";
import { useAccountBalances } from "../reports/Reports";
import { amount, shortDate } from "../books/format";
import { ChartOfAccountsWorkspace } from "./ChartOfAccountsWorkspace";

/** The API caps a page at 500; a chart of accounts is expected to fit. */
const LIMIT = 500;

interface ListContext {
  search: string;
  type: AccountType | "all";
  status: "active" | "inactive" | "all";
  sort: SortState | null;
  selectedKey: string | null;
}

const TYPE_OPTIONS = [
  { value: "all", label: "All types" },
  ...ACCOUNT_TYPES.map((t) => ({ value: t, label: ACCOUNT_TYPE_LABELS[t]! })),
];
const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "all", label: "All" },
];

export const accountLabel = (account: Pick<Account, "code" | "name">) =>
  `${account.code} — ${account.name}`;

export function AccountsWorkspace({ recordId }: { recordId?: string }) {
  return <ChartOfAccountsWorkspace recordId={recordId} />;
}

function useAccountsPage(
  orgKey: string,
  type: AccountType | "all",
  status: "active" | "inactive" | "all",
) {
  const desktop = useDesktop();
  return useQuery(
    desktop
      ? () =>
          desktop.accounts.list({
            limit: LIMIT,
            ...(type !== "all" ? { accountType: type } : {}),
            ...(status !== "all" ? { isActive: status === "active" } : {}),
          })
      : null,
    `${orgKey}:accounts:${type}:${status}`,
  );
}

// ---- Work list ------------------------------------------------------------
function AccountsList() {
  const { can, snapshot } = useIdentity();
  const desktop = useDesktop();
  const orgKey = snapshot?.activeOrganizationId ?? "none";
  const [context, setContext] = useRememberedState<ListContext>(
    `${orgKey}:accounts`,
    {
      search: "",
      type: "all",
      status: "active",
      sort: null,
      selectedKey: null,
    },
  );
  const [creating, setCreating] = useState(false);
  const query = useAccountsPage(orgKey, context.type, context.status);
  const manage = can("accounts.manage");

  const needle = context.search.trim().toLowerCase();
  const rows = useMemo(
    () =>
      (query.data?.items ?? []).filter(
        (a) =>
          needle === "" ||
          a.code.toLowerCase().includes(needle) ||
          a.name.toLowerCase().includes(needle),
      ),
    [query.data, needle],
  );
  // Balances as at the working period end, from the trial balance (ledger is the source of truth).
  const period = useWorkingPeriod();
  const showBalances = can("reports.view");
  const { query: balanceQuery, balances } = useAccountBalances(period.toDate);
  const typeRank = (a: Account) => ACCOUNT_TYPES.indexOf(a.accountType);
  const ordered = useMemo(
    () =>
      [...rows].sort(
        (a, b) =>
          typeRank(a) - typeRank(b) ||
          a.code.localeCompare(b.code, undefined, { numeric: true }),
      ),
    [rows],
  );
  const columns: DataTableColumn<Account>[] = [
    {
      key: "code",
      header: "Code",
      value: (a) => a.code,
      sortable: true,
      width: "7rem",
    },
    { key: "name", header: "Account", value: (a) => a.name, sortable: true },
    {
      key: "type",
      header: "Type",
      value: (a) => ACCOUNT_TYPE_LABELS[a.accountType],
      sortable: true,
      width: "7rem",
    },
    ...(showBalances
      ? [
          {
            key: "debit",
            header: "Debit balance",
            numeric: true,
            width: "9.5rem",
            render: (a: Account) =>
              balanceQuery.status === "loading"
                ? "…"
                : amount(balances.get(a.id)?.debitBalance),
          },
          {
            key: "credit",
            header: "Credit balance",
            numeric: true,
            width: "9.5rem",
            render: (a: Account) =>
              balanceQuery.status === "loading"
                ? "…"
                : amount(balances.get(a.id)?.creditBalance),
          },
        ]
      : []),
    {
      key: "balance",
      header: "Normal side",
      value: (a) => NORMAL_BALANCE_LABELS[a.normalBalance],
      width: "7.5rem",
    },
    {
      key: "status",
      header: "Status",
      value: (a) => (a.isActive ? "Active" : "Inactive"),
      render: (a) => (
        <span className="badge-row">
          <ActiveBadge active={a.isActive} />
          {a.isSystemAccount ? (
            <StatusBadge tone="info">System</StatusBadge>
          ) : null}
        </span>
      ),
      width: "8rem",
    },
  ];
  const selected = rows.find((a) => a.id === context.selectedKey) ?? null;
  const settings = useQuery<AccountingSettings>(
    desktop ? () => desktop.accountingSettings.get() : null,
    `${orgKey}:control-accounts`,
  );
  const [editingControls, setEditingControls] = useState(false);
  const open = (id: string) => navigate(recordRoute("accounts", id));
  const openLedger = (id: string) =>
    navigate(
      showBalances ? recordRoute("ledger", id) : recordRoute("accounts", id),
    );
  const filtered =
    needle !== "" || context.type !== "all" || context.status !== "active";
  const activeFilters =
    (context.type !== "all" ? 1 : 0) + (context.status !== "active" ? 1 : 0);

  const controlsMissing =
    settings.status === "ready" &&
    settings.data !== null &&
    !settings.data.configured;

  return (
    <>
      {controlsMissing ? (
        <InlineNotice
          tone="warning"
          title="Choose the receivable and payable control accounts"
          actions={
            manage ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setEditingControls(true)}
              >
                Choose accounts
              </Button>
            ) : undefined
          }
        >
          Invoices and bills cannot be posted until this company says which
          accounts they are carried in.
        </InlineNotice>
      ) : null}
      <WorkList
        title="Chart of accounts"
        actions={
          manage ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setCreating(true)}
            >
              <Icon name="plus" />
              New account
            </Button>
          ) : undefined
        }
        toolbar={
          <>
            <SearchInput
              label="Search accounts"
              placeholder="Code or name"
              value={context.search}
              onChange={(search) => setContext((c) => ({ ...c, search }))}
            />
            <FilterBar
              activeCount={activeFilters}
              onClear={() =>
                setContext((c) => ({ ...c, type: "all", status: "active" }))
              }
            >
              <SelectInput
                label="Type"
                hideLabel
                value={context.type}
                onChange={(v) =>
                  setContext((c) => ({
                    ...c,
                    type: (v ?? "all") as ListContext["type"],
                  }))
                }
                options={TYPE_OPTIONS}
              />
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
              onClick={() => setEditingControls(true)}
            >
              Control accounts
            </Button>
            {showBalances ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={!selected}
                onClick={() => selected && openLedger(selected.id)}
              >
                Ledger
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              disabled={!selected}
              onClick={() => selected && open(selected.id)}
            >
              Details
            </Button>
          </>
        }
        summary={
          query.status === "ready"
            ? `${rows.length} ${rows.length === 1 ? "account" : "accounts"}${showBalances ? ` · balances at ${shortDate(period.toDate)}` : ""}${query.data?.hasMore ? " · showing the first 500" : ""}`
            : undefined
        }
      >
        {query.status === "error" ? (
          <ListError
            error={query.error}
            onRetry={query.reload}
            noun="accounts"
          />
        ) : (
          <DataTable
            label="Chart of accounts"
            columns={columns}
            rows={ordered}
            rowKey={(a) => a.id}
            selectedKey={context.selectedKey}
            onSelect={(key) => setContext((c) => ({ ...c, selectedKey: key }))}
            onActivate={openLedger}
            loading={query.status === "loading"}
            sort={context.sort}
            onSortChange={(sort) => setContext((c) => ({ ...c, sort }))}
            emptyState={
              filtered ? (
                <EmptyState
                  title="No accounts match"
                  text="Adjust the search or filters."
                  size="compact"
                />
              ) : (
                <EmptyState
                  title="No ledger accounts yet"
                  text="Create the accounts that make up this company's chart of accounts."
                  size="compact"
                  action={
                    manage ? (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => setCreating(true)}
                      >
                        New account
                      </Button>
                    ) : undefined
                  }
                />
              )
            }
          />
        )}
      </WorkList>
      <ControlAccountsEditor
        open={editingControls}
        accounts={query.data?.items ?? []}
        settings={settings.data ?? null}
        canManage={manage}
        onClose={() => setEditingControls(false)}
        onSaved={() => {
          setEditingControls(false);
          settings.reload();
        }}
      />
      {manage ? (
        <AccountEditor
          open={creating}
          accounts={query.data?.items ?? []}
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
function AccountRecord({ id }: { id: string }) {
  const desktop = useDesktop();
  const { snapshot } = useIdentity();
  const orgKey = snapshot?.activeOrganizationId ?? "none";
  const query = useQuery(
    desktop ? () => desktop.accounts.get(id) : null,
    `account:${id}`,
  );
  // The whole chart (bounded) resolves the parent and lists sub-accounts.
  const chart = useAccountsPage(orgKey, "all", "all");
  const back = () => navigate(moduleRoute("accounts"));

  if (query.status !== "ready" || !query.data)
    return (
      <div className="page">
        <RecordHeader
          title="…"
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
  const all = chart.data?.items ?? [];
  const parent = account.parentAccountId
    ? (all.find((a) => a.id === account.parentAccountId) ?? null)
    : null;
  const children = all.filter((a) => a.parentAccountId === account.id);
  const childColumns: DataTableColumn<Account>[] = [
    { key: "code", header: "Code", value: (a) => a.code, width: "8rem" },
    { key: "name", header: "Account name", value: (a) => a.name },
    {
      key: "type",
      header: "Type",
      value: (a) => ACCOUNT_TYPE_LABELS[a.accountType],
      width: "8rem",
    },
    {
      key: "status",
      header: "Status",
      value: (a) => (a.isActive ? "Active" : "Inactive"),
      render: (a) => <ActiveBadge active={a.isActive} />,
      width: "7rem",
    },
  ];

  return (
    <div className="page">
      <RecordHeader
        title={account.name}
        subtitle={`Account ${account.code} · ${ACCOUNT_TYPE_LABELS[account.accountType]}`}
        status={
          <span className="badge-row">
            <ActiveBadge active={account.isActive} />
            {account.isSystemAccount ? (
              <StatusBadge tone="info">System account</StatusBadge>
            ) : null}
          </span>
        }
        back={{ label: "Chart of accounts", onSelect: back }}
        meta={
          <>
            Account definitions are fixed once created. ·{" "}
            <a href={recordRoute("ledger", account.id)}>Open ledger</a>
          </>
        }
      />
      <div className="record-body">
        <section className="record-section" aria-labelledby="account-details">
          <h2 id="account-details" className="section-heading">
            Account definition
          </h2>
          <DetailList
            items={[
              {
                label: "Code",
                value: <span className="num">{account.code}</span>,
              },
              { label: "Name", value: account.name },
              {
                label: "Type",
                value: ACCOUNT_TYPE_LABELS[account.accountType],
              },
              { label: "Subtype", value: account.accountSubtype },
              {
                label: "Normal balance",
                value: NORMAL_BALANCE_LABELS[account.normalBalance],
              },
              {
                label: "Parent account",
                value: parent ? (
                  <a href={recordRoute("accounts", parent.id)}>
                    {accountLabel(parent)}
                  </a>
                ) : account.parentAccountId ? (
                  chart.status === "loading" ? (
                    "Loading…"
                  ) : (
                    "Not available"
                  )
                ) : null,
              },
              {
                label: "Description",
                value: account.description ? (
                  <span className="detail-list__multiline">
                    {account.description}
                  </span>
                ) : null,
              },
              {
                label: "System account",
                value: account.isSystemAccount
                  ? "Yes — protected by the accounting service"
                  : "No",
              },
              {
                label: "Status",
                value: <ActiveBadge active={account.isActive} />,
              },
            ]}
          />
        </section>
        {children.length ? (
          <section
            className="record-section"
            aria-labelledby="account-children"
          >
            <h2 id="account-children" className="section-heading">
              Sub-accounts
            </h2>
            <DataTable
              label="Sub-accounts"
              columns={childColumns}
              rows={children}
              rowKey={(a) => a.id}
              onActivate={(key) => navigate(recordRoute("accounts", key))}
            />
          </section>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The two control accounts the posting engine needs. A company chooses its own
 * accounts here; nothing is guessed from an account's code, name or type.
 */
function ControlAccountsEditor({
  open,
  accounts,
  settings,
  canManage,
  onClose,
  onSaved,
}: {
  open: boolean;
  accounts: Account[];
  settings: AccountingSettings | null;
  canManage: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const desktop = useDesktop();
  const [receivableId, setReceivableId] = useState<string | null>(null);
  const [payableId, setPayableId] = useState<string | null>(null);
  const [errors, setErrors] = useState<{
    receivable?: string;
    payable?: string;
  }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [openedWith, setOpenedWith] = useState<string | null>(null);

  // Opening the dialog shows what the company has today.
  const key = `${open}:${settings?.accountsReceivableAccountId ?? ""}:${settings?.accountsPayableAccountId ?? ""}`;
  if (open && openedWith !== key) {
    setOpenedWith(key);
    setReceivableId(settings?.accountsReceivableAccountId ?? null);
    setPayableId(settings?.accountsPayableAccountId ?? null);
    setErrors({});
    setFailure(null);
  }

  const options: EntityOption[] = accounts
    .filter((a) => a.isActive)
    .map((a) => ({
      id: a.id,
      label: `${a.code} — ${a.name}`,
      secondary: ACCOUNT_TYPE_LABELS[a.accountType],
    }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!desktop || pending) return;
    const next: typeof errors = {};
    if (!receivableId)
      next.receivable = "Choose the account customer invoices are owed to.";
    if (!payableId)
      next.payable = "Choose the account supplier bills are owed from.";
    if (receivableId && payableId && receivableId === payableId)
      next.payable = "Choose a different account from the receivable one.";
    setErrors(next);
    setFailure(null);
    if (Object.keys(next).length) return;
    setPending(true);
    const result = await desktop.accountingSettings.save({
      accountsReceivableAccountId: receivableId!,
      accountsPayableAccountId: payableId!,
    });
    setPending(false);
    if (result.ok) return onSaved();
    setFailure(describeMasterDataError(result.error));
  };

  return (
    <Dialog
      open={open}
      onClose={pending ? () => undefined : onClose}
      title="Control accounts"
      size="md"
      closeOnEscape={!pending}
      dismissible
    >
      <form className="dialog-form" onSubmit={submit} noValidate>
        <FormSection
          title="Where invoices and bills are carried"
          description="Customer invoices are owed to the receivable account; supplier bills are owed from the payable account. The accounting service posts to whichever accounts this company chooses here."
        >
          <FormRow columns={2}>
            <EntityPicker
              label="Receivable control account"
              value={receivableId}
              options={options}
              onChange={(id) => {
                setReceivableId(id);
                setErrors((e) => ({ ...e, receivable: undefined }));
              }}
              placeholder="Code or name"
              required
              disabled={!canManage || pending}
              error={errors.receivable ?? null}
              emptyState="No matching account"
            />
            <EntityPicker
              label="Payable control account"
              value={payableId}
              options={options}
              onChange={(id) => {
                setPayableId(id);
                setErrors((e) => ({ ...e, payable: undefined }));
              }}
              placeholder="Code or name"
              required
              disabled={!canManage || pending}
              error={errors.payable ?? null}
              emptyState="No matching account"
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
          <Button
            type="submit"
            variant="primary"
            disabled={pending || !canManage}
          >
            {pending ? "Saving…" : "Save control accounts"}
          </Button>
        </FormActions>
      </form>
    </Dialog>
  );
}

// ---- Create ---------------------------------------------------------------
/** Standard double-entry convention offered as a default the user can change. */
const suggestedBalance = (type: AccountType): NormalBalance =>
  type === "asset" || type === "expense" ? "debit" : "credit";

type Field = "code" | "name" | "accountType" | "normalBalance";

function AccountEditor({
  open,
  accounts,
  onClose,
  onCreated,
}: {
  open: boolean;
  accounts: readonly Account[];
  onClose: () => void;
  onCreated: (account: Account) => void;
}) {
  const desktop = useDesktop();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [accountType, setAccountType] = useState<AccountType | null>(null);
  const [normalBalance, setNormalBalance] = useState<NormalBalance | null>(
    null,
  );
  const [subtype, setSubtype] = useState("");
  const [parentId, setParentId] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const codeRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setCode("");
    setName("");
    setAccountType(null);
    setNormalBalance(null);
    setSubtype("");
    setParentId(null);
    setDescription("");
    setErrors({});
    setFailure(null);
  }, [open]);

  const parentOptions: EntityOption[] = accounts
    .filter((a) => a.isActive)
    .map((a) => ({
      id: a.id,
      label: accountLabel(a),
      secondary: ACCOUNT_TYPE_LABELS[a.accountType],
    }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current || !desktop) return;
    const next: Partial<Record<Field, string>> = {};
    if (code.trim() === "") next.code = "Enter an account code.";
    if (name.trim() === "") next.name = "Enter an account name.";
    if (!accountType) next.accountType = "Choose the account type.";
    if (!normalBalance) next.normalBalance = "Choose the normal balance.";
    setErrors(next);
    setFailure(null);
    if (next.code) return codeRef.current?.focus();
    if (next.name) return nameRef.current?.focus();
    if (next.accountType || next.normalBalance) return;
    inFlight.current = true;
    setPending(true);
    const result = await desktop.accounts.create({
      code: code.trim(),
      name: name.trim(),
      accountType: accountType!,
      normalBalance: normalBalance!,
      accountSubtype: subtype.trim() || null,
      parentAccountId: parentId,
      description: description.trim() || null,
    });
    inFlight.current = false;
    setPending(false);
    if (result.ok) return onCreated(result.data);
    const error: ApiError = result.error;
    if (error.code === "ACCOUNT_CODE_EXISTS") {
      setErrors({ code: describeMasterDataError(error) });
      codeRef.current?.focus();
    } else setFailure(describeMasterDataError(error));
  };

  return (
    <Dialog
      open={open}
      onClose={pending ? () => undefined : onClose}
      title="New account"
      size="md"
      closeOnEscape={!pending}
      dismissible
    >
      <form className="dialog-form" onSubmit={submit} noValidate>
        <FormSection title="Account">
          <FormRow columns={2}>
            <TextInput
              label="Account code"
              value={code}
              onChange={(v) => {
                setCode(v);
                setErrors((e) => ({ ...e, code: undefined }));
              }}
              required
              maxLength={50}
              error={errors.code}
              inputRef={codeRef}
              disabled={pending}
            />
            <TextInput
              label="Account name"
              value={name}
              onChange={(v) => {
                setName(v);
                setErrors((e) => ({ ...e, name: undefined }));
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
              label="Type"
              value={accountType}
              onChange={(v) => {
                const type = (v as AccountType | null) ?? null;
                setAccountType(type);
                if (type) setNormalBalance(suggestedBalance(type));
                setErrors((e) => ({ ...e, accountType: undefined }));
              }}
              options={ACCOUNT_TYPES.map((t) => ({
                value: t,
                label: ACCOUNT_TYPE_LABELS[t]!,
              }))}
              placeholder="Choose a type"
              required
              error={errors.accountType}
              disabled={pending}
            />
            <SelectInput
              label="Normal balance"
              value={normalBalance}
              onChange={(v) => {
                setNormalBalance((v as NormalBalance | null) ?? null);
                setErrors((e) => ({ ...e, normalBalance: undefined }));
              }}
              options={[
                { value: "debit", label: "Debit" },
                { value: "credit", label: "Credit" },
              ]}
              placeholder="Choose"
              required
              help="Suggested from the type; change it if this account is a contra account."
              error={errors.normalBalance}
              disabled={pending}
            />
          </FormRow>
        </FormSection>
        <FormSection
          title="Classification"
          description="Optional detail that helps this company's reporting."
        >
          <FormRow columns={2}>
            <TextInput
              label="Subtype"
              value={subtype}
              onChange={setSubtype}
              maxLength={100}
              disabled={pending}
              help="Optional free text used by this company."
            />
            <EntityPicker
              label="Parent account"
              value={parentId}
              options={parentOptions}
              onChange={setParentId}
              placeholder="Optional"
              disabled={pending}
              emptyState="No matching accounts"
            />
          </FormRow>
          <FormRow columns={1}>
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
            {pending ? "Creating…" : "Create account"}
          </Button>
        </FormActions>
      </form>
    </Dialog>
  );
}
