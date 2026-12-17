// Shape checks for master-data IPC arguments, mirroring the API's zod schemas
// (lengths, enums, ids). The renderer validates for UX; main re-checks before
// anything reaches the API; the API remains authoritative. organizationId is
// never accepted from the renderer.
import {
  ACCOUNT_TYPES,
  PERIOD_STATUSES,
  type AccountCreateInput,
  type AccountUpdateInput,
  type AccountingSettingsInput,
  type AccountListQuery,
  type BankAccountCreateInput,
  type BankAccountListQuery,
  type CompanyInput,
  type MemberUpdateInput,
  type InvitationInput,
  type CustomerCreateInput,
  type CustomerListQuery,
  type CustomerUpdateInput,
  type PeriodCreateInput,
  type PeriodListQuery,
  type SupplierCreateInput,
  type SupplierUpdateInput,
} from "../shared/master-data.types";
import type { Result } from "../shared/ipc.types";
import { INPUT_INVALID } from "./identity-input";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const invalid = <T>(): Result<T> => ({ ok: false, error: INPUT_INVALID });

class Shape {
  constructor(private readonly value: Record<string, unknown>) {}
  /** Required trimmed text with a maximum length. */
  text(key: string, max: number): string | null {
    const v = this.value[key];
    return typeof v === "string" &&
      v.trim().length >= 1 &&
      v.trim().length <= max
      ? v.trim()
      : null;
  }
  /** Optional text: undefined when absent, null when explicitly cleared, null-marker "!" on error. */
  optionalText(key: string, max: number): string | null | undefined | "!" {
    const v = this.value[key];
    if (v === undefined) return undefined;
    if (v === null || v === "") return null;
    return typeof v === "string" && v.trim().length <= max ? v.trim() : "!";
  }
  optionalEmail(key: string): string | null | undefined | "!" {
    const v = this.optionalText(key, 254);
    return typeof v === "string" && v !== "!" && !EMAIL.test(v) ? "!" : v;
  }
  optionalBoolean(key: string): boolean | undefined | "!" {
    const v = this.value[key];
    return v === undefined ? undefined : typeof v === "boolean" ? v : "!";
  }
  optionalInt(key: string, min: number, max: number): number | undefined | "!" {
    const v = this.value[key];
    return v === undefined
      ? undefined
      : Number.isInteger(v) && (v as number) >= min && (v as number) <= max
        ? (v as number)
        : "!";
  }
  optionalEnum<T extends string>(
    key: string,
    values: readonly T[],
  ): T | undefined | "!" {
    const v = this.value[key];
    return v === undefined
      ? undefined
      : values.includes(v as T)
        ? (v as T)
        : "!";
  }
  uuid(key: string): string | null {
    const v = this.value[key];
    return typeof v === "string" && UUID.test(v) ? v.toLowerCase() : null;
  }
  optionalUuid(key: string): string | null | undefined | "!" {
    const v = this.value[key];
    if (v === undefined || v === null || v === "")
      return v === undefined ? undefined : null;
    return typeof v === "string" && UUID.test(v) ? v.toLowerCase() : "!";
  }
}

/** The version an edit started from; any positive whole number, checked by the API. */
const versionField = (s: Shape) => s.optionalInt("version", 1, 2_147_483_647);

/** Optional values are fine when absent (undefined) or cleared (null); only the marker is bad. */
const bad = (...values: unknown[]) => values.some((v) => v === "!");

export function parseId(value: unknown): Result<string> {
  return typeof value === "string" && UUID.test(value)
    ? { ok: true, data: value.toLowerCase() }
    : invalid();
}

export function parseListQuery(
  value: unknown,
  maxLimit = 200,
): Result<CustomerListQuery> {
  if (!isObject(value)) return invalid();
  const s = new Shape(value);
  const search = s.optionalText("search", 200);
  const isActive = s.optionalBoolean("isActive");
  const limit = s.optionalInt("limit", 1, maxLimit);
  const offset = s.optionalInt("offset", 0, 1_000_000);
  if (bad(search, isActive, limit, offset)) return invalid();
  return {
    ok: true,
    data: {
      ...(search ? { search } : {}),
      ...(isActive !== undefined ? { isActive: isActive as boolean } : {}),
      ...(limit !== undefined ? { limit: limit as number } : {}),
      ...(offset !== undefined ? { offset: offset as number } : {}),
    },
  };
}

