import { isVersionConflict } from "./version-conflict";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Result } from "../../shared/ipc.types";
import type { Customer, Page, Supplier } from "../../shared/master-data.types";
import { useIdentity } from "../app/identity";
import {
  moduleRoute,
  navigate,
  recordRoute,
  type RouteId,
} from "../app/router";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { InlineNotice } from "../components/InlineNotice";
import { ConfirmationDialog } from "../ui/ConfirmationDialog";
import {
  DataTable,
  type DataTableColumn,
  type SortState,
} from "../ui/DataTable";
import { FilterBar } from "../ui/FilterBar";
import { RecordHeader } from "../ui/RecordHeader";
import { RecordToolbar } from "../ui/RecordToolbar";
import { SearchInput } from "../ui/SearchInput";
import { SelectInput } from "../ui/SelectInput";
import { WorkList } from "../ui/WorkList";
import {
  ActiveBadge,
  DetailList,
  ListError,
  ListFooter,
  RecordStatus,
} from "./components";
import { describeMasterDataError } from "./errors";
import {
  useDebounced,
  useDesktop,
  useQuery,
  useRememberedState,
} from "./hooks";
import { PartyEditor, type PartyValues } from "./PartyEditor";
import { PartyStatement } from "../reports/Reports";
import { useWorkingPeriod } from "../app/working-period";
import { money, shortDate, sum } from "../books/format";
import { Money } from "../books/components";

/** A customer or supplier row viewed through a common shape. */
export interface PartyRow {
  id: string;
  code: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  taxIdentificationNumber: string | null;
  currencyCode: string;
  isActive: boolean;
  /** Save counter; see Customer.version. */
  version?: number;
}

export interface PartyConfig {
  noun: "customer" | "supplier";
  plural: "customers" | "suppliers";
  route: RouteId;
  addressLabel: string;
  viewPermission: string;
  managePermission: string;
  api: (desktop: NonNullable<ReturnType<typeof useDesktop>>) => {
    list: (query: {
      search?: string;
      isActive?: boolean;
      limit: number;
      offset: number;
    }) => Promise<Result<Page<PartyRow>>>;
    get: (id: string) => Promise<Result<PartyRow>>;
    create: (values: PartyValues) => Promise<Result<PartyRow>>;
    update: (
      id: string,
      values: Partial<PartyValues> & { isActive?: boolean; version?: number },
    ) => Promise<Result<PartyRow>>;
  };
}

const PAGE = 100;

interface ListContext {
  search: string;
  activeFilter: "active" | "inactive" | "all";
  sort: SortState | null;
  selectedKey: string | null;
}

const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "all", label: "All" },
];

export const toCustomerRow = (c: Customer): PartyRow => ({
  id: c.id,
  code: c.customerCode,
  name: c.name,
  email: c.email,
  phone: c.phone,
  address: c.billingAddress,
  taxIdentificationNumber: c.taxIdentificationNumber,
  currencyCode: c.currencyCode,
  isActive: c.isActive,
  ...(c.version !== undefined ? { version: c.version } : {}),
});

export const toSupplierRow = (s: Supplier): PartyRow => ({
  id: s.id,
  code: s.supplierCode,
  name: s.name,
  email: s.email,
  phone: s.phone,
  address: s.address,
  taxIdentificationNumber: s.taxIdentificationNumber,
  currencyCode: s.currencyCode,
  isActive: s.isActive,
  ...(s.version !== undefined ? { version: s.version } : {}),
});

const mapPage = <T,>(
  result: Result<Page<T>>,
  map: (row: T) => PartyRow,
): Result<Page<PartyRow>> =>
  result.ok
    ? { ok: true, data: { ...result.data, items: result.data.items.map(map) } }
    : result;
const mapOne = <T,>(
  result: Result<T>,
  map: (row: T) => PartyRow,
): Result<PartyRow> =>
  result.ok ? { ok: true, data: map(result.data) } : result;
export { mapPage, mapOne };

export function PartyWorkspace({
  config,
  recordId,
  create = false,
}: {
  config: PartyConfig;
  recordId?: string;
  create?: boolean;
}) {
  return recordId ? (
    <PartyRecord config={config} id={recordId} />
  ) : (
    <PartyList config={config} createRequested={create} />
  );
}

