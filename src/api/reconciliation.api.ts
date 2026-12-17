import type { ApiClient } from "./client";
import { clientError } from "./errors";
import type {
  BankStatement,
  BankStatementDetail,
  CandidatesInput,
  DateBasis,
  Direction,
  LedgerLine,
  MatchCandidate,
  MatchCandidates,
  MatchInput,
  ReconciliationListItem,
  ReconciliationMatch,
  ReconciliationSummary,
  StartReconciliationInput,
  StatementImportInput,
  StatementImportResult,
  StatementLine,
  UnmatchInput,
} from "../shared/reconciliation.types";

/*
 * Bank reconciliation endpoints. Every response is checked field by field and
 * only what the screens need is carried into the renderer: internal ids stay as
 * keys, user ids and audit fingerprints are dropped.
 */

type Scope = () => string | null;
type Obj = Record<string, unknown>;
const object = (v: unknown): v is Obj =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const string = (v: unknown): v is string => typeof v === "string";
const text = (v: unknown): string | null => (string(v) ? v : null);
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter(string) : [];
const direction = (v: unknown): Direction => {
  if (v === "inflow" || v === "outflow") return v;
  throw new Error("Invalid direction");
};
const dateBasis = (v: unknown): DateBasis => {
  if (v === "posting_date" || v === "transaction_date") return v;
  throw new Error("Invalid date basis");
};
const needStrings = (v: Obj, keys: readonly string[], what: string) => {
  for (const key of keys) if (!string(v[key])) throw new Error(`Invalid ${what}`);
};
function envelope(v: unknown): unknown {
  if (!object(v) || !("data" in v)) throw new Error("Missing data envelope");
  return v.data;
}
const list = <T>(v: unknown, item: (x: unknown) => T): T[] => {
  if (!Array.isArray(v)) throw new Error("Expected a list");
  return v.map(item);
};