export function parseAccountListQuery(
  value: unknown,
): Result<AccountListQuery> {
  if (!isObject(value)) return invalid();
  const s = new Shape(value);
  const accountType = s.optionalEnum("accountType", ACCOUNT_TYPES);
  const isActive = s.optionalBoolean("isActive");
  const limit = s.optionalInt("limit", 1, 500);
  const offset = s.optionalInt("offset", 0, 1_000_000);
  if (bad(accountType, isActive, limit, offset)) return invalid();
  return {
    ok: true,
    data: {
      ...(accountType
        ? { accountType: accountType as AccountListQuery["accountType"] }
        : {}),
      ...(isActive !== undefined ? { isActive: isActive as boolean } : {}),
      ...(limit !== undefined ? { limit: limit as number } : {}),
      ...(offset !== undefined ? { offset: offset as number } : {}),
    },
  };
}

export function parseBankAccountListQuery(
  value: unknown,
): Result<BankAccountListQuery> {
  const parsed = parseListQuery(value);
  if (!parsed.ok) return parsed;
  const { search, ...rest } = parsed.data;
  void search;
  return { ok: true, data: rest };
}

export function parsePeriodListQuery(value: unknown): Result<PeriodListQuery> {
  if (!isObject(value)) return invalid();
  const s = new Shape(value);
  const status = s.optionalEnum("status", PERIOD_STATUSES);
  const containsDate = s.optionalText("containsDate", 10);
  const limit = s.optionalInt("limit", 1, 200);
  const offset = s.optionalInt("offset", 0, 1_000_000);
  if (bad(status, containsDate, limit, offset)) return invalid();
  if (typeof containsDate === "string" && !DATE.test(containsDate))
    return invalid();
  return {
    ok: true,
    data: {
      ...(status ? { status: status as PeriodListQuery["status"] } : {}),
      ...(containsDate ? { containsDate } : {}),
      ...(limit !== undefined ? { limit: limit as number } : {}),
      ...(offset !== undefined ? { offset: offset as number } : {}),
    },
  };
}

function partyFields(s: Shape, addressKey: "billingAddress" | "address") {
  return {
    email: s.optionalEmail("email"),
    phone: s.optionalText("phone", 50),
    [addressKey]: s.optionalText(addressKey, 2000),
    taxIdentificationNumber: s.optionalText("taxIdentificationNumber", 100),
  } as Record<string, string | null | undefined | "!">;
}

export function parseCustomerCreate(
  value: unknown,
): Result<CustomerCreateInput> {
  if (!isObject(value)) return invalid();
  const s = new Shape(value);
  // The code is a system identifier: absent means "assign one". A supplied one
  // must still be a real value, never an empty string.
  const customerCode =
    value.customerCode === undefined ? undefined : s.text("customerCode", 50);
  const name = s.text("name", 200);
  const fields = partyFields(s, "billingAddress");
  if (
    customerCode === null ||
    !name ||
    Object.values(fields).some((v) => v === "!")
  )
    return invalid();
  return {
    ok: true,
    data: {
      ...(customerCode !== undefined ? { customerCode } : {}),
      name,
      ...(fields as Omit<CustomerCreateInput, "customerCode" | "name">),
    },
  };
}

export function parseCustomerUpdate(
  value: unknown,
): Result<{ id: string; changes: CustomerUpdateInput }> {
  if (!isObject(value) || !isObject(value.changes)) return invalid();
  const id = parseId(value.id);
  if (!id.ok) return invalid();
  const s = new Shape(value.changes);
  const name =
    value.changes.name === undefined ? undefined : s.text("name", 200);
  const fields = partyFields(s, "billingAddress");
  const isActive = s.optionalBoolean("isActive");
  const version = versionField(s);
  if (
    name === null ||
    isActive === "!" ||
    version === "!" ||
    Object.values(fields).some((v) => v === "!")
  )
    return invalid();
  return {
    ok: true,
    data: {
      id: id.data,
      changes: {
        ...(name !== undefined ? { name } : {}),
        ...(fields as Partial<CustomerUpdateInput>),
        ...(isActive !== undefined ? { isActive } : {}),
        ...(version !== undefined ? { version } : {}),
      },
    },
  };
}

export function parseSupplierCreate(
  value: unknown,
): Result<SupplierCreateInput> {
  if (!isObject(value)) return invalid();
  const s = new Shape(value);
  const supplierCode =
    value.supplierCode === undefined ? undefined : s.text("supplierCode", 50);
  const name = s.text("name", 200);
  const fields = partyFields(s, "address");
  if (
    supplierCode === null ||
    !name ||
    Object.values(fields).some((v) => v === "!")
  )
    return invalid();
  return {
    ok: true,
    data: {
      ...(supplierCode !== undefined ? { supplierCode } : {}),
      name,
      ...(fields as Omit<SupplierCreateInput, "supplierCode" | "name">),
    },
  };
}