// ---- Work list ------------------------------------------------------------
function PartyList({
  config,
  createRequested,
}: {
  config: PartyConfig;
  createRequested: boolean;
}) {
  const desktop = useDesktop();
  const { can, snapshot } = useIdentity();
  const orgKey = `${snapshot?.activeOrganizationId ?? "none"}:${config.plural}`;
  const [context, setContext] = useRememberedState<ListContext>(orgKey, {
    search: "",
    activeFilter: "active",
    sort: null,
    selectedKey: null,
  });
  // Rows beyond the first page, appended by "Load more"; reset when the query changes.
  const [paging, setPaging] = useState<{
    extra: PartyRow[];
    hasMore: boolean | null;
  }>({ extra: [], hasMore: null });
  const [loadingMore, setLoadingMore] = useState(false);
  const [creating, setCreating] = useState(createRequested);
  const search = useDebounced(context.search.trim(), 250);
  const isActive =
    context.activeFilter === "all"
      ? undefined
      : context.activeFilter === "active";
  const api = useMemo(
    () => (desktop ? config.api(desktop) : null),
    [desktop, config],
  );
  const manage = can(config.managePermission);

  useEffect(() => {
    if (createRequested && manage) setCreating(true);
  }, [createRequested, manage]);

  const query = useQuery(
    api
      ? () =>
          api.list({
            ...(search ? { search } : {}),
            ...(isActive !== undefined ? { isActive } : {}),
            limit: PAGE,
            offset: 0,
          })
      : null,
    `${orgKey}:${search}:${String(isActive)}`,
  );
  const rows = useMemo(
    () => [...(query.data?.items ?? []), ...paging.extra],
    [query.data, paging.extra],
  );
  const hasMore = paging.hasMore ?? query.data?.hasMore ?? false;

  const loadMore = async () => {
    if (!api || loadingMore) return;
    setLoadingMore(true);
    const nextOffset = rows.length;
    const result = await api.list({
      ...(search ? { search } : {}),
      ...(isActive !== undefined ? { isActive } : {}),
      limit: PAGE,
      offset: nextOffset,
    });
    setLoadingMore(false);
    if (result.ok)
      setPaging((current) => ({
        extra: [...current.extra, ...result.data.items],
        hasMore: result.data.hasMore,
      }));
  };

  const resetPaging = useCallback(
    () => setPaging({ extra: [], hasMore: null }),
    [],
  );

  const open = (id: string) => navigate(recordRoute(config.route, id));
  const selected = rows.find((row) => row.id === context.selectedKey) ?? null;

  const columns: DataTableColumn<PartyRow>[] = [
    { key: "name", header: "Name", value: (r) => r.name, sortable: true },
    {
      key: "code",
      header: "Code",
      value: (r) => r.code,
      sortable: true,
      width: "9rem",
    },
    {
      key: "email",
      header: "Email",
      value: (r) => r.email ?? "",
      width: "16rem",
    },
    {
      key: "phone",
      header: "Phone",
      value: (r) => r.phone ?? "",
      width: "10rem",
    },
    {
      key: "status",
      header: "Status",
      value: (r) => (r.isActive ? "Active" : "Inactive"),
      render: (r) => <ActiveBadge active={r.isActive} />,
      width: "7rem",
    },
  ];

  const empty = query.status === "ready" && rows.length === 0;
  const filtered = search !== "" || context.activeFilter !== "active";

  return (
    <>
      <WorkList
        title={config.plural === "customers" ? "Customers" : "Suppliers"}
        actions={
          manage ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setCreating(true)}
            >
              <Icon name="plus" />
              New {config.noun}
            </Button>
          ) : undefined
        }
        toolbar={
          <>
            <SearchInput
              label={`Search ${config.plural}`}
              placeholder="Name, code or email"
              value={context.search}
              onChange={(value) => {
                resetPaging();
                setContext((current) => ({ ...current, search: value }));
              }}
            />
            <FilterBar
              activeCount={context.activeFilter === "active" ? 0 : 1}
              onClear={() => {
                resetPaging();
                setContext((current) => ({
                  ...current,
                  activeFilter: "active",
                }));
              }}
            >
              <SelectInput
                label="Status"
                hideLabel
                value={context.activeFilter}
                onChange={(value) => {
                  resetPaging();
                  setContext((current) => ({
                    ...current,
                    activeFilter: (value ??
                      "active") as ListContext["activeFilter"],
                  }));
                }}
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
            ? `${rows.length} ${rows.length === 1 ? config.noun : config.plural}${hasMore ? " · more available" : ""}`
            : undefined
        }
      >
        {query.status === "error" ? (
          <ListError
            error={query.error}
            onRetry={query.reload}
            noun={config.plural}
          />
        ) : (
          <>
            <DataTable
              label={config.plural === "customers" ? "Customers" : "Suppliers"}
              columns={columns}
              rows={rows}
              rowKey={(row) => row.id}
              selectedKey={context.selectedKey}
              onSelect={(key) =>
                setContext((current) => ({ ...current, selectedKey: key }))
              }
              onActivate={(key) => open(key)}
              loading={query.status === "loading"}
              sort={context.sort}
              onSortChange={(sort) =>
                setContext((current) => ({ ...current, sort }))
              }
              emptyState={
                filtered ? (
                  <EmptyState
                    title={`No ${config.plural} match`}
                    text="Adjust the search or status filter."
                    size="compact"
                  />
                ) : (
                  <EmptyState
                    title={`No ${config.plural} yet`}
                    text={`Create your first ${config.noun} to begin building your ${config.noun} records.`}
                    size="compact"
                    action={
                      manage ? (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => setCreating(true)}
                        >
                          New {config.noun}
                        </Button>
                      ) : undefined
                    }
                  />
                )
              }
            />
            {!empty && query.status === "ready" ? (
              <ListFooter
                shown={rows.length}
                hasMore={hasMore}
                loading={loadingMore}
                onLoadMore={loadMore}
                noun={rows.length === 1 ? config.noun : config.plural}
              />
            ) : null}
          </>
        )}
      </WorkList>
      {manage && api ? (
        <PartyEditor
          noun={config.noun}
          addressLabel={config.addressLabel}
          mode="create"
          open={creating}
          onClose={() => {
            setCreating(false);
            if (createRequested) navigate(moduleRoute(config.route));
          }}
          onSubmit={async (values) => {
            const result = await api.create(values);
            if (result.ok) {
              setCreating(false);
              setContext((current) => ({
                ...current,
                selectedKey: result.data.id,
              }));
              open(result.data.id);
            }
            return result;
          }}
        />
      ) : null}
    </>
  );
}

