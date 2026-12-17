import {
  isVersionConflict,
  useEditSnapshot,
  VersionConflictNotice,
} from "../master-data/version-conflict";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type {
  ParsedProductServiceImport,
  ProductService,
  ProductServiceImportResult,
  ProductServiceImportRow,
  ProductServiceType,
} from "../../shared/product-service.types";
import { PRODUCT_SERVICE_IMPORT_COLUMNS } from "../../shared/product-service.types";
import { useIdentity } from "../app/identity";
import { moduleRoute, navigate, recordRoute } from "../app/router";
import { money, trimMoney } from "../books/format";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { InlineNotice } from "../components/InlineNotice";
import { StatusBadge } from "../components/StatusBadge";
import {
  ActiveBadge,
  DetailList,
  ListError,
  RecordStatus,
} from "../master-data/components";
import { describeMasterDataError } from "../master-data/errors";
import {
  useDebounced,
  useDesktop,
  useQuery,
  useRememberedState,
} from "../master-data/hooks";
import {
  DataTable,
  type DataTableColumn,
  type SortState,
} from "../ui/DataTable";
import { ConfirmationDialog } from "../ui/ConfirmationDialog";
import { Dialog } from "../ui/Dialog";
import { FilterBar } from "../ui/FilterBar";
import { RecordHeader } from "../ui/RecordHeader";
import { RecordToolbar } from "../ui/RecordToolbar";
import { SearchInput } from "../ui/SearchInput";
import { SelectInput } from "../ui/SelectInput";
import { Tabs } from "../ui/Tabs";
import { TextArea } from "../ui/TextArea";
import { TextInput } from "../ui/TextInput";
import { WorkList } from "../ui/WorkList";
import { FormActions, FormRow, FormSection } from "../ui/form/FormLayout";

const PAGE_SIZE = 50;
const PRICE = /^\d{1,16}(?:\.\d{1,4})?$/;
const TYPE_OPTIONS = [
  { value: "product", label: "Product" },
  { value: "service", label: "Service" },
];
const STATUS_OPTIONS = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
  { value: "all", label: "All statuses" },
];
const TYPE_TABS = [
  { id: "all", label: "All" },
  { id: "product", label: "Products" },
  { id: "service", label: "Services" },
];

const typeLabel = (type: ProductServiceType) =>
  type === "product" ? "Product" : "Service";

interface ListContext {
  search: string;
  type: ProductServiceType | "all";
  status: "active" | "inactive" | "all";
  sort: SortState | null;
  selectedKey: string | null;
  offset: number;
}

export function ProductsServicesWorkspace({
  recordId,
  create = false,
}: {
  recordId?: string;
  create?: boolean;
}) {
  return recordId ? (
    <ProductServiceRecord id={recordId} />
  ) : (
    <ProductServicesList createRequested={create} />
  );
}

