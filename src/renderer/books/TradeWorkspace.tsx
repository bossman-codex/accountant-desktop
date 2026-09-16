import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { ApiError } from "../../shared/ipc.types";
import type { BatchResult, TradeDocumentInput, TradeDocumentSummary, TradeKind, TradeStatus } from "../../shared/ledger.types";
import { useIdentity } from "../app/identity";
import { moduleRoute, navigate, recordRoute } from "../app/router";
import { useWorkingPeriod } from "../app/working-period";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { InlineNotice } from "../components/InlineNotice";
import { ConfirmationDialog } from "../ui/ConfirmationDialog";
import { DataTable, type DataTableColumn } from "../ui/DataTable";
import { multiplyDecimals, roundDecimal } from "../ui/decimal";
import { Dialog } from "../ui/Dialog";
import { RecordHeader } from "../ui/RecordHeader";
import { SearchInput } from "../ui/SearchInput";
import { SelectInput } from "../ui/SelectInput";
import { TextInput } from "../ui/TextInput";
import { TransactionGrid, newGridRow } from "../ui/grid/TransactionGrid";
import type { GridColumn, GridRow } from "../ui/grid/types";
import { describeMasterDataError } from "../master-data/errors";
import { BatchNotice, BooksPage, EntryStatus, ErrorNotice, LoadOrError, Money, Section, SelectBox } from "./components";
import { isZero, money, shortDate, sum, today } from "./format";
import { useDebounced, useDesktop, useOrgKey, useQuery, useReferenceData } from "./hooks";

type Line = {
  date: string | null;
  due: string | null;
  partyId: string | null;
  reference: string | null;
  description: string | null;
  accountId: string | null;
  quantity: string | null;
  unitPrice: string | null;
  taxOptionId: string | null;
};

interface KindConfig {
  kind: TradeKind;
  route: "sales" | "purchases";
  title: string;
  document: string;
  documents: string;
  party: string;
  partyPlural: "customers" | "suppliers";
  accountHeader: string;
  view: string;
  create: string;
  post: string;
}

export const SALES: KindConfig = {
  kind: "invoice", route: "sales", title: "Sales", document: "invoice", documents: "invoices", party: "Customer",
  partyPlural: "customers", accountHeader: "Income account", view: "invoices.view", create: "invoices.create", post: "invoices.post",
};
export const PURCHASES: KindConfig = {
  kind: "bill", route: "purchases", title: "Purchases", document: "bill", documents: "bills", party: "Supplier",
  partyPlural: "suppliers", accountHeader: "Expense account", view: "bills.view", create: "bills.create", post: "bills.post",
};

const blank = (date = today()): Line => ({ date, due: "", partyId: null, reference: "", description: "", accountId: null, quantity: "1", unitPrice: "", taxOptionId: null });
const isBlank = (v: Line) => !v.partyId && !v.description && !v.accountId && isZero(v.unitPrice);

export const lineAmount = (v: Pick<Line, "quantity" | "unitPrice">): string => {
  if (!v.quantity || !v.unitPrice) return "0";
  try {
    return roundDecimal(multiplyDecimals(v.quantity, v.unitPrice), 2);
  } catch {
    return "0";
  }
};

interface Draft {
  rows: GridRow<Line>[];
  input: TradeDocumentInput;
  problems: string[];
}

/**
 * Rows become documents: a row with a party starts a document unless it has the
 * same party, date and non-empty reference as the row above; a row with no party
 * adds another line to the document above.
 */
