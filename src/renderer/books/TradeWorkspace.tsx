import { useEffect, useState } from "react";
import type { ApiError } from "../../shared/ipc.types";
import type {
  TradeDocumentSummary,
  TradeKind,
  TradeStatus,
} from "../../shared/ledger.types";
import { useIdentity } from "../app/identity";
import { useBranches } from "../app/branches";
import { moduleRoute, navigate, recordRoute } from "../app/router";
import { useWorkingPeriod } from "../app/working-period";
import { Button } from "../components/Button";
import { InlineNotice } from "../components/InlineNotice";
import { Dialog } from "../ui/Dialog";
import { RecordHeader } from "../ui/RecordHeader";
import { SearchInput } from "../ui/SearchInput";
import { SelectInput } from "../ui/SelectInput";
import { useToasts } from "../ui/Toasts";
import { TextInput } from "../ui/TextInput";
import type { DataTableColumn } from "../ui/DataTable";
import { describeMasterDataError } from "../master-data/errors";
import {
  EntryStatus,
  ErrorNotice,
  LoadOrError,
  Money,
  Section,
} from "./components";
import { isZero, money, paymentMethodLabel, shortDate } from "./format";
import { PaymentForm } from "./forms/CashForms";
import {
  PeriodRefusalNotice,
  isPeriodRefusal,
  type Refusal,
} from "./PeriodRefusal";
import { DocumentActions } from "./DocumentActions";
import { TradeDocumentForm } from "./forms/TradeDocumentForm";
import { RegisterPage } from "./RegisterPage";
import { useDebounced, useDesktop, useOrgKey, useQuery } from "./hooks";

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
  labels: { number: string; party: string; account: string; price: string };
}

export const SALES: KindConfig = {
  kind: "invoice",
  route: "sales",
  title: "Sales",
  document: "invoice",
  documents: "invoices",
  party: "Customer",
  partyPlural: "customers",
  accountHeader: "Income account",
  view: "invoices.view",
  create: "invoices.create",
  post: "invoices.post",
  labels: {
    number: "Invoice no",
    party: "Customer",
    account: "Income account",
    price: "Unit price",
  },
};
export const PURCHASES: KindConfig = {
  kind: "bill",
  route: "purchases",
  title: "Purchases",
  document: "bill",
  documents: "bills",
  party: "Supplier",
  partyPlural: "suppliers",
  accountHeader: "Expense account",
  view: "bills.view",
  create: "bills.create",
  post: "bills.post",
  labels: {
    number: "Supplier bill no",
    party: "Supplier",
    account: "Expense account",
    price: "Unit cost",
  },
};

export function TradeWorkspace({
  config,
  recordId,
  create = false,
}: {
  config: KindConfig;
  recordId?: string;
  create?: boolean;
}) {
  // A document that was saved but could not be issued says so on the document
  // itself, where it can be issued again.
  const [issueProblem, setIssueProblem] = useState<string | null>(null);
  const [issueRefusal, setIssueRefusal] = useState<Refusal | null>(null);
  const clear = () => {
    setIssueProblem(null);
    setIssueRefusal(null);
  };
  return recordId ? (
    <TradeDetail
      config={config}
      id={recordId}
      notice={issueRefusal ? null : issueProblem}
      initialRefusal={issueRefusal}
      onDismissNotice={clear}
    />
  ) : (
    <TradeRegister
      config={config}
      createRequested={create}
      onIssueProblem={(problem, refusal) => {
        setIssueProblem(problem);
        setIssueRefusal(refusal ?? null);
      }}
    />
  );
}

const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  approved: "Approved",
  posted: "Posted",
  partially_paid: "Part paid",
  paid: "Paid",
  voided: "Voided",
};