function ProductServicesList({
  createRequested,
}: {
  createRequested: boolean;
}) {
  const desktop = useDesktop();
  const { can, snapshot } = useIdentity();
  const orgKey = snapshot?.activeOrganizationId ?? "none";
  const [context, setContext] = useRememberedState<ListContext>(
    `${orgKey}:products-services`,
    {
      search: "",
      type: "all",
      status: "active",
      sort: { key: "name", direction: "asc" },
      selectedKey: null,
      offset: 0,
    },
  );
  const [creating, setCreating] = useState(createRequested);
  const [importing, setImporting] = useState(false);
  const search = useDebounced(context.search.trim());
  const manage = can("products_services.manage");
  useEffect(() => {
    if (createRequested && manage) setCreating(true);
  }, [createRequested, manage]);
  const query = useQuery(
    desktop
      ? () =>
          desktop.productServices.list({
            limit: PAGE_SIZE,
            offset: context.offset,
            ...(search ? { search } : {}),
            ...(context.type !== "all" ? { type: context.type } : {}),
            ...(context.status !== "all"
              ? { isActive: context.status === "active" }
              : {}),
          })
      : null,
    `${orgKey}:${search}:${context.type}:${context.status}:${context.offset}`,
  );
  const rows = query.data?.items ?? [];
  const selected = rows.find((item) => item.id === context.selectedKey) ?? null;
  const open = (id: string) => navigate(recordRoute("products-services", id));
  const resetPage = (changes: Partial<ListContext>) =>
    setContext((current) => ({
      ...current,
      ...changes,
      offset: 0,
      selectedKey: null,
    }));
  const filtered =
    !!search || context.type !== "all" || context.status !== "active";
  const start = rows.length ? context.offset + 1 : 0;
  const end = context.offset + rows.length;

  const columns: DataTableColumn<ProductService>[] = [
    {
      key: "name",
      header: "Product / Service",
      value: (item) => item.name,
      render: (item) => (
        <span className="catalogue-name">
          <strong>{item.name}</strong>
          {item.description ? <small>{item.description}</small> : null}
        </span>
      ),
      sortable: true,
    },
    {
      key: "type",
      header: "Type",
      value: (item) => typeLabel(item.type),
      sortable: true,
      width: "8rem",
    },
    {
      key: "price",
      header: "Price",
      value: (item) => item.defaultSellingPrice,
      render: (item) => money(item.defaultSellingPrice),
      numeric: true,
      sortable: true,
      width: "12rem",
    },
    {
      key: "status",
      header: "Status",
      value: (item) => (item.isActive ? "Active" : "Inactive"),
      render: (item) => <ActiveBadge active={item.isActive} />,
      sortable: true,
      width: "8rem",
    },
  ];

  return (
    <>
      <WorkList
        title="Products & Services"
        description="Manage the products and services you sell and their standard prices."
        actions={
          manage ? (
            <div className="page-header__actions">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setImporting(true)}
              >
                Import
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setCreating(true)}
              >
                <Icon name="plus" />
                New Product or Service
              </Button>
            </div>
          ) : undefined
        }
        toolbar={
          <>
            <SearchInput
              label="Search products and services"
              placeholder="Search products and services..."
              value={context.search}
              onChange={(value) => resetPage({ search: value })}
            />
            <Tabs
              label="Catalogue type"
              idPrefix="catalogue-type"
              tabs={TYPE_TABS}
              value={context.type}
              onChange={(value) =>
                resetPage({ type: value as ListContext["type"] })
              }
            />
            <FilterBar
              activeCount={context.status !== "active" ? 1 : 0}
              onClear={() => resetPage({ status: "active" })}
            >
              <SelectInput
                label="Status"
                hideLabel
                value={context.status}
                options={STATUS_OPTIONS}
                onChange={(value) =>
                  resetPage({
                    status: (value ?? "active") as ListContext["status"],
                  })
                }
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
            ? `${start}–${end}${query.data.hasMore ? "+" : ""}`
            : undefined
        }
      >
        {query.status === "error" ? (
          <ListError
            error={query.error}
            onRetry={query.reload}
            noun="products and services"
          />
        ) : (
          <>
            <DataTable
              label="Products and services"
              columns={columns}
              rows={rows}
              rowKey={(item) => item.id}
              selectedKey={context.selectedKey}
              onSelect={(key) =>
                setContext((current) => ({ ...current, selectedKey: key }))
              }
              onActivate={open}
              loading={query.status === "loading"}
              sort={context.sort}
              onSortChange={(sort) =>
                setContext((current) => ({ ...current, sort }))
              }
              emptyState={
                filtered ? (
                  <EmptyState
                    title="No matches"
                    text="Adjust the search or filters."
                    size="compact"
                  />
                ) : (
                  <EmptyState
                    title="No products or services yet"
                    text="Add the products and services your business sells so they can be added to invoices quickly."
                    size="compact"
                    action={
                      manage ? (
                        <div className="catalogue-empty-actions">
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => setCreating(true)}
                          >
                            Add your first product or service
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setImporting(true)}
                          >
                            Import from CSV or Excel
                          </Button>
                        </div>
                      ) : undefined
                    }
                  />
                )
              }
            />
            <div
              className="worklist__footer catalogue-pagination"
              aria-label="Catalogue pages"
            >
              <span className="topbar__meta">
                Showing {start}–{end}
              </span>
              <div>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={context.offset === 0 || query.status === "loading"}
                  onClick={() =>
                    setContext((current) => ({
                      ...current,
                      offset: Math.max(0, current.offset - PAGE_SIZE),
                      selectedKey: null,
                    }))
                  }
                >
                  Previous
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!query.data?.hasMore || query.status === "loading"}
                  onClick={() =>
                    setContext((current) => ({
                      ...current,
                      offset: current.offset + PAGE_SIZE,
                      selectedKey: null,
                    }))
                  }
                >
                  Next
                </Button>
              </div>
            </div>
          </>
        )}
      </WorkList>
      {manage ? (
        <ProductServiceEditor
          open={creating}
          onClose={() => {
            setCreating(false);
            if (createRequested) navigate(moduleRoute("products-services"));
          }}
          onSaved={(item) => {
            setCreating(false);
            resetPage({ selectedKey: item.id });
            query.reload();
          }}
        />
      ) : null}
      {manage ? (
        <ImportProductsServicesDialog
          open={importing}
          onClose={() => setImporting(false)}
          onImported={() => {
            resetPage({});
            query.reload();
          }}
        />
      ) : null}
    </>
  );
}

