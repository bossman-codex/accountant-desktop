import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { BatchResult, JournalStatus, JournalSummary, JournalVoucherInput } from "../../shared/ledger.types";
import type { ApiError } from "../../shared/ipc.types";
import { useIdentity } from "../app/identity";
import { moduleRoute, navigate, recordRoute } from "../app/router";
import { useWorkingPeriod } from "../app/working-period";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { ConfirmationDialog } from "../ui/ConfirmationDialog";
import { DataTable, type DataTableColumn } from "../ui/DataTable";
import { DateInput } from "../ui/DateInput";
import { Dialog } from "../ui/Dialog";
import { RecordHeader } from "../ui/RecordHeader";
import { SearchInput } from "../ui/SearchInput";
import { SelectInput } from "../ui/SelectInput";
import { TextInput } from "../ui/TextInput";
import { TransactionGrid, newGridRow } from "../ui/grid/TransactionGrid";
import type { GridColumn, GridRow } from "../ui/grid/types";
import { BatchNotice, BooksPage, EntryStatus, ErrorNotice, LoadOrError, Money, Section, SelectBox } from "./components";
import { amount, isZero, money, shortDate, sourceLabel, subtract, sum, today } from "./format";
import { useDebounced, useDesktop, useOrgKey, useQuery, useReferenceData } from "./hooks";

type Line = { voucher: string | null; date: string | null; accountId: string | null; description: string | null; debit: string | null; credit: string | null };

const blank = (voucher = "", date = today()): Line => ({ voucher, date, accountId: null, description: "", debit: "", credit: "" });
const isBlank = (v: Line) => !v.accountId && !v.description && isZero(v.debit) && isZero(v.credit);

/** Shows J-<uuid> entry numbers compactly until the API issues sequential numbers. */
export const entryLabel = (entry: string) => (/^J-[0-9a-f-]{36}$/i.test(entry) ? `J-${entry.slice(2, 10).toUpperCase()}` : entry);

interface Voucher {
  key: string;
  rows: GridRow<Line>[];
  date: string;
  debit: string;
  credit: string;
  problems: string[];
}

/** Consecutive rows sharing a voucher number form one journal; a blank voucher continues the one above. */
export function groupVouchers(rows: readonly GridRow<Line>[]): Voucher[] {
  const vouchers: Voucher[] = [];
  let current: Voucher | null = null;
  for (const row of rows) {
    if (isBlank(row.values)) continue;
    const voucher = row.values.voucher?.trim() ?? "";
    if (!current || (voucher !== "" && voucher !== current.key)) {
      current = { key: voucher || `#${vouchers.length + 1}`, rows: [], date: row.values.date ?? "", debit: "0", credit: "0", problems: [] };
      vouchers.push(current);
    }
    current.rows.push(row);
  }
  for (const v of vouchers) {
    v.debit = sum(v.rows.map((r) => r.values.debit));
    v.credit = sum(v.rows.map((r) => r.values.credit));
    if (!v.date) v.problems.push("Enter the voucher date.");
    if (v.rows.length < 2) v.problems.push("A journal needs at least two lines.");
    if (v.rows.some((r) => !r.values.accountId)) v.problems.push("Every line needs an account.");
    if (v.rows.some((r) => isZero(r.values.debit) === isZero(r.values.credit))) v.problems.push("Each line takes either a debit or a credit.");
    if (!isZero(subtract(v.debit, v.credit))) v.problems.push(`Out of balance by ${money(subtract(v.debit, v.credit).replace(/^-/, ""))}.`);
  }
  return vouchers;
}

export function JournalWorkspace({ recordId }: { recordId?: string }) {
  return recordId ? <JournalDetailView id={recordId} /> : <JournalRegister />;
}

