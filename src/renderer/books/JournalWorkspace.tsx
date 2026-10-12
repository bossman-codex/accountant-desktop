import { useState } from "react";
import type {
  JournalStatus,
  JournalSummary,
  JournalVoucherInput,
} from "../../shared/ledger.types";
import type { ApiError } from "../../shared/ipc.types";
import { useIdentity } from "../app/identity";
import { useBranches } from "../app/branches";
import { moduleRoute, navigate, recordRoute } from "../app/router";
import { useWorkingPeriod } from "../app/working-period";
import { Button } from "../components/Button";
import { DateInput } from "../ui/DateInput";
import { Dialog } from "../ui/Dialog";
import { RecordHeader } from "../ui/RecordHeader";
import { SearchInput } from "../ui/SearchInput";
import { SelectInput } from "../ui/SelectInput";
import { TextInput } from "../ui/TextInput";
import type { DataTableColumn } from "../ui/DataTable";
import { EntryStatus, ErrorNotice, LoadOrError, Money } from "./components";
import { amount, shortDate, sourceLabel, today } from "./format";
import { JournalForm } from "./forms/JournalForm";
import { RegisterPage } from "./RegisterPage";
import { useDebounced, useDesktop, useOrgKey, useQuery } from "./hooks";

/** Shows J-<uuid> entry numbers compactly until the API issues sequential numbers. */
export const entryLabel = (entry: string) =>
  /^J-[0-9a-f-]{36}$/i.test(entry)
    ? `J-${entry.slice(2, 10).toUpperCase()}`
    : entry;

export function JournalWorkspace({ recordId }: { recordId?: string }) {
  return recordId ? <JournalDetailView id={recordId} /> : <JournalRegister />;
}

const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  approved: "Approved",
  posted: "Posted",
  voided: "Voided",
  reversed: "Reversed",
};

const REGISTER_COLUMNS: DataTableColumn<JournalSummary>[] = [
  {
    key: "date",
    header: "Date",
    width: "7rem",
    value: (j) => j.transactionDate,
    render: (j) => shortDate(j.transactionDate),
    sortable: true,
  },
  {
    key: "entry",
    header: "Entry",
    width: "8rem",
    value: (j) => j.entryNumber,
    render: (j) => entryLabel(j.entryNumber),
    sortable: true,
  },
  {
    key: "reference",
    header: "Voucher / ref",
    width: "9rem",
    value: (j) => j.reference ?? "",
  },
  { key: "narration", header: "Narration", value: (j) => j.description ?? "" },
  {
    key: "source",
    header: "Source",
    width: "7rem",
    value: (j) => sourceLabel(j.sourceType),
  },
  {
    key: "debit",
    header: "Debit",
    numeric: true,
    width: "9rem",
    value: (j) => j.totalDebit,
    render: (j) => amount(j.totalDebit),
  },
  {
    key: "credit",
    header: "Credit",
    numeric: true,
    width: "9rem",
    value: (j) => j.totalCredit,
    render: (j) => amount(j.totalCredit),
  },
  {
    key: "status",
    header: "Status",
    width: "7rem",
    value: (j) => j.status,
    render: (j) => <EntryStatus status={j.status} />,
  },
];

function JournalRegister() {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  const { can } = useIdentity();
  const { selectedBranchId } = useBranches();
  const period = useWorkingPeriod();
  const [status, setStatus] = useState<JournalStatus | "all">("all");
  const [scope, setScope] = useState<"manual_journal" | "all">(
    "manual_journal",
  );
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const debounced = useDebounced(search.trim(), 250);

  const list = useQuery(
    desktop
      ? () =>
          desktop.ledger.journals.list({
            ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
            ...(status !== "all" ? { status } : {}),
            ...(scope !== "all" ? { sourceType: scope } : {}),
            ...(debounced ? { search: debounced } : {}),
            fromDate: period.fromDate,
            toDate: period.toDate,
            limit: 200,
          })
      : null,
    `${orgKey}:journals:${status}:${scope}:${debounced}:${period.fromDate}:${period.toDate}:${selectedBranchId ?? "all"}`,
  );
  const journals = list.data?.items ?? [];
  const canCreate = can("journals.create") && !!desktop;

  if (creating)
    return (
      <JournalForm
        onCancel={() => setCreating(false)}
        onSaved={(id) => {
          setCreating(false);
          list.reload();
          if (id) navigate(recordRoute("journal", id));
        }}
      />
    );

  return (
    <RegisterPage<JournalSummary>
      title="Journal"
      label="Journals"
      columns={REGISTER_COLUMNS}
      items={journals}
      itemId={(j) => j.id}
      loading={list.status === "loading"}
      error={
        list.status === "error" ? (
          <LoadOrError
            status={list.status}
            error={list.error}
            onRetry={list.reload}
            noun="journals"
          />
        ) : null
      }
      empty={`No journals from ${shortDate(period.fromDate)} to ${shortDate(period.toDate)}.`}
      onOpen={(j) => navigate(recordRoute("journal", j.id))}
      onChanged={list.reload}
      primary={
        canCreate ? (
          <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
            New journal
          </Button>
        ) : null
      }
      filters={
        <div className="books-filters">
          <SelectInput
            label="Status"
            hideLabel
            value={status}
            onChange={(v) => setStatus((v ?? "all") as JournalStatus | "all")}
            options={[
              { value: "all", label: "All statuses" },
              { value: "draft", label: "Drafts" },
              { value: "posted", label: "Posted" },
            ]}
          />
          <SelectInput
            label="Source"
            hideLabel
            value={scope}
            onChange={(v) => setScope((v ?? "all") as "manual_journal" | "all")}
            options={[
              { value: "manual_journal", label: "Manual journals" },
              { value: "all", label: "All sources" },
            ]}
          />
          <SearchInput
            label="Search journals"
            placeholder="Entry, reference or narration"
            value={search}
            onChange={setSearch}
          />
        </div>
      }
      drafts={{
        isDraft: (j) =>
          j.status === "draft" && j.sourceType === "manual_journal",
        noun: ["journal", "journals"],
        canPost: can("journals.post") && !!desktop,
        post: (ids) => desktop!.ledger.journals.postBatch(ids),
        voidDraft: (id) => desktop!.ledger.journals.voidDraft(id),
      }}
      status={
        <>
          <span>
            {shortDate(period.fromDate)} to {shortDate(period.toDate)}
          </span>
          {list.data?.hasMore ? (
            <span>
              Showing the first 200. Narrow the working period or search.
            </span>
          ) : null}
        </>
      }
    />
  );
}