function ProductServiceRecord({ id }: { id: string }) {
  const desktop = useDesktop();
  const { can } = useIdentity();
  const query = useQuery(
    desktop ? () => desktop.productServices.get(id) : null,
    `product-service:${id}`,
  );
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteBlocked, setDeleteBlocked] = useState(false);
  const back = () => navigate(moduleRoute("products-services"));
  const manage = can("products_services.manage");

  if (query.status !== "ready" || !query.data)
    return (
      <div className="page">
        <RecordHeader
          title="…"
          back={{ label: "Products & Services", onSelect: back }}
        />
        <RecordStatus
          status={query.status === "error" ? "error" : "loading"}
          error={query.error}
          noun="product or service"
          onRetry={query.reload}
          onBack={back}
        />
      </div>
    );

  const item = query.data;
  const changeStatus = async () => {
    if (!desktop || pending) return;
    setPending(true);
    setFailure(null);
    setDeleteBlocked(false);
    const result = await desktop.productServices.update({
      id,
      changes: { isActive: !item.isActive, version: item.version },
    });
    setPending(false);
    if (result.ok) query.reload();
    else if (isVersionConflict(result.error)) {
      setFailure(
        "Someone else changed this item just now. Their changes are shown below; check them and try again.",
      );
      query.refresh();
    } else setFailure(describeMasterDataError(result.error));
  };

  const permanentlyDelete = async () => {
    if (!desktop || pending) return;
    setPending(true);
    setFailure(null);
    setDeleteBlocked(false);
    const result = await desktop.productServices.delete(id);
    setPending(false);
    setConfirmingDelete(false);
    if (result.ok) return back();
    setDeleteBlocked(result.error.code === "PRODUCT_SERVICE_IN_USE");
    setFailure(describeMasterDataError(result.error));
  };

  return (
    <div className="page">
      <RecordHeader
        title={item.name}
        subtitle={typeLabel(item.type)}
        status={<ActiveBadge active={item.isActive} />}
        back={{ label: "Products & Services", onSelect: back }}
      />
      {manage ? (
        <RecordToolbar
          primary={{
            id: "edit",
            label: "Edit",
            onSelect: () => setEditing(true),
            disabled: pending,
          }}
          secondary={[
            {
              id: "status",
              label: item.isActive ? "Deactivate" : "Reactivate",
              onSelect: changeStatus,
              disabled: pending,
            },
          ]}
          destructive={{
            id: "delete",
            label: "Delete",
            onSelect: () => setConfirmingDelete(true),
            disabled: pending,
          }}
        />
      ) : null}
      <div className="record-body">
        {failure ? (
          <InlineNotice
            tone="danger"
            title={failure}
            actions={
              deleteBlocked && item.isActive ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={changeStatus}
                  disabled={pending}
                >
                  Deactivate
                </Button>
              ) : undefined
            }
          />
        ) : null}
        <section className="record-section" aria-labelledby="catalogue-details">
          <h2 id="catalogue-details" className="section-heading">
            Catalogue details
          </h2>
          <DetailList
            items={[
              { label: "Name", value: item.name },
              { label: "Type", value: typeLabel(item.type) },
              { label: "Description", value: item.description },
              {
                label: "Default selling price",
                value: (
                  <span className="num">{money(item.defaultSellingPrice)}</span>
                ),
              },
              {
                label: "Status",
                value: <ActiveBadge active={item.isActive} />,
              },
            ]}
          />
        </section>
      </div>
      {manage ? (
        <ProductServiceEditor
          open={editing}
          item={item}
          onRefresh={query.refresh}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            query.reload();
          }}
        />
      ) : null}
      {manage ? (
        <ConfirmationDialog
          open={confirmingDelete}
          title={`Delete “${item.name}”?`}
          description="This will permanently remove this product or service."
          confirmLabel={pending ? "Deleting…" : "Delete"}
          onConfirm={permanentlyDelete}
          onCancel={() => setConfirmingDelete(false)}
          destructive
          busy={pending}
        />
      ) : null}
    </div>
  );
}

