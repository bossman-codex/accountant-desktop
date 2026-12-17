import type { Result } from "../shared/ipc.types";
import type {
  CandidatesInput,
  MatchInput,
  StartReconciliationInput,
  StatementImportInput,
  StatementImportLine,
  UnmatchInput,
} from "../shared/reconciliation.types";
import { INPUT_INVALID } from "./identity-input";

/*
 * Shapes the renderer may send for bank reconciliation. Anything else is
 * refused before it reaches the HTTP client; the accounting service validates
 * again and stays the authority on every rule.
 */

type Obj = Record<string, unknown>;
const object = (v: unknown): v is Obj =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const date = (v: unknown): v is string => typeof v === "string" && DATE.test(v);
const POSITIVE = /^(0|[1-9]\d{0,15})(\.\d{1,4})?$/;
const SIGNED = /^-?(0|[1-9]\d{0,15})(\.\d{1,4})?$/;
const label = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.trim().length > 0 && v.length <= max;
const optionalLabel = (v: unknown, max: number) =>
  v === null || v === undefined || v === "" || label(v, max);
const orNull = (v: unknown) =>
  typeof v === "string" && v.trim() !== "" ? v.trim() : null;
const invalid = <T>(): Result<T> => ({ ok: false, error: INPUT_INVALID });

export const MAX_STATEMENT_LINES = 100;

function line(v: unknown): StatementImportLine | null {
  if (
    !object(v) ||
    !date(v.transactionDate) ||
    !(v.valueDate === null || v.valueDate === undefined || date(v.valueDate)) ||
    !label(v.description, 500) ||
    !optionalLabel(v.reference, 200) ||
    !optionalLabel(v.externalTransactionId, 200) ||
    typeof v.amount !== "string" ||
    !POSITIVE.test(v.amount) ||
    /^0(\.0+)?$/.test(v.amount) ||
    (v.direction !== "inflow" && v.direction !== "outflow")
  )
    return null;
  return {
    transactionDate: v.transactionDate,
    valueDate: typeof v.valueDate === "string" ? v.valueDate : null,
    description: v.description.trim(),
    reference: orNull(v.reference),
    externalTransactionId: orNull(v.externalTransactionId),
    amount: v.amount,
    direction: v.direction,
  };
}

export function parseStatementImport(
  v: unknown,
): Result<StatementImportInput> {
  if (
    !object(v) ||
    !uuid(v.requestId) ||
    !uuid(v.bankAccountId) ||
    !label(v.statementReference, 200) ||
    !date(v.periodStart) ||
    !date(v.periodEnd) ||
    v.periodStart > v.periodEnd ||
    typeof v.openingBalance !== "string" ||
    !SIGNED.test(v.openingBalance) ||
    typeof v.closingBalance !== "string" ||
    !SIGNED.test(v.closingBalance) ||
    typeof v.currencyCode !== "string" ||
    !/^[A-Z]{3}$/.test(v.currencyCode) ||
    !Array.isArray(v.lines) ||
    v.lines.length > MAX_STATEMENT_LINES
  )
    return invalid();
  const lines = v.lines.map(line);
  if (lines.some((l) => l === null)) return invalid();
  return {
    ok: true,
    data: {
      requestId: v.requestId,
      bankAccountId: v.bankAccountId,
      statementReference: v.statementReference.trim(),
      periodStart: v.periodStart,
      periodEnd: v.periodEnd,
      openingBalance: v.openingBalance,
      closingBalance: v.closingBalance,
      currencyCode: v.currencyCode,
      lines: lines as StatementImportLine[],
    },
  };
}

export function parseStartReconciliation(
  v: unknown,
): Result<StartReconciliationInput> {
  if (
    !object(v) ||
    !uuid(v.bankStatementId) ||
    (v.dateBasis !== "posting_date" && v.dateBasis !== "transaction_date")
  )
    return invalid();
  return {
    ok: true,
    data: { bankStatementId: v.bankStatementId, dateBasis: v.dateBasis },
  };
}

export function parseCandidates(v: unknown): Result<CandidatesInput> {
  if (!object(v) || !uuid(v.reconciliationId) || !uuid(v.bankTransactionId))
    return invalid();
  return {
    ok: true,
    data: {
      reconciliationId: v.reconciliationId,
      bankTransactionId: v.bankTransactionId,
    },
  };
}

export function parseMatch(v: unknown): Result<MatchInput> {
  if (
    !object(v) ||
    !uuid(v.reconciliationId) ||
    !uuid(v.bankTransactionId) ||
    !uuid(v.journalLineId) ||
    !label(v.reason, 1000)
  )
    return invalid();
  return {
    ok: true,
    data: {
      reconciliationId: v.reconciliationId,
      bankTransactionId: v.bankTransactionId,
      journalLineId: v.journalLineId,
      reason: v.reason.trim(),
    },
  };
}

export function parseUnmatch(v: unknown): Result<UnmatchInput> {
  if (
    !object(v) ||
    !uuid(v.reconciliationId) ||
    !uuid(v.matchId) ||
    !label(v.reason, 1000)
  )
    return invalid();
  return {
    ok: true,
    data: {
      reconciliationId: v.reconciliationId,
      matchId: v.matchId,
      reason: v.reason.trim(),
    },
  };
}