const SOURCE_ROUTES: Record<string, "sales" | "purchases"> = {
  invoice: "sales",
  bill: "purchases",
};

function JournalDetailView({ id }: { id: string }) {
  const desktop = useDesktop();
  const { can } = useIdentity();
  const query = useQuery(
    desktop ? () => desktop.ledger.journals.get(id) : null,
    `journal:${id}`,
  );
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiError | string | null>(null);
  const [reversing, setReversing] = useState(false);
  const [reason, setReason] = useState("");
  const [reverseDate, setReverseDate] = useState(today());
  const back = () => navigate(moduleRoute("journal"));

  if (query.status !== "ready" || !query.data)
    return (
      <div className="page">
        <RecordHeader
          title="Journal"
          back={{ label: "Journal", onSelect: back }}
        />
        <div className="books-body">
          <LoadOrError
            status={query.status}
            error={query.error}
            onRetry={query.reload}
            noun="journal"
          />
        </div>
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
    if (row && !row.ok)
      return setFailure(row.error?.message ?? "The journal was not posted.");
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
    const result = await desktop.ledger.journals.reverse({
      id: journal.id,
      postingDate: reverseDate,
      reason: reason.trim(),
    });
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
            Date {shortDate(journal.transactionDate)} · Posting{" "}
            {shortDate(journal.postingDate)} · Source{" "}
            {sourceLabel(journal.sourceType)}
            {sourceRoute && journal.sourceId ? (
              <>
                {" "}
                ·{" "}
                <a href={recordRoute(sourceRoute, journal.sourceId)}>
                  Open {sourceLabel(journal.sourceType).toLowerCase()}
                </a>
              </>
            ) : null}
            {journal.reversalOfId ? (
              <>
                {" "}
                · Reverses{" "}
                <a href={recordRoute("journal", journal.reversalOfId)}>
                  original entry
                </a>
              </>
            ) : null}
            {journal.reversedBy ? (
              <>
                {" "}
                · Reversed by{" "}
                <a href={recordRoute("journal", journal.reversedBy.id)}>
                  {entryLabel(journal.reversedBy.entryNumber)}
                </a>
              </>
            ) : null}
          </span>
        }
        actions={
          <div className="record-toolbar">
            {manual && journal.status === "draft" && can("journals.create") ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => void voidDraft()}
              >
                Void draft
              </Button>
            ) : null}
            {manual && journal.status === "draft" && can("journals.post") ? (
              <Button
                variant="primary"
                size="sm"
                disabled={busy}
                onClick={() => void post()}
              >
                Post
              </Button>
            ) : null}
            {journal.status === "posted" &&
            !journal.reversedBy &&
            !journal.reversalOfId &&
            can("journals.reverse") ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => setReversing(true)}
              >
                Reverse…
              </Button>
            ) : null}
          </div>
        }
      />
      <div className="books-body">
        {failure ? (
          <ErrorNotice error={failure} onDismiss={() => setFailure(null)} />
        ) : null}
        <table className="ledger-table" aria-label="Journal lines">
          <thead>
            <tr>
              <th>Account</th>
              <th>Description</th>
              <th className="num">Debit</th>
              <th className="num">Credit</th>
            </tr>
          </thead>
          <tbody>
            {journal.lines.map((line) => (
              <tr key={line.id}>
                <td>
                  <a href={recordRoute("ledger", line.accountId)}>
                    {line.accountCode} — {line.accountName}
                  </a>
                </td>
                <td>{line.description ?? ""}</td>
                <td className="num">{amount(line.debit)}</td>
                <td className="num">{amount(line.credit)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2}>Total</td>
              <td className="num">
                <Money value={journal.totalDebit} strong />
              </td>
              <td className="num">
                <Money value={journal.totalCredit} strong />
              </td>
            </tr>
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
            <Button
              variant="secondary"
              onClick={() => setReversing(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => void reverse()}
              disabled={busy || !reason.trim()}
            >
              Post reversal
            </Button>
          </>
        }
      >
        <div className="identity-form">
          <DateInput
            label="Reversal date"
            value={reverseDate}
            onChange={setReverseDate}
            required
          />
          <TextInput
            label="Reason"
            value={reason}
            onChange={setReason}
            required
            maxLength={2000}
          />
        </div>
      </Dialog>
    </div>
  );
}
