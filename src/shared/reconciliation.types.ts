import type { Result } from "./ipc.types";

/**
 * Bank reconciliation, as the accounting service exposes it
 * (accountant-api: src/modules/bank-reconciliation). A bank statement is the
 * bank's own evidence; reconciliation compares it with posted ledger lines on
 * the bank account's ledger account. Nothing here creates accounting entries.
 */

export type DateBasis = "posting_date" | "transaction_date";
export type Direction = "inflow" | "outflow";

/** A statement period imported for one bank account. Immutable once imported. */
export interface BankStatement {
  id: string;
  bankAccountId: string;
  statementReference: string;
  periodStart: string;
  periodEnd: string;
  openingBalance: string;
  closingBalance: string;
  currencyCode: string;
}

/** A reconciliation of one statement (one per statement). */
export interface ReconciliationListItem extends BankStatement {
  sessionId: string;
  status: "in_progress" | "completed";
  dateBasis: DateBasis;
}

/** One line of the bank's statement. */
export interface StatementLine {
  id: string;
  transactionDate: string;
  valueDate: string | null;
  description: string;
  reference: string | null;
  amount: string;
  direction: Direction;
  /** Why this line needs a person, e.g. it arrived without a bank id. */
  reviewReasons: string[];
  matchId: string | null;
  matchSessionId: string | null;
}

export interface BankStatementDetail extends BankStatement {
  transactions: StatementLine[];
}

/** A posted ledger line on the bank account's ledger account. */
export interface LedgerLine {
  id: string;
  /** The date the reconciliation compares (posting or transaction date). */
  reportDate: string;
  amount: string;
  direction: Direction;
  reference: string | null;
  description: string | null;
  sourceType: string;
  isReversal: boolean;
  matchId: string | null;
  matchSessionId: string | null;
}

export interface ReconciliationMatch {
  id: string;
  bankTransactionId: string;
  journalLineId: string;
  matchType: string;
  matchedAmount: string;
  status: "active" | "removed";
  matchedAt: string;
  reason: string | null;
  removedAt: string | null;
  removalReason: string | null;
}

/** A statement line the service could not match automatically, and why. */
export interface ReviewItem {
  bankTransactionId: string;
  reasons: string[];
}

export interface ReconciliationSummary {
  id: string;
  bankStatementId: string;
  bankAccountId: string;
  currencyCode: string;
  periodStart: string;
  periodEnd: string;
  dateBasis: DateBasis;
  status: "in_progress" | "completed";
  statementOpeningBalance: string;
  statementClosingBalance: string;
  ledgerOpeningBalance: string;
  ledgerClosingBalance: string;
  /** statement opening − ledger opening */
  openingDifference: string;
  /** statement closing − ledger closing */
  difference: string;
  /** statement opening + statement lines − statement closing */
  statementActivityDifference: string;
  matchedItems: ReconciliationMatch[];
  matchHistory: ReconciliationMatch[];
  unmatchedBankItems: StatementLine[];
  unmatchedLedgerItems: LedgerLine[];
  reviewRequiredItems: ReviewItem[];
  satisfiesStrictCriteria: boolean;
  /** Null until the company's completion rule is configured on the server. */
  completionPolicy: string | null;
  canComplete: boolean;
  isReconciled: boolean;
  changedSinceCompletion: boolean;
  completedAt: string | null;
  reviewReasons: string[];
}

export interface MatchCandidate extends LedgerLine {
  /** The one line automatic matching would choose; false when a person must. */
  automaticEligible: boolean;
}

export interface MatchCandidates {
  bankTransactionId: string;
  status: "exact_available" | "requires_review" | "already_matched";
  reviewReasons: string[];
  candidates: MatchCandidate[];
}

export interface StatementImportLine {
  transactionDate: string;
  valueDate: string | null;
  description: string;
  reference: string | null;
  /** The bank's own transaction id, when the statement shows one. */
  externalTransactionId: string | null;
  /** Positive amount; direction says which way the money went. */
  amount: string;
  direction: Direction;
}

export interface StatementImportInput {
  /** Idempotency key: retrying the same import never imports it twice. */
  requestId: string;
  bankAccountId: string;
  statementReference: string;
  periodStart: string;
  periodEnd: string;
  openingBalance: string;
  closingBalance: string;
  currencyCode: string;
  lines: StatementImportLine[];
}

export interface StatementImportResult {
  accepted: boolean;
  statementId: string | null;
  totalRows: number;
  /** Row numbers are 1-based positions in the submitted lines. */
  errors: { row: number; code: string; fields: string[] }[];
  reviewRows: number[];
}

export interface StartReconciliationInput {
  bankStatementId: string;
  dateBasis: DateBasis;
}
export interface MatchInput {
  reconciliationId: string;
  bankTransactionId: string;
  journalLineId: string;
  reason: string;
}
export interface UnmatchInput {
  reconciliationId: string;
  matchId: string;
  reason: string;
}
export interface CandidatesInput {
  reconciliationId: string;
  bankTransactionId: string;
}

export interface ReconciliationApi {
  statements(bankAccountId: string): Promise<Result<BankStatement[]>>;
  statement(id: string): Promise<Result<BankStatementDetail>>;
  importStatement(
    input: StatementImportInput,
  ): Promise<Result<StatementImportResult>>;
  list(bankAccountId: string): Promise<Result<ReconciliationListItem[]>>;
  start(input: StartReconciliationInput): Promise<Result<{ id: string }>>;
  get(id: string): Promise<Result<ReconciliationSummary>>;
  candidates(input: CandidatesInput): Promise<Result<MatchCandidates>>;
  match(input: MatchInput): Promise<Result<{ id: string }>>;
  unmatch(input: UnmatchInput): Promise<Result<{ id: string }>>;
  autoMatch(
    id: string,
  ): Promise<Result<{ created: number; needsReview: number }>>;
  complete(id: string): Promise<Result<ReconciliationSummary>>;
}
