// Typed wrappers for the books, ledger and report routes. Every call carries
// the active organization resolved in the main process (query for reads, body
// for writes) and checks the response envelope before anything reaches the
// renderer. Request ids for idempotent creates are generated here, never by
// the renderer.
import { randomUUID } from "node:crypto";
import type { ApiClient } from "./client";
import { clientError } from "./errors";
import type { OrganizationScope } from "./master-data.api";
import type {
  BatchResult,
  CreatedDocumentRef,
  ExpenseInput,
  ExpenseSummary,
  JournalDetail,
  JournalListQuery,
  JournalSummary,
  JournalVoucherInput,
  OpenDocument,
  Paged,
  PaymentInput,
  PaymentSummary,
  PostedRef,
  RecordedRef,
  ReportEnvelope,
  ReportRequest,
  TaxOption,
  TradeDocumentDetail,
  TradeDocumentInput,
  TradeDocumentSummary,
  TradeKind,
  TradeListQuery,
} from "../shared/ledger.types";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function data(value: unknown): Record<string, unknown> {
  if (!isObject(value) || !isObject(value.data))
    throw new Error("Missing data envelope");
  return value.data;
}

/** Rows must be objects carrying the listed string keys. */
function rows<T>(value: unknown, required: readonly string[]): T[] {
  if (!Array.isArray(value)) throw new Error("Expected rows");
  for (const row of value)
    if (!isObject(row) || required.some((key) => typeof row[key] !== "string"))
      throw new Error("Invalid row");
  return value as T[];
}

function paged<T>(
  value: unknown,
  key: string,
  required: readonly string[],
): Paged<T> {
  const payload = data(value);
  if (typeof payload.hasMore !== "boolean") throw new Error("Invalid page");
  return { items: rows<T>(payload[key], required), hasMore: payload.hasMore };
}

function batch<T>(value: unknown): BatchResult<T> {
  const payload = data(value);
  if (
    !Array.isArray(payload.results) ||
    typeof payload.succeeded !== "number" ||
    typeof payload.failed !== "number"
  )
    throw new Error("Invalid batch result");
  for (const row of payload.results)
    if (
      !isObject(row) ||
      typeof row.index !== "number" ||
      typeof row.ok !== "boolean"
    )
      throw new Error("Invalid batch row");
  return payload as unknown as BatchResult<T>;
}

function object<T>(value: unknown, required: readonly string[]): T {
  const payload = data(value);
  if (required.some((key) => typeof payload[key] !== "string"))
    throw new Error("Invalid record");
  return payload as T;
}

const query = (
  values: Record<string, string | number | boolean | undefined>,
) => {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(values))
    if (value !== undefined) out[key] = String(value);
  return out;
};

const TRADE_BASE: Record<TradeKind, string> = {
  invoice: "/invoices",
  bill: "/bills",
};
const SUMMARY_KEYS = [
  "id",
  "number",
  "partyId",
  "partyName",
  "documentDate",
  "dueDate",
  "status",
  "total",
  "balanceDue",
] as const;
const JOURNAL_KEYS = [
  "id",
  "entryNumber",
  "transactionDate",
  "sourceType",
  "status",
  "totalDebit",
  "totalCredit",
] as const;

const REPORT_PATHS: Record<ReportRequest["report"], string> = {
  "trial-balance": "/reports/trial-balance",
  "balance-sheet": "/reports/balance-sheet",
  "profit-loss": "/reports/profit-loss",
  "general-ledger": "/reports/general-ledger",
  "receivables-ageing": "/reports/accounts-receivable-ageing",
  "payables-ageing": "/reports/accounts-payable-ageing",
  "customer-statement": "/reports/customers/{party}/statement",
  "supplier-statement": "/reports/suppliers/{party}/statement",
  "tax-liabilities": "/reports/tax-liabilities",
};