function JournalRegister() {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  const { can } = useIdentity();
  const period = useWorkingPeriod();
  const refs = useReferenceData({ accounts: true });
  const [rows, setRows] = useState<GridRow<Line>[]>(() => [newGridRow(blank("JV-1"))]);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const [status, setStatus] = useState<JournalStatus | "all">("draft");
  const [scope, setScope] = useState<"manual_journal" | "all">("manual_journal");
  const [search, setSearch] = useState("");
  const debounced = useDebounced(search.trim(), 250);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [batch, setBatch] = useState<{ result: BatchResult<unknown>; verb: string } | null>(null);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [confirmVoid, setConfirmVoid] = useState(false);
  const canCreate = can("journals.create");
  const canPost = can("journals.post");

  const list = useQuery(
    desktop
      ? () =>
          desktop.ledger.journals.list({
            ...(status !== "all" ? { status } : {}),
            ...(scope !== "all" ? { sourceType: scope } : {}),
            ...(debounced ? { search: debounced } : {}),
            fromDate: period.fromDate,
            toDate: period.toDate,
            limit: 200,
          })
      : null,
    `${orgKey}:journals:${status}:${scope}:${debounced}:${period.fromDate}:${period.toDate}`,
  );
  const journals = list.data?.items ?? [];
  const vouchers = useMemo(() => groupVouchers(rows), [rows]);
  const entryReady = vouchers.length > 0 && vouchers.every((v) => v.problems.length === 0);

  const columns: GridColumn<Line>[] = [
    { key: "voucher", header: "Voucher", kind: "text", width: "7rem", placeholder: "JV-1" },
    { key: "date", header: "Date", kind: "date", width: "9.5rem" },
    { key: "accountId", header: "Account", kind: "entity", options: refs.accountOptions, loading: refs.loading, width: "16rem", placeholder: "Code or name", emptyState: "No matching account" },
    { key: "description", header: "Narration", kind: "text", placeholder: "Description" },
    { key: "debit", header: "Debit", kind: "money", width: "9rem" },
    { key: "credit", header: "Credit", kind: "money", width: "9rem" },
  ];

  /** New rows continue the voucher and date of the row above. */
  const createRow = () => {
    const last = rowsRef.current.at(-1)?.values;
    return blank(last?.voucher ?? "", last?.date ?? today());
  };

  const saveDrafts = async () => {
    if (!desktop || busy || !canCreate) return;
    if (!entryReady) {
      setRows((current) => current.map((row) => {
        const voucher = vouchers.find((v) => v.rows[0]?.key === row.key);
        return { ...row, rowError: voucher?.problems.length ? `${voucher.key}: ${voucher.problems.join(" ")}` : undefined };
      }));
      return;
    }
    const payload: JournalVoucherInput[] = vouchers.map((v) => {
      const narration = v.rows.find((r) => r.values.description?.trim())?.values.description?.trim() ?? v.key;
      return {
        transactionDate: v.date,
        postingDate: v.date,
        description: narration,
        reference: v.key.startsWith("#") ? null : v.key,
        lines: v.rows.map((r) => ({
          accountId: r.values.accountId!,
          debit: isZero(r.values.debit) ? "0" : r.values.debit!,
          credit: isZero(r.values.credit) ? "0" : r.values.credit!,
          description: r.values.description?.trim() || null,
        })),
      };
    });
    setBusy(true);
    const result = await desktop.ledger.journals.createBatch(payload);
    setBusy(false);
    if (!result.ok) return setFailure(result.error);
    const failedKeys = new Map<string, string>();
    for (const row of result.data.results)
      if (!row.ok) failedKeys.set(vouchers[row.index]!.rows[0]!.key, `${vouchers[row.index]!.key}: ${row.error?.message ?? "Not saved."}`);
    const keep = new Set(result.data.results.filter((r) => !r.ok).flatMap((r) => vouchers[r.index]!.rows.map((row) => row.key)));
    const remaining = rows.filter((row) => keep.has(row.key)).map((row) => ({ ...row, rowError: failedKeys.get(row.key) }));
    setRows(remaining.length ? remaining : [newGridRow(blank(nextVoucher(vouchers), vouchers.at(-1)?.date ?? today()))]);
    setBatch({ result: result.data, verb: "saved as draft" });
    setStatus("draft");
    list.reload();
  };

  const postSelected = async () => {
    if (!desktop || busy || !canPost || selected.size === 0) return;
    setBusy(true);
    const result = await desktop.ledger.journals.postBatch([...selected]);
    setBusy(false);
    if (!result.ok) return setFailure(result.error);
    setBatch({ result: result.data, verb: "posted" });
    setSelected(new Set(result.data.results.filter((r) => !r.ok).map((r) => [...selected][r.index]!)));
    list.reload();
  };

  const voidSelected = async () => {
    if (!desktop) return;
    setBusy(true);
    let voided = 0;
    for (const id of selected) {
      const result = await desktop.ledger.journals.voidDraft(id);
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

  const drafts = journals.filter((j) => j.status === "draft");
  const toggle = (id: string, on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const tableColumns: DataTableColumn<JournalSummary>[] = [
    {
      key: "select",
      header: "",
      width: "2.75rem",
      render: (j) => (j.status === "draft" && canPost ? <SelectBox checked={selected.has(j.id)} onChange={(on) => toggle(j.id, on)} label={`Select ${entryLabel(j.entryNumber)}`} /> : null),
    },
    { key: "date", header: "Date", value: (j) => j.transactionDate, render: (j) => shortDate(j.transactionDate), sortable: true, width: "8.75rem" },
    { key: "entry", header: "Entry", value: (j) => entryLabel(j.entryNumber), sortable: true, width: "8rem" },
    { key: "reference", header: "Reference", value: (j) => j.reference ?? "", width: "8rem" },
    { key: "narration", header: "Narration", value: (j) => j.description ?? "" },
    { key: "source", header: "Source", value: (j) => sourceLabel(j.sourceType), width: "6.5rem" },
    { key: "debit", header: "Debit", numeric: true, value: (j) => j.totalDebit, render: (j) => money(j.totalDebit), width: "9rem" },
    { key: "credit", header: "Credit", numeric: true, value: (j) => j.totalCredit, render: (j) => money(j.totalCredit), width: "9rem" },
    { key: "status", header: "Status", value: (j) => j.status, render: (j) => <EntryStatus status={j.status} />, width: "7rem" },
  ];

  const totalDebit = sum(vouchers.map((v) => v.debit));
  const totalCredit = sum(vouchers.map((v) => v.credit));
  const outOfBalance = vouchers.filter((v) => !isZero(subtract(v.debit, v.credit))).length;

  return (
    <div onKeyDown={onKeyDown}>
      <BooksPage
        title="Journal"
        actions={
          <>
            {canCreate ? <Button variant="secondary" size="sm" onClick={() => void saveDrafts()} disabled={busy || vouchers.length === 0} title="Ctrl+S">Save drafts</Button> : null}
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
            title="Voucher entry"
            aside={<span className="books-hint">Rows with the same voucher number form one journal. Tab or Enter moves on; Enter on the last cell adds a line.</span>}
          >
            <TransactionGrid
              label="Journal voucher entry"
              columns={columns}
              rows={rows}
              onChange={setRows}
              createRow={createRow}
              addRowLabel="Add line"
              minWidth="880px"
              footer={
                <>
                  <span>{vouchers.length} voucher{vouchers.length === 1 ? "" : "s"}</span>
                  {outOfBalance ? <span className="books-warning">{outOfBalance} out of balance</span> : vouchers.length ? <span className="books-ok">Balanced</span> : null}
                  <span className="grid__total">Dr {money(totalDebit)}</span>
                  <span className="grid__total">Cr {money(totalCredit)}</span>
                </>
              }
            />
          </Section>
        ) : null}
        <Section
          title="Journals"
          aside={
            <div className="books-filters">
              <SelectInput label="Status" hideLabel value={status} onChange={(v) => { setStatus((v ?? "all") as JournalStatus | "all"); setSelected(new Set()); }} options={[{ value: "draft", label: "Drafts" }, { value: "posted", label: "Posted" }, { value: "all", label: "All statuses" }]} />
              <SelectInput label="Source" hideLabel value={scope} onChange={(v) => setScope((v ?? "all") as "manual_journal" | "all")} options={[{ value: "manual_journal", label: "Manual journals" }, { value: "all", label: "All sources" }]} />
              <SearchInput label="Search journals" placeholder="Entry, reference or narration" value={search} onChange={setSearch} />
              {canPost && drafts.length ? (
                <>
                  <Button variant="ghost" size="sm" onClick={() => setSelected(new Set(drafts.map((d) => d.id)))}>Select all drafts</Button>
                  <Button variant="ghost" size="sm" disabled={selected.size === 0 || busy} onClick={() => setConfirmVoid(true)}>Void selected</Button>
                </>
              ) : null}
            </div>
          }
        >
          {list.status === "error" ? (
            <LoadOrError status={list.status} error={list.error} onRetry={list.reload} noun="journals" />
          ) : (
            <DataTable
              label="Journals"
              columns={tableColumns}
              rows={journals}
              rowKey={(j) => j.id}
              onActivate={(id) => navigate(recordRoute("journal", id))}
              loading={list.status === "loading"}
              emptyState={<EmptyState title="No journals in this period" text={`${shortDate(period.fromDate)} to ${shortDate(period.toDate)}. Change the working period in the top bar to see other dates.`} size="compact" />}
            />
          )}
          {list.data?.hasMore ? <p className="books-hint">Showing the first 200. Narrow the working period or search.</p> : null}
        </Section>
      </BooksPage>
      <ConfirmationDialog
        open={confirmVoid}
        title={`Void ${selected.size} draft${selected.size === 1 ? "" : "s"}?`}
        description="Voided drafts leave the working list and can never be posted. Their history is kept."
        confirmLabel="Void"
        destructive
        busy={busy}
        onConfirm={() => void voidSelected()}
        onCancel={() => setConfirmVoid(false)}
      />
    </div>
  );
}

function nextVoucher(vouchers: Voucher[]): string {
  const last = vouchers.at(-1)?.key ?? "JV-0";
  const match = /^(.*?)(\d+)$/.exec(last);
  return match ? `${match[1]}${Number(match[2]) + 1}` : "";
}

const SOURCE_ROUTES: Record<string, "sales" | "purchases"> = { invoice: "sales", bill: "purchases" };

function JournalDetailView({ id }: { id: string }) {
  const desktop = useDesktop();
  const { can } = useIdentity();
  const query = useQuery(desktop ? () => desktop.ledger.journals.get(id) : null, `journal:${id}`);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiError | string | null>(null);
  const [reversing, setReversing] = useState(false);
  const [reason, setReason] = useState("");
  const [reverseDate, setReverseDate] = useState(today());
  const back = () => navigate(moduleRoute("journal"));

  if (query.status !== "ready" || !query.data)
    return (
      <div className="page">
        <RecordHeader title="Journal" back={{ label: "Journal", onSelect: back }} />
        <div className="books-body"><LoadOrError status={query.status} error={query.error} onRetry={query.reload} noun="journal" /></div>
      </div>
    );
  const journal = query.data;
  const post = async () => {
    if (!desktop) return;
    setBusy(true);
    const result = await desktop.ledger.journals.postBatch([journal.id]);
    setBusy(false);
    if (!result.ok) return setFailure(result.error);
    const row = result.data.results[0];
    if (row && !row.ok) return setFailure(row.error?.message ?? "The journal was not posted.");
    query.reload();
  };
  const voidDraft = async () => {
    if (!desktop) return;
    setBusy(true);
    const result = await desktop.ledger.journals.voidDraft(journal.id);
    setBusy(false);
    if (!result.ok) return setFailure(result.error);
    query.reload();
  };
  const reverse = async () => {
    if (!desktop || !reason.trim()) return;
    setBusy(true);
    const result = await desktop.ledger.journals.reverse({ id: journal.id, postingDate: reverseDate, reason: reason.trim() });
    setBusy(false);
    setReversing(false);
    if (!result.ok) return setFailure(result.error);
    navigate(recordRoute("journal", result.data.journalId));
  };
  const sourceRoute = SOURCE_ROUTES[journal.sourceType];
  const manual = journal.sourceType === "manual_journal";

  return (
    <div className="page">
      <RecordHeader
        title={`${entryLabel(journal.entryNumber)}${journal.reference ? ` · ${journal.reference}` : ""}`}
        subtitle={journal.description ?? undefined}
        status={<EntryStatus status={journal.status} />}
        back={{ label: "Journal", onSelect: back }}
        meta={
          <span className="books-meta">
            Date {shortDate(journal.transactionDate)} · Posting {shortDate(journal.postingDate)} · Source {sourceLabel(journal.sourceType)}
            {sourceRoute && journal.sourceId ? <> · <a href={recordRoute(sourceRoute, journal.sourceId)}>Open {sourceLabel(journal.sourceType).toLowerCase()}</a></> : null}
            {journal.reversalOfId ? <> · Reverses <a href={recordRoute("journal", journal.reversalOfId)}>original entry</a></> : null}
            {journal.reversedBy ? <> · Reversed by <a href={recordRoute("journal", journal.reversedBy.id)}>{entryLabel(journal.reversedBy.entryNumber)}</a></> : null}
          </span>
        }
        actions={
          <div className="record-toolbar">
            {manual && journal.status === "draft" && can("journals.create") ? <Button variant="secondary" size="sm" disabled={busy} onClick={() => void voidDraft()}>Void draft</Button> : null}
            {manual && journal.status === "draft" && can("journals.post") ? <Button variant="primary" size="sm" disabled={busy} onClick={() => void post()}>Post</Button> : null}
            {journal.status === "posted" && !journal.reversedBy && !journal.reversalOfId && can("journals.reverse") ? <Button variant="secondary" size="sm" disabled={busy} onClick={() => setReversing(true)}>Reverse…</Button> : null}
          </div>
        }
      />
      <div className="books-body">
        {failure ? <ErrorNotice error={failure} onDismiss={() => setFailure(null)} /> : null}
        <table className="ledger-table" aria-label="Journal lines">
          <thead>
            <tr><th>Account</th><th>Description</th><th className="num">Debit</th><th className="num">Credit</th></tr>
          </thead>
          <tbody>
            {journal.lines.map((line) => (
              <tr key={line.id}>
                <td><a href={recordRoute("ledger", line.accountId)}>{line.accountCode} — {line.accountName}</a></td>
                <td>{line.description ?? ""}</td>
                <td className="num">{amount(line.debit)}</td>
                <td className="num">{amount(line.credit)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan={2}>Total</td><td className="num"><Money value={journal.totalDebit} strong /></td><td className="num"><Money value={journal.totalCredit} strong /></td></tr>
          </tfoot>
        </table>
      </div>
      <Dialog
        open={reversing}
        onClose={() => setReversing(false)}
        title="Reverse journal"
        description="A reversal posts an equal and opposite entry. The original stays in the books."
        dismissible
        footer={
          <>
            <Button variant="secondary" onClick={() => setReversing(false)} disabled={busy}>Cancel</Button>
            <Button variant="primary" onClick={() => void reverse()} disabled={busy || !reason.trim()}>Post reversal</Button>
          </>
        }
      >
        <div className="identity-form">
          <DateInput label="Reversal date" value={reverseDate} onChange={setReverseDate} required />
          <TextInput label="Reason" value={reason} onChange={setReason} required maxLength={2000} />
        </div>
      </Dialog>
    </div>
  );
}
