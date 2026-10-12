import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  PERIOD_STATUSES,
  type AccountingPeriod,
  type PeriodStatus,
} from "../../shared/master-data.types";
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
import { DateInput, formatDateDisplay } from "../ui/DateInput";
import { Dialog } from "../ui/Dialog";
import { FilterBar } from "../ui/FilterBar";
import { RecordHeader } from "../ui/RecordHeader";
import { SearchInput } from "../ui/SearchInput";
import { SelectInput } from "../ui/SelectInput";
import { TextInput } from "../ui/TextInput";
import { WorkList } from "../ui/WorkList";
import { FormActions, FormRow, FormSection } from "../ui/form/FormLayout";
import {
  DetailList,
  ListError,
  PeriodStatusBadge,
  RecordStatus,
} from "../master-data/components";
import { describeMasterDataError } from "../master-data/errors";
import { useDesktop, useQuery, useRememberedState } from "../master-data/hooks";

interface ListContext {
  search: string;
  status: PeriodStatus | "all";
  sort: SortState | null;
  selectedKey: string | null;
}

const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  ...PERIOD_STATUSES.map((s) => ({
    value: s,
    label: s.charAt(0).toUpperCase() + s.slice(1),
  })),
];

export function PeriodsWorkspace({ recordId }: { recordId?: string }) {
  return recordId ? <PeriodRecord id={recordId} /> : <PeriodsList />;
}