/** Query parameters the API accepts for each report (dateBasis is always posting date). */
function reportQuery(
  request: ReportRequest,
): Record<string, string | number | boolean | undefined> {
  const branch = { branchId: request.branchId };
  switch (request.report) {
    case "trial-balance":
      return {
        ...branch,
        asOfDate: request.asOfDate,
        includeZeroBalances: request.includeZeroBalances,
      };
    case "balance-sheet":
    case "tax-liabilities":
      return { ...branch, asOfDate: request.asOfDate };
    case "profit-loss":
      return { ...branch, fromDate: request.fromDate, toDate: request.toDate };
    case "general-ledger":
      return {
        ...branch,
        fromDate: request.fromDate,
        toDate: request.toDate,
        accountId: request.accountId,
        limit: request.limit,
        offset: request.offset,
      };
    case "receivables-ageing":
    case "payables-ageing":
      return { ...branch, asOfDate: request.asOfDate, ageingBasis: "due_date" };
    case "customer-statement":
    case "supplier-statement":
      return {
        ...branch,
        fromDate: request.fromDate,
        toDate: request.toDate,
        limit: 500,
      };
  }
}

export function ledgerApi(client: ApiClient, scope: OrganizationScope) {
  const org = () => {
    const id = scope();
    if (!id)
      throw clientError(
        "ORGANIZATION_REQUIRED",
        "Choose a company to continue.",
        "validation",
      );
    return id;
  };
  const get = <T>(
    path: string,
    validate: (value: unknown) => T,
    values: Record<string, string | number | boolean | undefined> = {},
  ) =>
    client.request(path, validate, {
      query: { ...query(values), organizationId: org() },
    });
  const post = <T>(
    path: string,
    validate: (value: unknown) => T,
    body: Record<string, unknown>,
  ) =>
    client.request(path, validate, {
      method: "POST",
      body: { ...body, organizationId: org() },
    });

  return {
    journals: {
      list: (q: JournalListQuery) =>
        get(
          "/journals",
          (v) => paged<JournalSummary>(v, "journals", JOURNAL_KEYS),
          { ...q },
        ),
      get: (id: string) =>
        get(`/journals/${id}`, (v) => {
          const journal = object<JournalDetail>(v, JOURNAL_KEYS);
          rows(journal.lines, [
            "id",
            "debit",
            "credit",
            "accountId",
            "accountCode",
            "accountName",
          ]);
          return journal;
        }),
      createBatch: (vouchers: JournalVoucherInput[]) =>
        post("/journals/batch", (v) => batch<{ id: string }>(v), {
          rows: vouchers.map((voucher) => ({
            ...voucher,
            requestId: randomUUID(),
          })),
        }),
      postBatch: (ids: string[]) =>
        post("/journals/post-batch", (v) => batch<PostedRef>(v), { ids }),
      voidDraft: (id: string) =>
        post(
          `/journals/${id}/void`,
          (v) => object<{ id: string; status: "voided" }>(v, ["id", "status"]),
          {},
        ),
      reverse: (input: { id: string; postingDate: string; reason: string }) =>
        post(
          `/journals/${input.id}/reverse`,
          (v) => object<{ journalId: string }>(v, ["journalId"]),
          {
            postingDate: input.postingDate,
            reason: input.reason,
          },
        ),
    },
    documents: {
      list: (kind: TradeKind, q: TradeListQuery) =>
        get(
          TRADE_BASE[kind],
          (v) => paged<TradeDocumentSummary>(v, "documents", SUMMARY_KEYS),
          { ...q },
        ),
      get: (kind: TradeKind, id: string) =>
        get(`${TRADE_BASE[kind]}/${id}`, (v) => {
          const document = object<TradeDocumentDetail>(v, [
            ...SUMMARY_KEYS,
            "subtotal",
            "taxTotal",
          ]);
          if (typeof document.approvalRequired !== "boolean")
            throw new Error("Invalid approval requirement");
          rows(document.lines, [
            "id",
            "description",
            "quantity",
            "unitPrice",
            "total",
            "accountCode",
            "accountName",
          ]);
          if (!Array.isArray(document.allocations))
            throw new Error("Invalid allocations");
          return document;
        }),
      createBatch: (kind: TradeKind, documents: TradeDocumentInput[]) =>
        post(`${TRADE_BASE[kind]}/batch`, (v) => batch<CreatedDocumentRef>(v), {
          rows: documents,
        }),
      postBatch: (kind: TradeKind, ids: string[]) =>
        post(`${TRADE_BASE[kind]}/post-batch`, (v) => batch<PostedRef>(v), {
          ids,
        }),
      voidDraft: (kind: TradeKind, id: string) =>
        post(
          `${TRADE_BASE[kind]}/${id}/void`,
          (v) => object<{ id: string; status: "voided" }>(v, ["id", "status"]),
          {},
        ),
      open: (kind: TradeKind, partyId: string, branchId?: string) =>
        get(
          kind === "invoice"
            ? `/customers/${partyId}/open-invoices`
            : `/suppliers/${partyId}/open-bills`,
          (v) =>
            rows<OpenDocument>(data(v).documents, [
              "id",
              "number",
              "dueDate",
              "balanceDue",
            ]),
          { branchId },
        ),
      taxOptions: (kind: TradeKind, onDate: string) =>
        get(
          "/tax-options",
          (v) => rows<TaxOption>(data(v).options, ["id", "name", "taxCode"]),
          { documentType: kind, onDate },
        ),
    },
    payments: {
      list: (q: {
        paymentType?: string;
        branchId?: string;
        partyId?: string;
        fromDate?: string;
        toDate?: string;
        limit?: number;
        offset?: number;
      }) =>
        get(
          "/payments",
          (v) =>
            paged<PaymentSummary>(v, "payments", [
              "id",
              "paymentType",
              "paymentDate",
              "amount",
            ]),
          { ...q },
        ),
      record: ({ kind, ...input }: PaymentInput) =>
        post(
          kind === "customer_receipt"
            ? "/customer-receipts"
            : "/supplier-payments",
          (v) => {
            const result = data(v);
            if (
              typeof result.paymentId !== "string" ||
              !(
                typeof result.journalId === "string" ||
                result.journalId === null
              )
            )
              throw new Error("Invalid payment result");
            return {
              id: result.paymentId,
              journalId: result.journalId,
            } satisfies RecordedRef;
          },
          { ...input, requestId: randomUUID() },
        ),
    },
    expenses: {
      list: (q: {
        branchId?: string;
        fromDate?: string;
        toDate?: string;
        search?: string;
        limit?: number;
        offset?: number;
      }) =>
        get(
          "/expenses",
          (v) =>
            paged<ExpenseSummary>(v, "expenses", [
              "id",
              "expenseDate",
              "description",
              "total",
            ]),
          { ...q },
        ),
      record: (input: ExpenseInput) =>
        post(
          "/expenses",
          (v) => {
            const result = data(v);
            if (
              typeof result.expenseId !== "string" ||
              !(
                typeof result.journalId === "string" ||
                result.journalId === null
              )
            )
              throw new Error("Invalid expense result");
            return {
              id: result.expenseId,
              journalId: result.journalId,
            } satisfies RecordedRef;
          },
          { ...input, requestId: randomUUID() },
        ),
    },
    report: (request: ReportRequest) => {
      const path = REPORT_PATHS[request.report].replace(
        "{party}",
        "partyId" in request ? request.partyId : "",
      );
      return get(
        path,
        (v) => {
          const envelope = data(v);
          if (
            typeof envelope.currencyCode !== "string" ||
            !isObject(envelope.data) ||
            !Array.isArray(envelope.reviewReasons)
          )
            throw new Error("Invalid report");
          return envelope as unknown as ReportEnvelope<unknown>;
        },
        { ...reportQuery(request), dateBasis: "posting_date" },
      );
    },
  };
}

export type LedgerClientApi = ReturnType<typeof ledgerApi>;
