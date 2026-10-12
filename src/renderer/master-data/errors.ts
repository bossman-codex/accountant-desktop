import { describeIdentityError } from "../app/identity-errors";
import type { ApiError } from "../../shared/ipc.types";

/**
 * Product wording for master-data outcomes. Codes are the API's own
 * (customers, suppliers, accounts, banks, accounting-periods modules and the
 * shared accounting error normaliser). Unknown codes fall back to the shared
 * identity/transport mapping, never to the raw code.
 */
const MESSAGES: Record<string, string> = {
  CUSTOMER_CODE_EXISTS: "A customer with this code already exists.",
  SUPPLIER_CODE_EXISTS: "A supplier with this code already exists.",
  ACCOUNT_CODE_EXISTS: "An account with this code already exists.",
  ACCOUNTING_PERIOD_NAME_EXISTS:
    "An accounting period with this name already exists.",
  ACCOUNT_PARENT_NOT_FOUND:
    "Choose a parent account that exists in this company.",
  INVALID_ACCOUNTING_REFERENCE:
    "Choose an active ledger account in this company.",
  INVALID_ACCOUNTING_VALUE:
    "One of the values is not allowed. Check the entries and try again.",
  CUSTOMER_NOT_FOUND: "This customer no longer exists in this company.",
  SUPPLIER_NOT_FOUND: "This supplier no longer exists in this company.",
  ACCOUNT_NOT_FOUND: "This account no longer exists in this company.",
  BANK_ACCOUNT_NOT_FOUND: "This bank account no longer exists in this company.",
  ACCOUNTING_PERIOD_NOT_FOUND:
    "This accounting period no longer exists in this company.",
  ORGANIZATION_NOT_FOUND: "The company could not be found.",
  ACCOUNTING_CONFLICT: "Another change was made at the same time. Try again.",
  VALIDATION_ERROR: "Please check the entries and try again.",
  PERMISSION_DENIED: "You don't have permission to do that in this company.",
};

export function describeMasterDataError(error: ApiError): string {
  return MESSAGES[error.code] ?? describeIdentityError(error);
}

/** True when a failed request means the record cannot be found (404). */
export const isNotFound = (error: ApiError) => error.status === 404;

/** True when the user lacks permission (403); the session stays valid. */
export const isForbidden = (error: ApiError) => error.status === 403;