export function parseSupplierUpdate(
  value: unknown,
): Result<{ id: string; changes: SupplierUpdateInput }> {
  if (!isObject(value) || !isObject(value.changes)) return invalid();
  const id = parseId(value.id);
  if (!id.ok) return invalid();
  const s = new Shape(value.changes);
  const name =
    value.changes.name === undefined ? undefined : s.text("name", 200);
  const fields = partyFields(s, "address");
  const isActive = s.optionalBoolean("isActive");
  const version = versionField(s);
  if (
    name === null ||
    isActive === "!" ||
    version === "!" ||
    Object.values(fields).some((v) => v === "!")
  )
    return invalid();
  return {
    ok: true,
    data: {
      id: id.data,
      changes: {
        ...(name !== undefined ? { name } : {}),
        ...(fields as Partial<SupplierUpdateInput>),
        ...(isActive !== undefined ? { isActive } : {}),
        ...(version !== undefined ? { version } : {}),
      },
    },
  };
}

/** The two control accounts, which must be two different accounts. */
export function parseAccountingSettings(
  value: unknown,
): Result<AccountingSettingsInput> {
  if (!isObject(value)) return invalid();
  const s = new Shape(value);
  const receivable = s.uuid("accountsReceivableAccountId");
  const payable = s.uuid("accountsPayableAccountId");
  const revenue = s.optionalUuid("defaultSalesRevenueAccountId");
  if (
    !receivable ||
    !payable ||
    receivable === payable ||
    revenue === "!" ||
    (typeof revenue === "string" &&
      (revenue === receivable || revenue === payable))
  )
    return invalid();
  return {
    ok: true,
    data: {
      accountsReceivableAccountId: receivable,
      accountsPayableAccountId: payable,
      ...(revenue !== undefined
        ? { defaultSalesRevenueAccountId: revenue }
        : {}),
    },
  };
}

export function parseAccountCreate(value: unknown): Result<AccountCreateInput> {
  if (!isObject(value)) return invalid();
  const s = new Shape(value);
  const code = s.optionalText("code", 50);
  const name = s.text("name", 200);
  const accountType = s.optionalEnum("accountType", ACCOUNT_TYPES);
  const normalBalance = s.optionalEnum("normalBalance", [
    "debit",
    "credit",
  ] as const);
  const accountSubtype = s.optionalText("accountSubtype", 100);
  const parentAccountId = s.optionalUuid("parentAccountId");
  const description = s.optionalText("description", 2000);
  if (
    !name ||
    !accountType ||
    accountType === "!" ||
    bad(code, normalBalance, accountSubtype, parentAccountId, description)
  )
    return invalid();
  return {
    ok: true,
    data: {
      name,
      accountType,
      ...(code ? { code } : {}),
      ...(normalBalance && normalBalance !== "!" ? { normalBalance } : {}),
      ...(accountSubtype !== undefined
        ? { accountSubtype: accountSubtype as string | null }
        : {}),
      ...(parentAccountId !== undefined
        ? { parentAccountId: parentAccountId as string | null }
        : {}),
      ...(description !== undefined
        ? { description: description as string | null }
        : {}),
    },
  };
}

export function parseAccountUpdate(
  value: unknown,
): Result<{ id: string; changes: AccountUpdateInput }> {
  if (!isObject(value) || !isObject(value.changes)) return invalid();
  const id = new Shape(value).uuid("id");
  const s = new Shape(value.changes);
  const name = s.optionalText("name", 200);
  const accountSubtype = s.optionalText("accountSubtype", 100);
  const parentAccountId = s.optionalUuid("parentAccountId");
  const description = s.optionalText("description", 2000);
  const isActive = s.optionalBoolean("isActive");
  if (!id || bad(name, accountSubtype, parentAccountId, description, isActive))
    return invalid();
  const changes: AccountUpdateInput = {
    ...(typeof name === "string" ? { name } : {}),
    ...(accountSubtype !== undefined
      ? { accountSubtype: accountSubtype as string | null }
      : {}),
    ...(parentAccountId !== undefined
      ? { parentAccountId: parentAccountId as string | null }
      : {}),
    ...(description !== undefined
      ? { description: description as string | null }
      : {}),
    ...(isActive !== undefined ? { isActive: isActive as boolean } : {}),
  };
  if (Object.keys(changes).length === 0 || changes.name === null)
    return invalid();
  const version = versionField(s);
  if (version === "!") return invalid();
  if (version !== undefined) changes.version = version;
  return { ok: true, data: { id, changes } };
}