function TradeRegister({
  config,
  createRequested,
  onIssueProblem,
}: {
  config: KindConfig;
  createRequested: boolean;
  onIssueProblem: (message: string, refusal?: Refusal) => void;
}) {
  const desktop = useDesktop();
  const toasts = useToasts();
  const orgKey = useOrgKey();
  const { can } = useIdentity();
  const { selectedBranchId } = useBranches();
  const period = useWorkingPeriod();
  const [status, setStatus] = useState<TradeStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(createRequested);
  const [newParty, setNewParty] = useState<string | null>(null);
  const debounced = useDebounced(search.trim(), 250);

  const list = useQuery(
    desktop
      ? () =>
          desktop.ledger.documents.list({
            kind: config.kind,
            query: {
              ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
              ...(status !== "all" ? { status } : {}),
              ...(debounced ? { search: debounced } : {}),
              fromDate: period.fromDate,
              toDate: period.toDate,
              limit: 200,
            },
          })
      : null,
    `${orgKey}:${config.kind}:${status}:${debounced}:${period.fromDate}:${period.toDate}:${selectedBranchId ?? "all"}`,
  );
  const documents = list.data?.items ?? [];
  const canCreate = can(config.create) && !!desktop;

  useEffect(() => {
    if (createRequested && canCreate) setCreating(true);
  }, [createRequested, canCreate]);

  const columns: DataTableColumn<TradeDocumentSummary>[] = [
    {
      key: "date",
      header: "Date",
      width: "7rem",
      value: (d) => d.documentDate,
      render: (d) => shortDate(d.documentDate),
      sortable: true,
    },
    {
      key: "number",
      header: "Number",
      width: "8rem",
      value: (d) => d.number,
      sortable: true,
    },
    {
      key: "reference",
      header: config.labels.number,
      width: "8rem",
      value: (d) => d.reference ?? "",
    },
    {
      key: "party",
      header: config.party,
      value: (d) => d.partyName,
      sortable: true,
    },
    {
      key: "due",
      header: "Due",
      width: "7rem",
      value: (d) => d.dueDate,
      render: (d) => shortDate(d.dueDate),
      sortable: true,
    },
    {
      key: "total",
      header: "Total",
      numeric: true,
      width: "9rem",
      value: (d) => d.total,
      render: (d) => money(d.total),
    },
    {
      key: "paid",
      header: "Paid",
      numeric: true,
      width: "9rem",
      value: (d) => d.amountPaid,
      render: (d) => money(d.amountPaid),
    },
    {
      key: "balance",
      header: "Balance due",
      numeric: true,
      width: "9rem",
      value: (d) => d.balanceDue,
      render: (d) => money(d.balanceDue),
    },
    {
      key: "status",
      header: "Status",
      width: "7rem",
      value: (d) => d.status,
      render: (d) => <EntryStatus status={d.status} />,
    },
  ];

  if (creating)
    return (
      <>
        <TradeDocumentForm
          kind={config.kind}
          labels={{
            document:
              config.document.charAt(0).toUpperCase() +
              config.document.slice(1),
            party: config.party,
            account: config.accountHeader,
            price: config.labels.price,
            number: config.labels.number,
            reference:
              config.kind === "invoice"
                ? "Reference / PO"
                : config.labels.number,
            back: config.title,
          }}
          {...(can(`${config.partyPlural}.manage`)
            ? { onNewParty: () => setNewParty("") }
            : {})}
          onCancel={() => {
            setCreating(false);
            if (createRequested) navigate(moduleRoute(config.route));
          }}
          onSaved={(id, outcome) => {
            setCreating(false);
            list.reload();
            if (outcome.problem)
              onIssueProblem(outcome.problem, outcome.refusal);
            else
              toasts.confirm(
                outcome.issued
                  ? `${config.document.charAt(0).toUpperCase()}${config.document.slice(1)} issued`
                  : "Draft saved",
                outcome.issued
                  ? "It is now in the books."
                  : `You can edit this ${config.document} until it is issued.`,
              );
            if (id) navigate(recordRoute(config.route, id));
          }}
        />
        <QuickPartyDialog
          config={config}
          name={newParty}
          onClose={() => setNewParty(null)}
          onCreated={() => setNewParty(null)}
        />
      </>
    );

  return (
    <RegisterPage<TradeDocumentSummary>
      title={config.title}
      label={config.title === "Sales" ? "Invoices" : "Bills"}
      columns={columns}
      items={documents}
      itemId={(d) => d.id}
      loading={list.status === "loading"}
      error={
        list.status === "error" ? (
          <LoadOrError
            status={list.status}
            error={list.error}
            onRetry={list.reload}
            noun={config.documents}
          />
        ) : null
      }
      empty={`Nothing recorded from ${shortDate(period.fromDate)} to ${shortDate(period.toDate)}. Create your first ${config.document} to start tracking ${config.kind === "invoice" ? "customer balances" : "what the business owes"}.`}
      noResults={{
        term: debounced || null,
        filtered: status !== "all",
        onClear: () => {
          setSearch("");
          setStatus("all");
        },
      }}
      {...(canCreate
        ? {
            emptyAction: (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setCreating(true)}
              >
                New {config.document}
              </Button>
            ),
          }
        : {})}
      onOpen={(d) => navigate(recordRoute(config.route, d.id))}
      onChanged={list.reload}
      primary={
        canCreate ? (
          <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
            New {config.document}
          </Button>
        ) : null
      }
      filters={
        <div className="books-filters">
          <SelectInput
            label="Status"
            hideLabel
            value={status}
            onChange={(v) => setStatus((v ?? "all") as TradeStatus | "all")}
            options={[
              { value: "all", label: "All statuses" },
              { value: "draft", label: "Drafts" },
              { value: "posted", label: "Posted (unpaid)" },
              { value: "partially_paid", label: "Part paid" },
              { value: "paid", label: "Paid" },
            ]}
          />
          <SearchInput
            label={`Search ${config.documents}`}
            placeholder={`Number, ${config.party.toLowerCase()} or reference`}
            value={search}
            onChange={setSearch}
          />
        </div>
      }
      drafts={{
        isDraft: (d) => d.status === "draft",
        noun: [config.document, config.documents],
        canPost: can(config.post) && !!desktop,
        post: (ids) =>
          desktop!.ledger.documents.postBatch({ kind: config.kind, ids }),
        voidDraft: (id) =>
          desktop!.ledger.documents.voidDraft({ kind: config.kind, id }),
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

/** Creates a missing customer or supplier without leaving the register. */
function QuickPartyDialog({
  config,
  name,
  onClose,
  onCreated,
}: {
  config: KindConfig;
  name: string | null;
  onClose: () => void;
  onCreated: () => void;
}) {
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
    if (!desktop || !value.trim()) return;
    setBusy(true);
    const result =
      config.kind === "invoice"
        ? await desktop.customers.create({
            ...(code.trim() ? { customerCode: code.trim() } : {}),
            name: value.trim(),
          })
        : await desktop.suppliers.create({
            ...(code.trim() ? { supplierCode: code.trim() } : {}),
            name: value.trim(),
          });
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
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => void submit()}
            disabled={busy || !value.trim()}
          >
            Create
          </Button>
        </>
      }
    >
      <div className="identity-form">
        {error ? <InlineNotice tone="danger" title={error} /> : null}
        <TextInput
          label="Name"
          value={value}
          onChange={setValue}
          required
          maxLength={200}
        />
        <TextInput
          label={`${config.party} code`}
          value={code}
          onChange={setCode}
          maxLength={50}
          placeholder="Assigned automatically"
        />
      </div>
    </Dialog>
  );
}