export function groupDocuments(rows: readonly GridRow<Line>[], partyLabel: string): Draft[] {
  const drafts: Draft[] = [];
  for (const row of rows) {
    const v = row.values;
    if (isBlank(v)) continue;
    const previous = drafts.at(-1);
    const continues =
      previous &&
      (!v.partyId ||
        (v.partyId === previous.input.partyId && v.date === previous.input.documentDate && !!v.reference?.trim() && v.reference.trim() === previous.input.reference));
    if (!continues) {
      const date = v.date ?? "";
      drafts.push({
        rows: [],
        problems: [],
        input: { partyId: v.partyId ?? "", documentDate: date, dueDate: v.due || date, reference: v.reference?.trim() || null, lines: [] },
      });
    }
    const draft = drafts.at(-1)!;
    draft.rows.push(row);
    draft.input.lines.push({
      description: v.description?.trim() ?? "",
      quantity: v.quantity ?? "",
      unitPrice: v.unitPrice ?? "",
      accountId: v.accountId ?? "",
      taxOptionId: v.taxOptionId,
    });
  }
  for (const d of drafts) {
    if (!d.input.partyId) d.problems.push(`Choose the ${partyLabel.toLowerCase()}.`);
    if (!d.input.documentDate) d.problems.push("Enter the date.");
    if (d.input.dueDate < d.input.documentDate) d.problems.push("Due date is before the date.");
    if (d.input.lines.some((l) => !l.description)) d.problems.push("Every line needs a description.");
    if (d.input.lines.some((l) => !l.accountId)) d.problems.push("Every line needs an account.");
    if (d.input.lines.some((l) => !l.quantity || isZero(l.quantity))) d.problems.push("Quantity must be more than zero.");
    if (d.input.lines.some((l) => !l.unitPrice || isZero(l.unitPrice))) d.problems.push("Enter a unit price.");
  }
  return drafts;
}

export function TradeWorkspace({ config, recordId }: { config: KindConfig; recordId?: string }) {
  return recordId ? <TradeDetail config={config} id={recordId} /> : <TradeRegister config={config} />;
}