export function parseBankAccountCreate(
  value: unknown,
): Result<BankAccountCreateInput> {
  if (!isObject(value)) return invalid();
  const s = new Shape(value);
  const accountName = s.text("accountName", 200);
  const bankName = s.optionalText("bankName", 200);
  const accountNumber = s.optionalText("accountNumber", 50);
  const ledgerAccountId = s.uuid("ledgerAccountId");
  if (!accountName || !ledgerAccountId || bad(bankName, accountNumber))
    return invalid();
  return {
    ok: true,
    data: {
      accountName,
      ledgerAccountId,
      ...(bankName !== undefined
        ? { bankName: bankName as string | null }
        : {}),
      ...(accountNumber !== undefined
        ? { accountNumber: accountNumber as string | null }
        : {}),
    },
  };
}

export function parsePeriodCreate(value: unknown): Result<PeriodCreateInput> {
  if (!isObject(value)) return invalid();
  const s = new Shape(value);
  const name = s.text("name", 200);
  const startDate = s.text("startDate", 10);
  const endDate = s.text("endDate", 10);
  if (
    !name ||
    !startDate ||
    !endDate ||
    !DATE.test(startDate) ||
    !DATE.test(endDate) ||
    endDate < startDate
  )
    return invalid();
  return { ok: true, data: { name, startDate, endDate } };
}

// ---- Company identity and access -------------------------------------------
/**
 * The company as its customers see it. A name is required because it is the
 * company's identity; everything else is optional and may be cleared. The
 * organization is injected by the main process and is never accepted here.
 */
export function parseCompanySave(value: unknown): Result<CompanyInput> {
  if (!isObject(value)) return invalid();
  const s = new Shape(value);
  const name = s.text("name", 200);
  const invoiceBranchDisplay = ["hidden", "name", "name_contact"].includes(
    String(value.invoiceBranchDisplay),
  )
    ? (value.invoiceBranchDisplay as CompanyInput["invoiceBranchDisplay"])
    : null;
  const fields = {
    legalName: s.optionalText("legalName", 200),
    registrationNumber: s.optionalText("registrationNumber", 100),
    taxIdentificationNumber: s.optionalText("taxIdentificationNumber", 100),
    email: s.optionalEmail("email"),
    phone: s.optionalText("phone", 50),
    address: s.optionalText("address", 2000),
  } as Record<string, string | null | undefined | "!">;
  const version = versionField(s);
  if (
    !name ||
    !invoiceBranchDisplay ||
    version === "!" ||
    Object.values(fields).some((v) => v === "!")
  )
    return invalid();
  return {
    ok: true,
    data: {
      name,
      invoiceBranchDisplay,
      ...(version !== undefined ? { version } : {}),
      ...(fields as Omit<CompanyInput, "name" | "invoiceBranchDisplay">),
    },
  };
}

/** Roles are a closed vocabulary; anything outside it never reaches the API. */
const ROLES = new Set([
  "owner",
  "admin",
  "accountant",
  "bookkeeper",
  "finance_manager",
  "auditor",
]);

export function parseMemberUpdate(value: unknown): Result<MemberUpdateInput> {
  if (!isObject(value)) return invalid();
  const id = parseId(value.id);
  if (!id.ok) return invalid();
  const role =
    typeof value.role === "string" && ROLES.has(value.role) ? value.role : null;
  const status =
    value.status === "active" || value.status === "inactive"
      ? value.status
      : null;
  if (!role || !status) return invalid();
  const branchAccessMode =
    value.branchAccessMode === undefined
      ? undefined
      : value.branchAccessMode === "all" ||
          value.branchAccessMode === "specific"
        ? value.branchAccessMode
        : null;
  const branchIds =
    value.branchIds === undefined
      ? undefined
      : Array.isArray(value.branchIds) &&
          value.branchIds.every((item) => parseId(item).ok)
        ? (value.branchIds as string[])
        : null;
  const permissionOverrides =
    value.permissionOverrides === undefined
      ? undefined
      : Array.isArray(value.permissionOverrides) &&
          value.permissionOverrides.every(
            (item) =>
              isObject(item) &&
              typeof item.permission === "string" &&
              typeof item.granted === "boolean",
          )
        ? (value.permissionOverrides as Array<{
            permission: string;
            granted: boolean;
          }>)
        : null;
  if (
    branchAccessMode === null ||
    branchIds === null ||
    permissionOverrides === null
  )
    return invalid();
  return {
    ok: true,
    data: {
      id: id.data,
      role,
      status,
      branchAccessMode,
      branchIds,
      permissionOverrides,
    },
  };
}

export function parseInvitation(value: unknown): Result<InvitationInput> {
  if (!isObject(value)) return invalid();
  const s = new Shape(value);
  const email = s.optionalEmail("email");
  const role =
    typeof value.role === "string" && ROLES.has(value.role) ? value.role : null;
  if (!email || email === "!" || !role) return invalid();
  return { ok: true, data: { email, role } };
}