// ---- Work list (chronological, newest first as the API orders it) ----------
function PeriodsList() {
  const desktop = useDesktop();
  const { can, snapshot } = useIdentity();
  const orgKey = snapshot?.activeOrganizationId ?? "none";
  const [context, setContext] = useRememberedState<ListContext>(
    `${orgKey}:periods`,
    { search: "", status: "all", sort: null, selectedKey: null },
  );
  const [creating, setCreating] = useState(false);
  const manage = can("periods.manage");
  const query = useQuery(
    desktop
      ? () =>
          desktop.periods.list({
            limit: 200,
            ...(context.status !== "all" ? { status: context.status } : {}),
          })
      : null,
    `${orgKey}:periods:${context.status}`,
  );
  const needle = context.search.trim().toLowerCase();
  const rows = useMemo(
    () =>
      (query.data?.items ?? []).filter(
        (p) => needle === "" || p.name.toLowerCase().includes(needle),
      ),
    [query.data, needle],
  );
  const columns: DataTableColumn<AccountingPeriod>[] = [
    { key: "name", header: "Period", value: (p) => p.name, sortable: true },
    {
      key: "start",
      header: "Start",
      value: (p) => p.startDate,
      render: (p) => formatDateDisplay(p.startDate),
      sortable: true,
      width: "9rem",
    },
    {
      key: "end",
      header: "End",
      value: (p) => p.endDate,
      render: (p) => formatDateDisplay(p.endDate),
      sortable: true,
      width: "9rem",
    },
    {
      key: "status",
      header: "Status",
      value: (p) => p.status,
      render: (p) => <PeriodStatusBadge status={p.status} />,
      sortable: true,
      width: "7rem",
    },
  ];
  const selected = rows.find((p) => p.id === context.selectedKey) ?? null;
  const open = (id: string) => navigate(recordRoute("periods", id));
  const filtered = needle !== "" || context.status !== "all";

  return (
    <>
      <WorkList
        title="Accounting periods"
        actions={
          manage ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setCreating(true)}
            >
              <Icon name="plus" />
              New period
            </Button>
          ) : undefined
        }
        toolbar={
          <>
            <SearchInput
              label="Search periods"
              placeholder="Period name"
              value={context.search}
              onChange={(search) => setContext((c) => ({ ...c, search }))}
            />
            <FilterBar
              activeCount={context.status !== "all" ? 1 : 0}
              onClear={() => setContext((c) => ({ ...c, status: "all" }))}
            >
              <SelectInput
                label="Status"
                hideLabel
                value={context.status}
                onChange={(v) =>
                  setContext((c) => ({
                    ...c,
                    status: (v ?? "all") as ListContext["status"],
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
            ? `${rows.length} ${rows.length === 1 ? "period" : "periods"} · newest first${query.data?.hasMore ? " · showing the first 200" : ""}`
            : undefined
        }
      >
        {query.status === "error" ? (
          <ListError
            error={query.error}
            onRetry={query.reload}
            noun="accounting periods"
          />
        ) : (
          <DataTable
            label="Accounting periods"
            columns={columns}
            rows={rows}
            rowKey={(p) => p.id}
            selectedKey={context.selectedKey}
            onSelect={(key) => setContext((c) => ({ ...c, selectedKey: key }))}
            onActivate={open}
            loading={query.status === "loading"}
            sort={context.sort}
            onSortChange={(sort) => setContext((c) => ({ ...c, sort }))}
            emptyState={
              filtered ? (
                <EmptyState
                  title="No periods match"
                  text="Adjust the search or status filter."
                  size="compact"
                />
              ) : (
                <EmptyState
                  title="No accounting periods yet"
                  text="Define the periods that make up this company's accounting calendar."
                  size="compact"
                  action={
                    manage ? (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => setCreating(true)}
                      >
                        New period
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
        <PeriodEditor
          open={creating}
          onClose={() => setCreating(false)}
          onCreated={(period) => {
            setCreating(false);
            setContext((c) => ({ ...c, selectedKey: period.id }));
            open(period.id);
          }}
        />
      ) : null}
    </>
  );
}

// ---- Record ---------------------------------------------------------------
function PeriodRecord({ id }: { id: string }) {
  const desktop = useDesktop();
  const query = useQuery(
    desktop ? () => desktop.periods.get(id) : null,
    `period:${id}`,
  );
  const back = () => navigate(moduleRoute("periods"));
  if (query.status !== "ready" || !query.data)
    return (
      <div className="page">
        <RecordHeader
          title="…"
          back={{ label: "Accounting periods", onSelect: back }}
        />
        <RecordStatus
          status={query.status === "error" ? "error" : "loading"}
          error={query.error}
          noun="accounting period"
          onRetry={query.reload}
          onBack={back}
        />
      </div>
    );
  const period = query.data;
  return (
    <div className="page">
      <RecordHeader
        title={period.name}
        subtitle={`${formatDateDisplay(period.startDate)} – ${formatDateDisplay(period.endDate)}`}
        status={<PeriodStatusBadge status={period.status} />}
        back={{ label: "Accounting periods", onSelect: back }}
        meta="Period status is managed by the period-close process, which is not part of this workspace."
      />
      <div className="record-body">
        <section className="record-section" aria-labelledby="period-details">
          <h2 id="period-details" className="section-heading">
            Period details
          </h2>
          <DetailList
            items={[
              { label: "Period", value: period.name },
              {
                label: "Start date",
                value: formatDateDisplay(period.startDate),
              },
              { label: "End date", value: formatDateDisplay(period.endDate) },
              {
                label: "Status",
                value: <PeriodStatusBadge status={period.status} />,
              },
            ]}
          />
        </section>
      </div>
    </div>
  );
}

// ---- Create ---------------------------------------------------------------
function PeriodEditor({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (period: AccountingPeriod) => void;
}) {
  const desktop = useDesktop();
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [errors, setErrors] = useState<{
    name?: string;
    startDate?: string;
    endDate?: string;
  }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const startRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setName("");
    setStartDate("");
    setEndDate("");
    setErrors({});
    setFailure(null);
  }, [open]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current || !desktop) return;
    const next: typeof errors = {};
    if (name.trim() === "") next.name = "Enter a period name.";
    if (!startDate) next.startDate = "Choose the start date.";
    if (!endDate) next.endDate = "Choose the end date.";
    else if (startDate && endDate < startDate)
      next.endDate = "End date must be on or after the start date.";
    setErrors(next);
    setFailure(null);
    if (next.name) return nameRef.current?.focus();
    if (next.startDate) return startRef.current?.focus();
    if (next.endDate) return endRef.current?.focus();
    inFlight.current = true;
    setPending(true);
    const result = await desktop.periods.create({
      name: name.trim(),
      startDate,
      endDate,
    });
    inFlight.current = false;
    setPending(false);
    if (result.ok) return onCreated(result.data);
    if (result.error.code === "ACCOUNTING_PERIOD_NAME_EXISTS") {
      setErrors({ name: describeMasterDataError(result.error) });
      nameRef.current?.focus();
    } else setFailure(describeMasterDataError(result.error));
  };

  return (
    <Dialog
      open={open}
      onClose={pending ? () => undefined : onClose}
      title="New accounting period"
      size="md"
      closeOnEscape={!pending}
      dismissible
    >
      <form className="dialog-form" onSubmit={submit} noValidate>
        <FormSection title="Period">
          <FormRow columns={1}>
            <TextInput
              label="Period name"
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
              help="For example a month or a quarter, as this company names its periods."
            />
          </FormRow>
          <FormRow columns={2}>
            <DateInput
              label="Start date"
              value={startDate}
              onChange={(v) => {
                setStartDate(v);
                setErrors((e) => ({ ...e, startDate: undefined }));
              }}
              required
              error={errors.startDate}
              inputRef={startRef}
              disabled={pending}
            />
            <DateInput
              label="End date"
              value={endDate}
              onChange={(v) => {
                setEndDate(v);
                setErrors((e) => ({ ...e, endDate: undefined }));
              }}
              required
              error={errors.endDate}
              inputRef={endRef}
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
            {pending ? "Creating…" : "Create period"}
          </Button>
        </FormActions>
      </form>
    </Dialog>
  );
}