function TradeRegister({ config }: { config: KindConfig }) {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  const { can } = useIdentity();
  const period = useWorkingPeriod();
  const refs = useReferenceData({ accounts: true, customers: config.kind === "invoice", suppliers: config.kind === "bill" });
  const taxOptions = useQuery(
    desktop ? () => desktop.ledger.documents.taxOptions({ kind: config.kind, onDate: period.toDate < today() ? period.toDate : today() }) : null,
    `${orgKey}:tax-options:${config.kind}:${period.toDate}`,
  );
  const [rows, setRows] = useState<GridRow<Line>[]>(() => [newGridRow(blank())]);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const [status, setStatus] = useState<TradeStatus | "all">("draft");
  const [search, setSearch] = useState("");
  const debounced = useDebounced(search.trim(), 250);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [batch, setBatch] = useState<{ result: BatchResult<unknown>; verb: string } | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [confirmVoid, setConfirmVoid] = useState(false);
  const [newParty, setNewParty] = useState<string | null>(null);
  const canCreate = can(config.create);
  const canPost = can(config.post);
  const canCreateParty = can(`${config.partyPlural}.manage`);

  const list = useQuery(
    desktop
      ? () =>
          desktop.ledger.documents.list({
            kind: config.kind,
            query: { ...(status !== "all" ? { status } : {}), ...(debounced ? { search: debounced } : {}), fromDate: period.fromDate, toDate: period.toDate, limit: 200 },
          })
      : null,
    `${orgKey}:${config.kind}:${status}:${debounced}:${period.fromDate}:${period.toDate}`,
  );
  const documents = list.data?.items ?? [];
  const drafts = useMemo(() => groupDocuments(rows, config.party), [rows, config.party]);
  const partyOptions = config.kind === "invoice" ? refs.customerOptions : refs.supplierOptions;
  const options = taxOptions.data ?? [];

  const columns: GridColumn<Line>[] = [
    { key: "date", header: "Date", kind: "date", width: "9.5rem" },
    {
      key: "partyId", header: config.party, kind: "entity", options: partyOptions, loading: refs.loading, width: "13rem", placeholder: "Name or code",
      emptyState: `No matching ${config.party.toLowerCase()}`,
      ...(canCreateParty ? { emptyAction: { label: `New ${config.party.toLowerCase()}…`, onSelect: (query: string) => setNewParty(query) } } : {}),
    },
    { key: "reference", header: "Reference", kind: "text", width: "7.5rem" },
    { key: "description", header: "Description", kind: "text" },
    { key: "accountId", header: config.accountHeader, kind: "entity", options: refs.accountOptions, loading: refs.loading, width: "13rem", placeholder: "Code or name" },
    { key: "quantity", header: "Qty", kind: "decimal", width: "5rem", scale: 6 },
    { key: "unitPrice", header: "Unit price", kind: "money", width: "8.5rem" },
    { key: "taxOptionId", header: "Tax", kind: "select", width: "8rem", placeholder: "No tax", options: options.map((o) => ({ value: o.id, label: `${o.taxCode} · ${o.name}` })) },
    { key: "due", header: "Due", kind: "date", width: "9.5rem" },
    { key: "amount" as keyof Line & string, header: "Net", kind: "display", numeric: true, width: "8rem", render: (v) => money(lineAmount(v)) },
  ];

  const createRow = () => blank(rowsRef.current.at(-1)?.values.date ?? today());

  const saveDrafts = async () => {
    if (!desktop || busy || !canCreate || drafts.length === 0) return;
    const firstKeys = new Map(drafts.map((d) => [d.rows[0]!.key, d]));
    if (drafts.some((d) => d.problems.length)) {
      setRows((current) => current.map((row) => ({ ...row, rowError: firstKeys.get(row.key)?.problems.join(" ") || undefined })));
      return;
    }
    setBusy(true);
    const result = await desktop.ledger.documents.createBatch({ kind: config.kind, documents: drafts.map((d) => d.input) });
    setBusy(false);
    if (!result.ok) return setFailure(result.error);
    const failed = result.data.results.filter((r) => !r.ok);
    const messages = new Map(failed.map((r) => [drafts[r.index]!.rows[0]!.key, r.error?.message ?? "Not saved."]));
    const keep = new Set(failed.flatMap((r) => drafts[r.index]!.rows.map((row) => row.key)));
    const remaining = rows.filter((row) => keep.has(row.key)).map((row) => ({ ...row, rowError: messages.get(row.key) }));
    setRows(remaining.length ? remaining : [newGridRow(blank(drafts.at(-1)?.input.documentDate ?? today()))]);
    setBatch({ result: result.data, verb: "saved as draft" });
    setStatus("draft");
    list.reload();
  };

  const postSelected = async () => {
    if (!desktop || busy || !canPost || selected.size === 0) return;
    const ids = [...selected];
    setBusy(true);
    const result = await desktop.ledger.documents.postBatch({ kind: config.kind, ids });
    setBusy(false);
    if (!result.ok) return setFailure(result.error);
    setBatch({ result: result.data, verb: "posted" });
    setSelected(new Set(result.data.results.filter((r) => !r.ok).map((r) => ids[r.index]!)));
    const firstFailure = result.data.results.find((r) => !r.ok);
    if (firstFailure?.error)
      setFailure({ code: firstFailure.error.code, message: `${documents.find((d) => d.id === ids[firstFailure.index])?.number ?? "A document"}: ${firstFailure.error.message}`, status: null, kind: "validation", isNetworkError: false });
    list.reload();
  };

  const voidSelected = async () => {
    if (!desktop) return;
    setBusy(true);
    let voided = 0;
    for (const id of selected) {
      const result = await desktop.ledger.documents.voidDraft({ kind: config.kind, id });
      if (result.ok) voided += 1;
      else setFailure(result.error);
    }
    setBusy(false);
    setConfirmVoid(false);
    setSelected(new Set());
    setBatch({ result: { results: [], succeeded: voided, failed: 0 }, verb: "voided" });
    list.reload();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey)) return;
    if (event.key.toLowerCase() === "s") {
      event.preventDefault();
      void saveDrafts();
    } else if (event.key === "Enter") {
      event.preventDefault();
      void postSelected();
    }
  };

  const toggle = (id: string, on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const tableColumns: DataTableColumn<TradeDocumentSummary>[] = [
    { key: "select", header: "", width: "2.75rem", render: (d) => (d.status === "draft" && canPost ? <SelectBox checked={selected.has(d.id)} onChange={(on) => toggle(d.id, on)} label={`Select ${d.number}`} /> : null) },
    { key: "date", header: "Date", value: (d) => d.documentDate, render: (d) => shortDate(d.documentDate), sortable: true, width: "8.75rem" },
    { key: "number", header: "Number", value: (d) => d.number, sortable: true, width: "8.75rem" },
    { key: "reference", header: "Reference", value: (d) => d.reference ?? "", width: "8rem" },
    { key: "party", header: config.party, value: (d) => d.partyName, sortable: true },
    { key: "due", header: "Due", value: (d) => d.dueDate, render: (d) => shortDate(d.dueDate), sortable: true, width: "8.75rem" },
    { key: "total", header: "Total", numeric: true, value: (d) => d.total, render: (d) => money(d.total), width: "9rem" },
    { key: "balance", header: "Balance due", numeric: true, value: (d) => d.balanceDue, render: (d) => money(d.balanceDue), width: "9rem" },
    { key: "status", header: "Status", value: (d) => d.status, render: (d) => <EntryStatus status={d.status} />, width: "7rem" },
  ];
  const draftRows = documents.filter((d) => d.status === "draft");
  const entryTotal = sum(drafts.flatMap((d) => d.rows.map((r) => lineAmount(r.values))));
  const listTotal = sum(documents.map((d) => d.total));
  const listBalance = sum(documents.map((d) => d.balanceDue));

  return (
    <div onKeyDown={onKeyDown}>
      <BooksPage
        title={config.title}
        actions={
          <>
            {canCreate ? <Button variant="secondary" size="sm" onClick={() => void saveDrafts()} disabled={busy || drafts.length === 0} title="Ctrl+S">Save drafts</Button> : null}
            {canPost ? <Button variant="primary" size="sm" onClick={() => void postSelected()} disabled={busy || selected.size === 0} title="Ctrl+Enter">Post selected{selected.size ? ` (${selected.size})` : ""}</Button> : null}
          </>
        }
        notice={
          <>
            {batch ? <BatchNotice result={batch.result} verb={batch.verb} onDismiss={() => setBatch(null)} /> : null}
            {failure ? <ErrorNotice error={failure} onDismiss={() => setFailure(null)} /> : null}
          </>
        }
      >
        {canCreate ? (
          <Section
            title={`${config.document[0]!.toUpperCase()}${config.document.slice(1)} entry`}
            aside={<span className="books-hint">One row per {config.document}. Leave {config.party.toLowerCase()} blank to add another line to the {config.document} above. Tax comes only from verified tax options.</span>}
          >
            <TransactionGrid
              label={`${config.title} entry`}
              columns={columns}
              rows={rows}
              onChange={setRows}
              createRow={createRow}
              minWidth="1280px"
              footer={
                <>
                  <span>{drafts.length} {drafts.length === 1 ? config.document : config.documents}</span>
                  <span className="grid__total">Net {money(entryTotal)}</span>
                  <span className="books-hint">Tax is calculated by the accounting service when saved.</span>
                </>
              }
            />
          </Section>
        ) : null}
        <Section
          title={config.title === "Sales" ? "Invoices" : "Bills"}
          aside={
            <div className="books-filters">
              <SelectInput label="Status" hideLabel value={status} onChange={(v) => { setStatus((v ?? "all") as TradeStatus | "all"); setSelected(new Set()); }} options={[{ value: "draft", label: "Drafts" }, { value: "posted", label: "Posted (unpaid)" }, { value: "partially_paid", label: "Part paid" }, { value: "paid", label: "Paid" }, { value: "all", label: "All statuses" }]} />
              <SearchInput label={`Search ${config.documents}`} placeholder={`Number, ${config.party.toLowerCase()} or reference`} value={search} onChange={setSearch} />
              {canPost && draftRows.length ? (
                <>
                  <Button variant="ghost" size="sm" onClick={() => setSelected(new Set(draftRows.map((d) => d.id)))}>Select all drafts</Button>
                  <Button variant="ghost" size="sm" disabled={selected.size === 0 || busy} onClick={() => setConfirmVoid(true)}>Void selected</Button>
                </>
              ) : null}
            </div>
          }
        >
          {list.status === "error" ? (
            <LoadOrError status={list.status} error={list.error} onRetry={list.reload} noun={config.documents} />
          ) : (
            <DataTable
              label={config.title === "Sales" ? "Invoices" : "Bills"}
              columns={tableColumns}
              rows={documents}
              rowKey={(d) => d.id}
              onActivate={(id) => navigate(recordRoute(config.route, id))}
              loading={list.status === "loading"}
              emptyState={<EmptyState title={`No ${config.documents} in this period`} text={`${shortDate(period.fromDate)} to ${shortDate(period.toDate)}.`} size="compact" />}
            />
          )}
          {documents.length ? (
            <div className="register-totals">
              <span>{documents.length} {config.documents}</span>
              <span>Total <Money value={listTotal} strong /></span>
              <span>Balance due <Money value={listBalance} strong /></span>
            </div>
          ) : null}
        </Section>
      </BooksPage>
      <ConfirmationDialog
        open={confirmVoid}
        title={`Void ${selected.size} draft${selected.size === 1 ? "" : "s"}?`}
        description={`Voided ${config.documents} leave the working list and can never be posted. Their history is kept.`}
        confirmLabel="Void"
        destructive
        busy={busy}
        onConfirm={() => void voidSelected()}
        onCancel={() => setConfirmVoid(false)}
      />
      <QuickPartyDialog
        config={config}
        name={newParty}
        onClose={() => setNewParty(null)}
        onCreated={() => {
          setNewParty(null);
          refs.reloadParties();
        }}
      />
    </div>
  );
}