// ---- Record workspace -----------------------------------------------------
function PartyRecord({ config, id }: { config: PartyConfig; id: string }) {
  const desktop = useDesktop();
  const { can } = useIdentity();
  const api = useMemo(
    () => (desktop ? config.api(desktop) : null),
    [desktop, config],
  );
  const query = useQuery(
    api ? () => api.get(id) : null,
    `${config.plural}:${id}`,
  );
  const [editing, setEditing] = useState(false);
  const [confirmStatus, setConfirmStatus] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const manage = can(config.managePermission);
  const back = () => navigate(moduleRoute(config.route));

  if (query.status !== "ready" || !query.data)
    return (
      <div className="page">
        <RecordHeader
          title={query.data?.name ?? "…"}
          back={{ label: capitalize(config.plural), onSelect: back }}
        />
        <RecordStatus
          status={query.status === "error" ? "error" : "loading"}
          error={query.error}
          noun={config.noun}
          onRetry={query.reload}
          onBack={back}
        />
      </div>
    );

  const record = query.data;
  const changeStatus = async () => {
    if (!api) return;
    setBusy(true);
    const result = await api.update(record.id, {
      isActive: !record.isActive,
      version: record.version,
    });
    setBusy(false);
    setConfirmStatus(false);
    if (result.ok) query.reload();
    else if (isVersionConflict(result.error)) {
      setNotice(
        `Someone else changed this ${config.noun} just now. Their changes are shown below; check them and try again.`,
      );
      query.refresh();
    } else setNotice(describeMasterDataError(result.error));
  };

  return (
    <div className="page">
      <RecordHeader
        title={record.name}
        subtitle={`${capitalize(config.noun)} code ${record.code}`}
        status={<ActiveBadge active={record.isActive} />}
        back={{ label: capitalize(config.plural), onSelect: back }}
        meta={manage ? undefined : "Read-only"}
        actions={
          manage ? (
            <RecordToolbar
              primary={{
                id: "edit",
                label: "Edit",
                onSelect: () => setEditing(true),
                disabled: busy,
              }}
              secondary={[
                {
                  id: "status",
                  label: record.isActive ? "Deactivate" : "Reactivate",
                  onSelect: () => setConfirmStatus(true),
                  disabled: busy,
                },
              ]}
            />
          ) : undefined
        }
      />
      <div className="record-body">
        {notice ? (
          <InlineNotice
            tone="danger"
            title={notice}
            actions={
              <Button variant="ghost" size="sm" onClick={() => setNotice(null)}>
                Dismiss
              </Button>
            }
          />
        ) : null}
        <section
          className="record-section"
          aria-labelledby={`${config.noun}-details`}
        >
          <h2 id={`${config.noun}-details`} className="section-heading">
            {capitalize(config.noun)} details
          </h2>
          <DetailList
            items={[
              {
                label: "Code",
                value: <span className="num">{record.code}</span>,
              },
              { label: "Name", value: record.name },
              { label: "Email", value: record.email },
              { label: "Phone", value: record.phone },
              {
                label: config.addressLabel,
                value: record.address ? (
                  <span className="detail-list__multiline">
                    {record.address}
                  </span>
                ) : null,
              },
              {
                label: "Tax identification number",
                value: record.taxIdentificationNumber,
              },
              { label: "Currency", value: record.currencyCode },
              {
                label: "Status",
                value: <ActiveBadge active={record.isActive} />,
              },
            ]}
          />
        </section>
        <OpenDocuments config={config} partyId={record.id} />
        {can("reports.view") ? (
          <StatementSection config={config} partyId={record.id} />
        ) : null}
      </div>
      {manage && api ? (
        <>
          <PartyEditor
            noun={config.noun}
            addressLabel={config.addressLabel}
            mode="edit"
            open={editing}
            initial={{
              code: record.code,
              name: record.name,
              email: record.email ?? "",
              phone: record.phone ?? "",
              address: record.address ?? "",
              taxIdentificationNumber: record.taxIdentificationNumber ?? "",
            }}
            version={record.version}
            onRefresh={query.refresh}
            onClose={() => setEditing(false)}
            onSubmit={async (values, version) => {
              const result = await api.update(record.id, { ...values, version });
              if (result.ok) {
                setEditing(false);
                query.reload();
              }
              return result;
            }}
          />
          <ConfirmationDialog
            open={confirmStatus}
            title={
              record.isActive
                ? `Deactivate ${record.name}?`
                : `Reactivate ${record.name}?`
            }
            description={
              record.isActive
                ? `Inactive ${config.plural} are hidden from the default list and cannot be chosen in future workflows. Nothing is deleted.`
                : `The ${config.noun} becomes available again.`
            }
            confirmLabel={record.isActive ? "Deactivate" : "Reactivate"}
            busy={busy}
            onConfirm={changeStatus}
            onCancel={() => setConfirmStatus(false)}
          />
        </>
      ) : null}
    </div>
  );
}

