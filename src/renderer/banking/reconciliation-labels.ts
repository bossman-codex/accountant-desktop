import type { ApiError } from "../../shared/ipc.types";
import type {
  DateBasis,
  Direction,
} from "../../shared/reconciliation.types";
import { describeMasterDataError } from "../master-data/errors";

/*
 * The only place reconciliation codes from the accounting service become
 * words. Unknown codes fall back to the shared wording, never the raw code.
 */

export const DATE_BASIS_LABELS: Record<DateBasis, string> = {
  posting_date: "Posting date",
  transaction_date: "Transaction date",
};

export const directionLabel = (d: Direction) =>
  d === "inflow" ? "Money in" : "Money out";

/** Why a statement line could not be matched automatically. */
const REVIEW_REASONS: Record<string, string> = {
  BANK_TRANSACTION_IDENTITY_UNCONFIRMED:
    "No bank transaction ID, so it is matched by hand",
  NO_EXACT_LEDGER_MATCH: "No ledger entry with the same date and amount",
  AMBIGUOUS_EXACT_MATCH: "More than one possible match",
  DIFFERENT_DATE_MANUAL_REVIEW: "Dates differ",
};

export const reviewReasonLabel = (code: string) =>
  REVIEW_REASONS[code] ?? "Needs review";

export const reviewSummary = (codes: readonly string[]) =>
  codes.map(reviewReasonLabel).join(" · ");

const MATCH_TYPES: Record<string, string> = {
  automatic_exact: "Automatic",
  manual: "Manual",
  manual_review: "Manual",
};
export const matchTypeLabel = (type: string) =>
  MATCH_TYPES[type] ?? (type.startsWith("automatic") ? "Automatic" : "Manual");

/** Import row problems, by the service's row error codes. */
export function importErrorText(error: {
  row: number;
  code: string;
  fields: readonly string[];
}): string {
  const line = `Line ${error.row}`;
  switch (error.code) {
    case "BANK_TRANSACTION_DUPLICATE":
      return `${line} is already on a statement imported for this account.`;
    case "BANK_TRANSACTION_OUTSIDE_PERIOD":
      return `${line} is dated outside the statement period.`;
    default:
      return error.fields.length
        ? `${line}: check ${error.fields.map(fieldLabel).join(", ")}.`
        : `${line} could not be read. Check its entries.`;
  }
}
const FIELD_LABELS: Record<string, string> = {
  transactionDate: "the date",
  valueDate: "the value date",
  description: "the description",
  reference: "the reference",
  amount: "the amount",
  direction: "money in or out",
  externalTransactionId: "the bank transaction ID",
  currencyCode: "the currency",
};
const fieldLabel = (field: string) => FIELD_LABELS[field] ?? field;

const MESSAGES: Record<string, string> = {
  RECONCILIATION_ACCESS_NOT_CONFIGURED:
    "Bank reconciliation is not available on this server.",
  RECONCILIATION_ACCESS_DENIED:
    "You don't have permission to do that in this company.",
  BANK_ACCOUNT_INACTIVE:
    "This bank account or its ledger account is inactive, so it can't be reconciled.",
  BANK_CURRENCY_MISMATCH:
    "Only statements in the company's currency can be reconciled.",
  BANK_LEDGER_MAPPING_AMBIGUOUS:
    "Another bank account posts to the same ledger account. Each bank account needs its own ledger account before it can be reconciled.",
  BANK_LEDGER_SOURCE_MISMATCH:
    "Some entries on this ledger account name a different bank account. They need to be reviewed before reconciling.",
  BANK_STATEMENT_NOT_FOUND: "This statement no longer exists in this company.",
  BANK_TRANSACTION_NOT_FOUND: "That statement line isn't part of this reconciliation.",
  BANK_IMPORT_REQUEST_CONFLICT:
    "This import was already sent with different details. Close the window and import again.",
  RECONCILIATION_NOT_FOUND: "This reconciliation no longer exists in this company.",
  RECONCILIATION_CONFLICT: "This statement already has a reconciliation.",
  RECONCILIATION_CLOSED: "This reconciliation is completed and can't be changed.",
  RECONCILIATION_IMMUTABLE: "This reconciliation is completed and can't be changed.",
  RECONCILIATION_ALREADY_MATCHED:
    "One of those lines has already been matched. Refresh and try again.",
  RECONCILIATION_AMOUNT_MISMATCH:
    "The statement line and the ledger entry must be the same amount, in the same direction.",
  RECONCILIATION_INVALID_CANDIDATE:
    "That ledger entry can't be matched to this line. Choose another.",
  RECONCILIATION_REASON_REQUIRED: "Enter a reason.",
  RECONCILIATION_MATCH_NOT_FOUND: "That match was already removed. Refresh to see the latest.",
  RECONCILIATION_SCOPE_TOO_LARGE:
    "This statement period has more than 5,000 ledger entries, which is more than one reconciliation can hold.",
  RECONCILIATION_COMPLETION_POLICY_REQUIRED:
    "Completing reconciliations is switched off until an accountant confirms the completion rule.",
  RECONCILIATION_UNRESOLVED_DIFFERENCE:
    "It can't be completed yet: every line must be matched and the balances must agree.",
};

export function describeReconciliationError(error: ApiError): string {
  return MESSAGES[error.code] ?? describeMasterDataError(error);
}