const STATEMENT_KEYS = [
  "id",
  "bankAccountId",
  "statementReference",
  "periodStart",
  "periodEnd",
  "openingBalance",
  "closingBalance",
  "currencyCode",
] as const;
function statement(v: unknown): BankStatement {
  if (!object(v)) throw new Error("Invalid statement");
  needStrings(v, STATEMENT_KEYS, "statement");
  return {
    id: v.id as string,
    bankAccountId: v.bankAccountId as string,
    statementReference: v.statementReference as string,
    periodStart: v.periodStart as string,
    periodEnd: v.periodEnd as string,
    openingBalance: v.openingBalance as string,
    closingBalance: v.closingBalance as string,
    currencyCode: v.currencyCode as string,
  };
}
function listItem(v: unknown): ReconciliationListItem {
  if (!object(v) || !string(v.sessionId)) throw new Error("Invalid session");
  return {
    ...statement(v),
    sessionId: v.sessionId,
    status: v.status === "completed" ? "completed" : "in_progress",
    dateBasis: dateBasis(v.dateBasis),
  };
}
function statementLine(v: unknown): StatementLine {
  if (!object(v)) throw new Error("Invalid statement line");
  needStrings(v, ["id", "transactionDate", "description", "amount"], "statement line");
  return {
    id: v.id as string,
    transactionDate: v.transactionDate as string,
    valueDate: text(v.valueDate),
    description: v.description as string,
    reference: text(v.reference),
    amount: v.amount as string,
    direction: direction(v.direction),
    reviewReasons: strings(v.reviewReasons),
    matchId: text(v.matchId),
    matchSessionId: text(v.matchSessionId),
  };
}
function ledgerLine(v: unknown): LedgerLine {
  if (!object(v)) throw new Error("Invalid ledger line");
  needStrings(v, ["id", "reportDate", "amount", "sourceType"], "ledger line");
  return {
    id: v.id as string,
    reportDate: v.reportDate as string,
    amount: v.amount as string,
    direction: direction(v.direction),
    reference: text(v.reference),
    description: text(v.description),
    sourceType: v.sourceType as string,
    isReversal: string(v.reversalOfId),
    matchId: text(v.matchId),
    matchSessionId: text(v.matchSessionId),
  };
}
function match(v: unknown): ReconciliationMatch {
  if (!object(v)) throw new Error("Invalid match");
  needStrings(
    v,
    ["id", "bankTransactionId", "journalLineId", "matchType", "matchedAmount"],
    "match",
  );
  return {
    id: v.id as string,
    bankTransactionId: v.bankTransactionId as string,
    journalLineId: v.journalLineId as string,
    matchType: v.matchType as string,
    matchedAmount: v.matchedAmount as string,
    status: v.status === "removed" ? "removed" : "active",
    matchedAt: text(v.matchedAt) ?? "",
    reason: text(v.reason),
    removedAt: text(v.removedAt),
    removalReason: text(v.removalReason),
  };
}
const MONEY_KEYS = [
  "statementOpeningBalance",
  "statementClosingBalance",
  "ledgerOpeningBalance",
  "ledgerClosingBalance",
  "openingDifference",
  "difference",
  "statementActivityDifference",
] as const;
function summary(v: unknown): ReconciliationSummary {
  if (!object(v)) throw new Error("Invalid reconciliation");
  needStrings(
    v,
    ["id", "bankStatementId", "bankAccountId", "currencyCode", "periodStart", "periodEnd", ...MONEY_KEYS],
    "reconciliation",
  );
  return {
    id: v.id as string,
    bankStatementId: v.bankStatementId as string,
    bankAccountId: v.bankAccountId as string,
    currencyCode: v.currencyCode as string,
    periodStart: v.periodStart as string,
    periodEnd: v.periodEnd as string,
    dateBasis: dateBasis(v.dateBasis),
    status: v.status === "completed" ? "completed" : "in_progress",
    statementOpeningBalance: v.statementOpeningBalance as string,
    statementClosingBalance: v.statementClosingBalance as string,
    ledgerOpeningBalance: v.ledgerOpeningBalance as string,
    ledgerClosingBalance: v.ledgerClosingBalance as string,
    openingDifference: v.openingDifference as string,
    difference: v.difference as string,
    statementActivityDifference: v.statementActivityDifference as string,
    matchedItems: list(v.matchedItems, match),
    matchHistory: list(v.matchHistory, match),
    unmatchedBankItems: list(v.unmatchedBankItems, statementLine),
    unmatchedLedgerItems: list(v.unmatchedLedgerItems, ledgerLine),
    reviewRequiredItems: list(v.reviewRequiredItems, (r) => {
      if (!object(r) || !string(r.bankTransactionId))
        throw new Error("Invalid review item");
      return { bankTransactionId: r.bankTransactionId, reasons: strings(r.reasons) };
    }),
    satisfiesStrictCriteria: v.satisfiesStrictCriteria === true,
    completionPolicy: text(v.completionPolicy),
    canComplete: v.canComplete === true,
    isReconciled: v.isReconciled === true,
    changedSinceCompletion: v.changedSinceCompletion === true,
    completedAt: text(v.completedAt),
    reviewReasons: strings(v.reviewReasons),
  };
}
function candidates(v: unknown): MatchCandidates {
  if (!object(v) || !string(v.bankTransactionId))
    throw new Error("Invalid candidates");
  const status =
    v.status === "exact_available" || v.status === "already_matched"
      ? v.status
      : "requires_review";
  return {
    bankTransactionId: v.bankTransactionId,
    status,
    reviewReasons: strings(v.reviewReasons),
    candidates: list(v.candidates, (c): MatchCandidate => ({
      ...ledgerLine(c),
      automaticEligible: object(c) && c.automaticEligible === true,
    })),
  };
}
function importResult(v: unknown): StatementImportResult {
  if (!object(v) || typeof v.accepted !== "boolean")
    throw new Error("Invalid import result");
  return {
    accepted: v.accepted,
    statementId: text(v.statementId),
    totalRows: Number(v.totalRows) || 0,
    errors: Array.isArray(v.errors)
      ? v.errors.filter(object).map((e) => ({
          row: Number(e.row) || 0,
          code: string(e.code) ? e.code : "BANK_TRANSACTION_INVALID",
          fields: strings(e.fields),
        }))
      : [],
    reviewRows: Array.isArray(v.reviewRows)
      ? v.reviewRows.map(Number).filter(Number.isInteger)
      : [],
  };
}
const idResult = (v: unknown): { id: string } => {
  const d = envelope(v);
  if (!object(d) || !string(d.id)) throw new Error("Invalid result");
  return { id: d.id };
};