const capitalize = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1);

/** What this party still owes us, or we still owe them: posted documents with a balance due. */
function OpenDocuments({
  config,
  partyId,
}: {
  config: PartyConfig;
  partyId: string;
}) {
  const desktop = useDesktop();
  const { can } = useIdentity();
  const kind = config.noun === "customer" ? "invoice" : "bill";
  const allowed = can(kind === "invoice" ? "invoices.view" : "bills.view");
  const query = useQuery(
    desktop && allowed
      ? () => desktop.ledger.documents.open({ kind, partyId })
      : null,
    `open:${kind}:${partyId}`,
  );
  if (!allowed) return null;
  const rows = query.data ?? [];
  const route = kind === "invoice" ? "sales" : "purchases";
  return (
    <section className="record-section" aria-labelledby={`${config.noun}-open`}>
      <h2 id={`${config.noun}-open`} className="section-heading">
        Open {kind === "invoice" ? "invoices" : "bills"} · outstanding{" "}
        <Money value={sum(rows.map((d) => d.balanceDue))} strong />
      </h2>
      <DataTable
        label={`Open ${kind}s`}
        rows={rows}
        rowKey={(d) => d.id}
        loading={query.status === "loading"}
        onActivate={(id) => navigate(recordRoute(route, id))}
        emptyState={<EmptyState title="Nothing outstanding" size="compact" />}
        columns={[
          {
            key: "number",
            header: "Number",
            value: (d) => d.number,
            width: "8rem",
          },
          {
            key: "reference",
            header: "Reference",
            value: (d) => d.reference ?? "",
          },
          {
            key: "date",
            header: "Date",
            render: (d) => shortDate(d.documentDate),
            width: "8rem",
          },
          {
            key: "due",
            header: "Due",
            render: (d) => shortDate(d.dueDate),
            width: "8rem",
          },
          {
            key: "total",
            header: "Total",
            numeric: true,
            render: (d) => money(d.total),
            width: "9rem",
          },
          {
            key: "paid",
            header: "Paid",
            numeric: true,
            render: (d) => money(d.amountPaid),
            width: "9rem",
          },
          {
            key: "balance",
            header: "Balance due",
            numeric: true,
            render: (d) => money(d.balanceDue),
            width: "9rem",
          },
        ]}
      />
    </section>
  );
}

function StatementSection({
  config,
  partyId,
}: {
  config: PartyConfig;
  partyId: string;
}) {
  const period = useWorkingPeriod();
  return (
    <section
      className="record-section"
      aria-labelledby={`${config.noun}-statement`}
    >
      <h2 id={`${config.noun}-statement`} className="section-heading">
        Statement · {shortDate(period.fromDate)} to {shortDate(period.toDate)}
      </h2>
      <PartyStatement kind={config.noun} partyId={partyId} />
    </section>
  );
}