function TradeDetail({
  config,
  id,
  notice = null,
  initialRefusal = null,
  onDismissNotice,
}: {
  config: KindConfig;
  id: string;
  /** Carried over from the form when issuing was refused. */
  notice?: string | null;
  /** The same refusal, whole, when the service explained why. */
  initialRefusal?: Refusal | null;
  onDismissNotice?: () => void;
}) {
  const desktop = useDesktop();
  const { can } = useIdentity();
  const toasts = useToasts();
  const query = useQuery(
    desktop
      ? () => desktop.ledger.documents.get({ kind: config.kind, id })
      : null,
    `${config.kind}:${id}`,
  );
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiError | string | null>(null);
  // A period refusal is explained, not just reported, so its code and facts are
  // kept rather than flattened to a sentence.
  const [refusal, setRefusal] = useState<Refusal | null>(initialRefusal);
  const [settling, setSettling] = useState(false);
  const back = () => navigate(moduleRoute(config.route));

  if (query.status !== "ready" || !query.data)
    return (
      <div className="page">
        <RecordHeader
          title={config.title}
          back={{ label: config.title, onSelect: back }}
        />
        <div className="books-body">
          <LoadOrError
            status={query.status}
            error={query.error}
            onRetry={query.reload}
            noun={config.document}
          />
        </div>
      </div>
    );
  const doc = query.data;
  // Money already received or sent can be recorded against a document that is
  // in the books and still owes something. The service decides the rest.
  const settleable =
    can("payments.create") &&
    !isZero(doc.balanceDue) &&
    ["posted", "partially_paid"].includes(doc.status);

  if (settling)
    return (
      <PaymentForm
        kind={
          config.kind === "invoice" ? "customer_receipt" : "supplier_payment"
        }
        from={{ partyId: doc.partyId, documentId: doc.id, back: doc.number }}
        onCancel={() => setSettling(false)}
        // Back to the document, with the service's own figures.
        onSaved={() => {
          setSettling(false);
          toasts.confirm(
            config.kind === "invoice" ? "Payment recorded" : "Supplier paid",
            `Recorded against ${doc.number}.`,
          );
          query.reload();
        }}
      />
    );

  const post = async () => {
    if (!desktop) return;
    setBusy(true);
    setRefusal(null);
    const result = await desktop.ledger.documents.postBatch({
      kind: config.kind,
      ids: [doc.id],
    });
    setBusy(false);
    if (!result.ok) {
      if (isPeriodRefusal(result.error)) return setRefusal(result.error);
      return setFailure(result.error);
    }
    const row = result.data.results[0];
    if (row && !row.ok) {
      if (row.error && isPeriodRefusal(row.error)) return setRefusal(row.error);
      return setFailure(row.error?.message ?? "Not posted.");
    }
    toasts.confirm(
      `${config.document.charAt(0).toUpperCase()}${config.document.slice(1)} issued`,
      `${doc.number} · ${money(doc.total)} is now in the books.`,
    );
    query.reload();
  };
  const submitForApproval = async () => {
    if (!desktop) return;
    setBusy(true);
    setFailure(null);
    const result = await desktop.controls.approvals.submit(config.kind, doc.id);
    setBusy(false);
    if (!result.ok) return setFailure(result.error);
    toasts.confirm(
      "Submitted for approval",
      `${doc.number} is waiting for an independent decision.`,
    );
    query.reload();
  };
  const voidDraft = async () => {
    if (!desktop) return;
    setBusy(true);
    const result = await desktop.ledger.documents.voidDraft({
      kind: config.kind,
      id: doc.id,
    });
    setBusy(false);
    if (!result.ok) return setFailure(result.error);
    toasts.note(
      "Draft voided",
      `${doc.number} will never be posted. Its history is kept.`,
    );
    query.reload();
  };

  return (
    <div className="page">
      <RecordHeader
        title={`${doc.number}${doc.reference ? ` · ${doc.reference}` : ""}`}
        subtitle={doc.partyName}
        status={
          <EntryStatus
            status={
              doc.approvalStatus === "awaiting_approval"
                ? "awaiting approval"
                : doc.status
            }
          />
        }
        back={{ label: config.title, onSelect: back }}
        meta={
          <span className="books-meta">
            Date {shortDate(doc.documentDate)} · Due {shortDate(doc.dueDate)} ·{" "}
            {doc.currencyCode}
            {doc.journalId ? (
              <>
                {" "}
                ·{" "}
                <a href={recordRoute("journal", doc.journalId)}>Open journal</a>
              </>
            ) : null}
            {" · "}
            <a href={recordRoute(config.partyPlural, doc.partyId)}>
              {config.party} account
            </a>
          </span>
        }
        actions={
          doc.status === "draft" ? (
            <div className="record-toolbar">
              {can(config.create) ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => void voidDraft()}
                >
                  Void draft
                </Button>
              ) : null}
              {doc.approvalRequired && doc.approvalStatus !== "approved" ? (
                doc.approvalStatus === "awaiting_approval" ? (
                  <span className="books-hint">Waiting for approval</span>
                ) : can(config.create) ? (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={busy}
                    onClick={() => void submitForApproval()}
                  >
                    Submit for approval
                  </Button>
                ) : null
              ) : can(config.post) ? (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={busy}
                  onClick={() => void post()}
                >
                  Post
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="record-toolbar">
              {settleable ? (
                // Money the business has already received or sent, recorded
                // against this document. Offered only while something is owed.
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setSettling(true)}
                >
                  {config.kind === "invoice"
                    ? "Receive payment"
                    : "Pay supplier"}
                </Button>
              ) : null}
              {/* Delivery, for an issued customer invoice only: a bill is the
                  supplier's own document, not one this business sends. */}
              {config.kind === "invoice" && doc.status !== "voided" ? (
                <DocumentActions
                  reference={{ kind: "invoice", id: doc.id }}
                  label="Invoice"
                />
              ) : null}
            </div>
          )
        }
      />
      <div className="books-body">
        {refusal ? (
          <PeriodRefusalNotice
            refusal={refusal}
            documentNoun={config.document}
            onDismiss={() => setRefusal(null)}
          />
        ) : null}
        {notice ? (
          <ErrorNotice error={notice} onDismiss={() => onDismissNotice?.()} />
        ) : null}
        {failure ? (
          <ErrorNotice error={failure} onDismiss={() => setFailure(null)} />
        ) : null}
        <table className="ledger-table" aria-label={`${config.document} lines`}>
          <thead>
            {/* A customer invoice shows what was sold, not which ledger
                account it lands in. A bill still names its expense account. */}
            <tr>
              <th>Description</th>
              {config.kind === "bill" ? <th>Account</th> : null}
              <th className="num">Qty</th>
              <th className="num">Unit price</th>
              <th className="num">Net</th>
              <th>Tax</th>
              <th className="num">Tax amount</th>
              <th className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {doc.lines.map((line) => (
              <tr key={line.id}>
                <td>{line.description}</td>
                {config.kind === "bill" ? (
                  <td>
                    <a href={recordRoute("ledger", line.accountId)}>
                      {line.accountCode} — {line.accountName}
                    </a>
                  </td>
                ) : null}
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
            <tr>
              <td colSpan={config.kind === "bill" ? 4 : 3}>Totals</td>
              <td className="num">
                <Money value={doc.subtotal} strong />
              </td>
              <td />
              <td className="num">
                <Money value={doc.taxTotal} strong />
              </td>
              <td className="num">
                <Money value={doc.total} strong />
              </td>
            </tr>
            <tr>
              <td colSpan={config.kind === "bill" ? 7 : 6}>Paid</td>
              <td className="num">
                <Money value={doc.amountPaid} />
              </td>
            </tr>
            <tr>
              <td colSpan={config.kind === "bill" ? 7 : 6}>Balance due</td>
              <td className="num">
                <Money value={doc.balanceDue} strong />
              </td>
            </tr>
          </tfoot>
        </table>
        {doc.allocations.length ? (
          <Section title="Payments applied">
            <table className="ledger-table" aria-label="Payments applied">
              <thead>
                <tr>
                  <th>Receipt</th>
                  <th>Date</th>
                  <th>Reference</th>
                  <th>Method</th>
                  <th className="num">Amount</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {doc.allocations.map((a) => (
                  <tr key={a.paymentId}>
                    <td>{a.receiptNumber ?? ""}</td>
                    <td>{shortDate(a.paymentDate)}</td>
                    <td>{a.reference ?? ""}</td>
                    <td>{paymentMethodLabel(a.paymentMethod)}</td>
                    <td className="num">{money(a.amount)}</td>
                    <td className="num">
                      {/* The receipt is its own document, reachable where the
                          payment is already shown. */}
                      {config.kind === "invoice" && a.receiptNumber ? (
                        <span className="record-toolbar record-toolbar--inline">
                          <DocumentActions
                            reference={{ kind: "receipt", id: a.paymentId }}
                            label="Receipt"
                          />
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        ) : null}
      </div>
    </div>
  );
}