/** Creates a missing customer or supplier without leaving the register. */
function QuickPartyDialog({ config, name, onClose, onCreated }: { config: KindConfig; name: string | null; onClose: () => void; onCreated: () => void }) {
  const desktop = useDesktop();
  const [code, setCode] = useState("");
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (name !== null && openedFor !== name) {
    setOpenedFor(name);
    setValue(name);
    setCode("");
    setError(null);
  }
  const submit = async () => {
    if (!desktop || !code.trim() || !value.trim()) return;
    setBusy(true);
    const result =
      config.kind === "invoice"
        ? await desktop.customers.create({ customerCode: code.trim(), name: value.trim() })
        : await desktop.suppliers.create({ supplierCode: code.trim(), name: value.trim() });
    setBusy(false);
    if (!result.ok) return setError(describeMasterDataError(result.error));
    onCreated();
  };
  return (
    <Dialog
      open={name !== null}
      onClose={onClose}
      title={`New ${config.party.toLowerCase()}`}
      description={`Add the ${config.party.toLowerCase()} now; details such as TIN and address can be completed later under Ledgers.`}
      dismissible
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="primary" onClick={() => void submit()} disabled={busy || !code.trim() || !value.trim()}>Create</Button>
        </>
      }
    >
      <div className="identity-form">
        {error ? <InlineNotice tone="danger" title={error} /> : null}
        <TextInput label="Name" value={value} onChange={setValue} required maxLength={200} />
        <TextInput label={`${config.party} code`} value={code} onChange={setCode} required maxLength={50} />
      </div>
    </Dialog>
  );
}