export function reconciliationApi(client: ApiClient, scope: Scope) {
  const org = () => {
    const value = scope();
    if (!value)
      throw clientError(
        "ORGANIZATION_REQUIRED",
        "Choose a company to continue.",
        "validation",
      );
    return value;
  };
  const query = (values: Record<string, string> = {}) => ({
    organizationId: org(),
    ...values,
  });
  const post = <T>(path: string, parse: (v: unknown) => T, body: Obj = {}) =>
    client.request(path, parse, {
      method: "POST",
      body: { organizationId: org(), ...body },
    });
  return {
    statements: (bankAccountId: string) =>
      client.request(
        "/bank-statements",
        (v) => list(envelope(v), statement),
        { query: query({ bankAccountId, limit: "100" }) },
      ),
    statement: (id: string) =>
      client.request(
        `/bank-statements/${id}`,
        (v): BankStatementDetail => {
          const d = envelope(v);
          if (!object(d)) throw new Error("Invalid statement");
          return { ...statement(d), transactions: list(d.transactions, statementLine) };
        },
        { query: query() },
      ),
    importStatement: (input: StatementImportInput) =>
      post("/bank-statements/import", (v) => importResult(envelope(v)), {
        requestId: input.requestId,
        bankAccountId: input.bankAccountId,
        statementReference: input.statementReference,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        openingBalance: input.openingBalance,
        closingBalance: input.closingBalance,
        currencyCode: input.currencyCode,
        sourceType: "manual_json",
        rows: input.lines.map((line) => ({
          externalTransactionId: line.externalTransactionId,
          transactionDate: line.transactionDate,
          valueDate: line.valueDate,
          description: line.description,
          reference: line.reference,
          amount: line.amount,
          direction: line.direction,
          currencyCode: input.currencyCode,
        })),
      }),
    list: (bankAccountId: string) =>
      client.request(
        "/reconciliations",
        (v) => list(envelope(v), listItem),
        { query: query({ bankAccountId, limit: "100" }) },
      ),
    start: (input: StartReconciliationInput) =>
      post("/reconciliations", idResult, {
        bankStatementId: input.bankStatementId,
        dateBasis: input.dateBasis,
      }),
    get: (id: string) =>
      client.request(`/reconciliations/${id}`, (v) => summary(envelope(v)), {
        query: query(),
      }),
    candidates: (input: CandidatesInput) =>
      client.request(
        `/reconciliations/${input.reconciliationId}/transactions/${input.bankTransactionId}/candidates`,
        (v) => candidates(envelope(v)),
        { query: query() },
      ),
    match: (input: MatchInput) =>
      post(`/reconciliations/${input.reconciliationId}/match`, idResult, {
        bankTransactionId: input.bankTransactionId,
        journalLineId: input.journalLineId,
        reason: input.reason,
      }),
    unmatch: (input: UnmatchInput) =>
      post(`/reconciliations/${input.reconciliationId}/unmatch`, idResult, {
        matchId: input.matchId,
        reason: input.reason,
      }),
    autoMatch: (id: string) =>
      post(`/reconciliations/${id}/auto-match`, (v) => {
        const d = envelope(v);
        if (!object(d) || !Array.isArray(d.created) || !Array.isArray(d.review))
          throw new Error("Invalid auto-match result");
        return { created: d.created.length, needsReview: d.review.length };
      }),
    complete: (id: string) =>
      post(`/reconciliations/${id}/complete`, (v) => summary(envelope(v))),
  };
}