function ProductServiceEditor({
  open,
  item,
  onClose,
  onSaved,
  onRefresh,
}: {
  open: boolean;
  item?: ProductService;
  onClose: () => void;
  /** Refetch the item quietly (after a save was refused as outdated). */
  onRefresh?: () => void;
  onSaved: (item: ProductService) => void;
}) {
  const desktop = useDesktop();
  const [name, setName] = useState("");
  const [type, setType] = useState<ProductServiceType | null>(null);
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [status, setStatus] = useState<"active" | "inactive">("active");
  const [errors, setErrors] = useState<{
    name?: string;
    type?: string;
    price?: string;
  }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  // The item as it was when the dialog opened; live refreshes behind the
  // dialog never overwrite what is being typed.
  const snapshot = useEditSnapshot(open, item, onRefresh);
  const start = snapshot.base;

  useEffect(() => {
    if (!open) return;
    const item = start;
    setName(item?.name ?? "");
    setType(item?.type ?? null);
    setDescription(item?.description ?? "");
    setPrice(item ? trimMoney(item.defaultSellingPrice) : "");
    setStatus(item?.isActive === false ? "inactive" : "active");
    setErrors({});
    setFailure(null);
  }, [open, start]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!desktop || inFlight.current) return;
    const next: typeof errors = {};
    if (!name.trim()) next.name = "Enter a name.";
    if (!type) next.type = "Choose Product or Service.";
    if (!PRICE.test(price.trim()))
      next.price =
        "Enter a non-negative price with no more than 4 decimal places.";
    setErrors(next);
    setFailure(null);
    if (next.name) return nameRef.current?.focus();
    if (Object.keys(next).length) return;
    inFlight.current = true;
    setPending(true);
    const values = {
      name: name.trim(),
      type: type!,
      description: description.trim() || null,
      defaultSellingPrice: price.trim(),
      isActive: status === "active",
    };
    const result = item
      ? await desktop.productServices.update({
          id: item.id,
          changes: { ...values, version: snapshot.version },
        })
      : await desktop.productServices.create(values);
    inFlight.current = false;
    setPending(false);
    if (result.ok) return onSaved(result.data);
    if (item && isVersionConflict(result.error)) return snapshot.markConflict();
    if (result.error.code === "PRODUCT_SERVICE_DUPLICATE") {
      setErrors({ name: describeMasterDataError(result.error) });
      nameRef.current?.focus();
    } else setFailure(describeMasterDataError(result.error));
  };

  return (
    <Dialog
      open={open}
      onClose={pending ? () => undefined : onClose}
      title={item ? "Edit product or service" : "New product or service"}
      size="md"
      closeOnEscape={!pending}
      dismissible
    >
      <form className="dialog-form" onSubmit={submit} noValidate>
        <FormSection
          title="Catalogue item"
          description="Use the standard price you normally charge. It can still be changed on a future invoice."
        >
          <FormRow columns={2}>
            <TextInput
              label="Name"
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
            <SelectInput
              label="Type"
              value={type}
              onChange={(value) => {
                setType(value as ProductServiceType | null);
                setErrors((current) => ({ ...current, type: undefined }));
              }}
              options={TYPE_OPTIONS}
              placeholder="Choose"
              required
              error={errors.type}
              disabled={pending}
            />
          </FormRow>
          <FormRow columns={1}>
            <TextArea
              label="Description"
              value={description}
              onChange={setDescription}
              maxLength={2000}
              rows={3}
              disabled={pending}
            />
          </FormRow>
          <FormRow columns={2}>
            <TextInput
              label="Default selling price"
              value={price}
              onChange={(value) => {
                setPrice(value);
                setErrors((current) => ({ ...current, price: undefined }));
              }}
              required
              error={errors.price}
              disabled={pending}
              inputMode="decimal"
            />
            <SelectInput
              label="Status"
              value={status}
              onChange={(value) =>
                setStatus((value ?? "active") as "active" | "inactive")
              }
              options={STATUS_OPTIONS.slice(0, 2)}
              disabled={pending}
            />
          </FormRow>
        </FormSection>
        {snapshot.conflict ? (
          <VersionConflictNotice
            noun="item"
            waiting={snapshot.waiting}
            onReload={snapshot.reload}
          />
        ) : failure ? (
          <InlineNotice tone="danger" title={failure} />
        ) : null}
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
            {pending
              ? "Saving…"
              : item
                ? "Save changes"
                : "Save Product or Service"}
          </Button>
        </FormActions>
      </form>
    </Dialog>
  );
}