function TradeDetail({ config, id }: { config: KindConfig; id: string }) {
  const desktop = useDesktop();
  const { can } = useIdentity();
  const query = useQuery(desktop ? () => desktop.ledger.documents.get({ kind: config.kind, id }) : null, `${config.kind}:${id}`);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiError | string | null>(null);
  const back = () => navigate(moduleRoute(config.route));

  if (query.status !== "ready" || !query.data)
    return (
      <div className="page">
        <RecordHeader title={config.title} back={{ label: config.title, onSelect: back }} />
        <div className="books-body"><LoadOrError status={query.status} error={query.error} onRetry={query.reload} noun={config.document} /></div>
      </div>
    );
  const doc = query.data;
  const post = async () => {
    if (!desktop) return;
    setBusy(true);
    const result = await desktop.ledger.documents.postBatch({ kind: config.kind, ids: [doc.id] });
    setBusy(false);
    if (!result.ok) return setFailure(result.error);
    const row = result.data.results[0];
    if (row && !row.ok) return setFailure(row.error?.message ?? "Not posted.");
    query.reload();
  };
  const voidDraft = async () => {
    if (!desktop) return;
    setBusy(true);
    const result = await desktop.ledger.documents.voidDraft({ kind: config.kind, id: doc.id });
    setBusy(false);
    if (!result.ok) return setFailure(result.error);
    query.reload();
  };

  return (
    <div className="page">
      <RecordHeader
        title={`${doc.number}${doc.reference ? ` · ${doc.reference}` : ""}`}
        subtitle={doc.partyName}
        status={<EntryStatus status={doc.status} />}
        back={{ label: config.title, onSelect: back }}
        meta={
          <span className="books-meta">
            Date {shortDate(doc.documentDate)} · Due {shortDate(doc.dueDate)} · {doc.currencyCode}
            {doc.journalId ? <> · <a href={recordRoute("journal", doc.journalId)}>Open journal</a></> : null}
            {" · "}<a href={recordRoute(config.partyPlural, doc.partyId)}>{config.party} account</a>
          </span>
        }
        actions={
          doc.status === "draft" ? (
            <div className="record-toolbar">
              {can(config.create) ? <Button variant="secondary" size="sm" disabled={busy} onClick={() => void voidDraft()}>Void draft</Button> : null}
              {can(config.post) ? <Button variant="primary" size="sm" disabled={busy} onClick={() => void post()}>Post</Button> : null}
            </div>
          ) : undefined
        }
      />
      <div className="books-body">
        {failure ? <ErrorNotice error={failure} onDismiss={() => setFailure(null)} /> : null}
        <table className="ledger-table" aria-label={`${config.document} lines`}>
          <thead>
            <tr><th>Description</th><th>Account</th><th className="num">Qty</th><th className="num">Unit price</th><th className="num">Net</th><th>Tax</th><th className="num">Tax amount</th><th className="num">Total</th></tr>
          </thead>
          <tbody>
            {doc.lines.map((line) => (
              <tr key={line.id}>
                <td>{line.description}</td>
                <td><a href={recordRoute("ledger", line.accountId)}>{line.accountCode} — {line.accountName}</a></td>
                <td className="num">{line.quantity.replace(/\.?0+$/, "")}</td>
                <td className="num">{money(line.unitPrice)}</td>
                <td className="num">{money(line.subtotal)}</td>
                <td>{line.taxCodeLabel ?? ""}</td>
                <td className="num">{money(line.taxAmount)}</td>
                <td className="num">{money(line.total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan={4}>Totals</td><td className="num"><Money value={doc.subtotal} strong /></td><td /><td className="num"><Money value={doc.taxTotal} strong /></td><td className="num"><Money value={doc.total} strong /></td></tr>
            <tr><td colSpan={7}>Paid</td><td className="num"><Money value={doc.amountPaid} /></td></tr>
            <tr><td colSpan={7}>Balance due</td><td className="num"><Money value={doc.balanceDue} strong /></td></tr>
          </tfoot>
        </table>
        {doc.allocations.length ? (
          <Section title="Payments applied">
            <table className="ledger-table" aria-label="Payments applied">
              <thead><tr><th>Date</th><th>Reference</th><th className="num">Amount</th></tr></thead>
              <tbody>
                {doc.allocations.map((a) => (
                  <tr key={a.paymentId}><td>{shortDate(a.paymentDate)}</td><td>{a.reference ?? ""}</td><td className="num">{money(a.amount)}</td></tr>
                ))}
              </tbody>
            </table>
          </Section>
        ) : null}
      </div>
    </div>
  );
}