type ImportField =
  "name" | "type" | "description" | "defaultSellingPrice" | "status";
type Mapping = Record<ImportField, string | null>;
type PreviewStatus = "ready" | "skipped" | "failed";
interface PreviewRow extends ProductServiceImportRow {
  row: number;
  previewStatus: PreviewStatus;
  message: string;
}

const IMPORT_FIELDS = PRODUCT_SERVICE_IMPORT_COLUMNS;

const normalizedHeader = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]/g, "");
const autoMapping = (headers: readonly string[]): Mapping =>
  Object.fromEntries(
    IMPORT_FIELDS.map(({ key, aliases }) => [
      key,
      headers.find((header) =>
        (aliases as readonly string[]).includes(normalizedHeader(header)),
      ) ?? null,
    ]),
  ) as unknown as Mapping;

function previewRows(
  file: ParsedProductServiceImport,
  mapping: Mapping,
  existing: Set<string>,
): PreviewRow[] {
  const seen = new Set(existing);
  return file.rows.map((source, index) => {
    const value = (field: ImportField) =>
      mapping[field] ? (source[mapping[field]!] ?? "").trim() : "";
    const row: ProductServiceImportRow = {
      name: value("name"),
      type: value("type"),
      description: value("description") || null,
      defaultSellingPrice: value("defaultSellingPrice"),
      status: value("status") || "Active",
    };
    const type = row.type.toLowerCase();
    const status = (row.status ?? "active").toLowerCase();
    let message = "Ready to create.";
    let previewStatus: PreviewStatus = "ready";
    if (!row.name || row.name.length > 200)
      [previewStatus, message] = [
        "failed",
        "Name is required and may contain up to 200 characters.",
      ];
    else if (type !== "product" && type !== "service")
      [previewStatus, message] = ["failed", "Type must be Product or Service."];
    else if ((row.description ?? "").length > 2000)
      [previewStatus, message] = [
        "failed",
        "Description may contain up to 2,000 characters.",
      ];
    else if (!PRICE.test(row.defaultSellingPrice))
      [previewStatus, message] = [
        "failed",
        "Default selling price must be a non-negative amount with no more than 4 decimal places.",
      ];
    else if (status !== "active" && status !== "inactive")
      [previewStatus, message] = [
        "failed",
        "Status must be Active or Inactive.",
      ];
    else if (seen.has(row.name.toLowerCase()))
      [previewStatus, message] = [
        "skipped",
        "A product or service with this name already exists.",
      ];
    if (previewStatus === "ready") seen.add(row.name.toLowerCase());
    return { ...row, row: index + 2, previewStatus, message };
  });
}

async function existingNames(
  desktop: NonNullable<ReturnType<typeof useDesktop>>,
) {
  const names = new Set<string>();
  let offset = 0;
  for (;;) {
    const result = await desktop.productServices.list({ limit: 200, offset });
    if (!result.ok) return result;
    result.data.items.forEach((item) =>
      names.add(item.name.trim().toLowerCase()),
    );
    if (!result.data.hasMore) return { ok: true as const, data: names };
    offset += result.data.items.length;
    if (!result.data.items.length) return { ok: true as const, data: names };
  }
}

function ImportProductsServicesDialog({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}) {
  const desktop = useDesktop();
  const [file, setFile] = useState<ParsedProductServiceImport | null>(null);
  const [mapping, setMapping] = useState<Mapping>({
    name: null,
    type: null,
    description: null,
    defaultSellingPrice: null,
    status: null,
  });
  const [existing, setExisting] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<ProductServiceImportResult | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setResult(null);
    setFailure(null);
    setMapping({
      name: null,
      type: null,
      description: null,
      defaultSellingPrice: null,
      status: null,
    });
    setExisting(new Set());
  }, [open]);

  const preview = useMemo(
    () => (file ? previewRows(file, mapping, existing) : []),
    [file, mapping, existing],
  );
  const requiredMapped =
    mapping.name && mapping.type && mapping.defaultSellingPrice;
  const ready = preview.filter((row) => row.previewStatus === "ready").length;

  const choose = async () => {
    if (!desktop || pending) return;
    setPending(true);
    setFailure(null);
    const [selected, names] = await Promise.all([
      desktop.productServices.chooseImportFile(),
      existingNames(desktop),
    ]);
    setPending(false);
    if (!selected.ok) return setFailure(selected.error.message);
    if (!names.ok) return setFailure(describeMasterDataError(names.error));
    if (!selected.data) return;
    setFile(selected.data);
    setMapping(autoMapping(selected.data.headers));
    setExisting(names.data);
    setResult(null);
  };

  const saveTemplate = async () => {
    if (!desktop || pending) return;
    const saved = await desktop.productServices.saveImportTemplate();
    if (!saved.ok) setFailure(saved.error.message);
  };

  const confirm = async () => {
    if (!desktop || !file || !requiredMapped || pending || !ready) return;
    setPending(true);
    setFailure(null);
    const response = await desktop.productServices.import(
      preview.map(
        ({ row: _row, previewStatus: _status, message: _message, ...item }) =>
          item,
      ),
    );
    setPending(false);
    if (!response.ok)
      return setFailure(describeMasterDataError(response.error));
    setResult(response.data);
    onImported();
  };

  const previewColumns: DataTableColumn<PreviewRow>[] = [
    {
      key: "row",
      header: "Row",
      value: (row) => row.row,
      numeric: true,
      width: "4rem",
    },
    { key: "name", header: "Name", value: (row) => row.name },
    { key: "type", header: "Type", value: (row) => row.type, width: "7rem" },
    {
      key: "price",
      header: "Default selling price",
      value: (row) => row.defaultSellingPrice,
      numeric: true,
      width: "11rem",
    },
    {
      key: "status",
      header: "Import status",
      value: (row) => row.previewStatus,
      render: (row) => (
        <StatusBadge
          tone={
            row.previewStatus === "ready"
              ? "success"
              : row.previewStatus === "skipped"
                ? "neutral"
                : "danger"
          }
        >
          {row.previewStatus === "ready"
            ? "Ready"
            : row.previewStatus === "skipped"
              ? "Skip"
              : "Invalid"}
        </StatusBadge>
      ),
      width: "8rem",
    },
    {
      key: "message",
      header: "Result",
      value: (row) => row.message,
      width: "30%",
    },
  ];

  const resultRows: PreviewRow[] = (result?.results ?? []).map((row) => ({
    row: row.row,
    name: row.name,
    type: "",
    defaultSellingPrice: "",
    status: "",
    previewStatus: row.status === "created" ? "ready" : row.status,
    message: row.message,
  }));

  return (
    <Dialog
      open={open}
      onClose={pending ? () => undefined : onClose}
      title="Upload products and services"
      description="Import multiple products and services at once. Choose a CSV or Excel file, map its columns, review every row, then confirm the import."
      size="md"
      closeOnEscape={!pending}
      dismissible
      className="catalogue-import-dialog"
    >
      <div className="catalogue-import">
        <div className="catalogue-import__actions">
          <Button
            variant="primary"
            size="sm"
            onClick={choose}
            disabled={pending}
          >
            {file ? "Choose another file" : "Choose CSV or Excel file"}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={saveTemplate}
            disabled={pending}
          >
            Download template
          </Button>
          {file ? (
            <span className="topbar__meta">
              {file.fileName} · {file.rows.length} rows
            </span>
          ) : null}
        </div>
        {failure ? <InlineNotice tone="danger" title={failure} /> : null}
        {file && !result ? (
          <>
            <FormSection
              title="Match columns"
              description="Name, Type and Default selling price are required. Optional columns may be left out."
            >
              <div className="catalogue-mapping">
                {IMPORT_FIELDS.map((field) => (
                  <SelectInput
                    key={field.key}
                    label={`${field.label}${field.required ? "" : " (optional)"}`}
                    value={mapping[field.key]}
                    placeholder={
                      field.required ? "Choose column" : "Do not import"
                    }
                    options={file.headers.map((header) => ({
                      value: header,
                      label: header,
                    }))}
                    required={field.required}
                    onChange={(value) =>
                      setMapping((current) => ({
                        ...current,
                        [field.key]: value,
                      }))
                    }
                    disabled={pending}
                  />
                ))}
              </div>
            </FormSection>
            {requiredMapped ? (
              <section aria-labelledby="import-preview-title">
                <h3 id="import-preview-title" className="section-heading">
                  Preview
                </h3>
                <p className="topbar__meta catalogue-import__summary">
                  {ready} ready ·{" "}
                  {
                    preview.filter((row) => row.previewStatus === "skipped")
                      .length
                  }{" "}
                  skipped ·{" "}
                  {
                    preview.filter((row) => row.previewStatus === "failed")
                      .length
                  }{" "}
                  invalid
                </p>
                <DataTable
                  label="Import preview"
                  columns={previewColumns}
                  rows={preview}
                  rowKey={(row) => String(row.row)}
                />
              </section>
            ) : (
              <InlineNotice
                tone="info"
                title="Map the required columns to see the preview."
              />
            )}
          </>
        ) : null}
        {result ? (
          <section aria-labelledby="import-results-title">
            <h3 id="import-results-title" className="section-heading">
              Import complete
            </h3>
            <div className="catalogue-import__totals">
              <StatusBadge tone="success">{result.created} created</StatusBadge>
              <StatusBadge tone="neutral">{result.skipped} skipped</StatusBadge>
              <StatusBadge tone={result.failed ? "danger" : "neutral"}>
                {result.failed} failed
              </StatusBadge>
            </div>
            <DataTable
              label="Import results"
              columns={previewColumns.filter(
                (column) => !["type", "price"].includes(column.key),
              )}
              rows={resultRows}
              rowKey={(row) => String(row.row)}
            />
          </section>
        ) : null}
        <FormActions>
          {!result ? (
            <Button variant="secondary" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
          ) : null}
          {result ? (
            <Button variant="primary" onClick={onClose}>
              View Products & Services
            </Button>
          ) : (
            <Button
              variant="primary"
              onClick={confirm}
              disabled={!requiredMapped || !ready || pending}
            >
              {pending ? "Importing…" : `Import ${ready || ""}`.trim()}
            </Button>
          )}
        </FormActions>
      </div>
    </Dialog>
  );
}
