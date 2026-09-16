// Typed wrappers for the existing master-data routes. Every call carries the
// active organization supplied by the main process (query for reads, body for
// writes — the API's own convention) and validates the response shape.
import type { ApiClient } from "./client";
import { clientError } from "./errors";
import {
  ACCOUNT_TYPES,
  PERIOD_STATUSES,
  type Account,
  type AccountCreateInput,
  type AccountListQuery,
  type AccountingPeriod,
  type BankAccount,
  type BankAccountCreateInput,
  type BankAccountListQuery,
  type Customer,
  type CustomerCreateInput,
  type CustomerListQuery,
  type CustomerUpdateInput,
  type Page,
  type PeriodCreateInput,
  type PeriodListQuery,
  type Supplier,
  type SupplierCreateInput,
  type SupplierListQuery,
  type SupplierUpdateInput,
} from "../shared/master-data.types";

/** Resolves the active organization at request time; null when none. */
export type OrganizationScope = () => string | null;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const str = (value: unknown): value is string => typeof value === "string";
const nstr = (value: unknown): value is string | null => value === null || typeof value === "string";
const bool = (value: unknown): value is boolean => typeof value === "boolean";

function data(value: unknown): Record<string, unknown> {
  if (!isObject(value) || !isObject(value.data)) throw new Error("Missing data envelope");
  return value.data;
}

function page<T>(value: unknown, key: string, parse: (row: unknown) => T): Page<T> {
  const payload = data(value);
  const rows = payload[key];
  if (!Array.isArray(rows) || typeof payload.limit !== "number" || typeof payload.offset !== "number" || !bool(payload.hasMore))
    throw new Error("Invalid page");
  return { items: rows.map(parse), limit: payload.limit, offset: payload.offset, hasMore: payload.hasMore };
}

function parseCustomer(value: unknown): Customer {
  if (
    !isObject(value) || !str(value.id) || !str(value.customerCode) || !str(value.name) ||
    !nstr(value.email) || !nstr(value.phone) || !nstr(value.billingAddress) ||
    !nstr(value.taxIdentificationNumber) || !str(value.currencyCode) || !bool(value.isActive)
  )
    throw new Error("Invalid customer");
  return {
    id: value.id, customerCode: value.customerCode, name: value.name, email: value.email,
    phone: value.phone, billingAddress: value.billingAddress,
    taxIdentificationNumber: value.taxIdentificationNumber, currencyCode: value.currencyCode,
    isActive: value.isActive,
  };
}

function parseSupplier(value: unknown): Supplier {
  if (
    !isObject(value) || !str(value.id) || !str(value.supplierCode) || !str(value.name) ||
    !nstr(value.email) || !nstr(value.phone) || !nstr(value.address) ||
    !nstr(value.taxIdentificationNumber) || !str(value.currencyCode) || !bool(value.isActive)
  )
    throw new Error("Invalid supplier");
  return {
    id: value.id, supplierCode: value.supplierCode, name: value.name, email: value.email,
    phone: value.phone, address: value.address, taxIdentificationNumber: value.taxIdentificationNumber,
    currencyCode: value.currencyCode, isActive: value.isActive,
  };
}

function parseAccount(value: unknown): Account {
  if (
    !isObject(value) || !str(value.id) || !str(value.code) || !str(value.name) ||
    !ACCOUNT_TYPES.includes(value.accountType as never) || !nstr(value.accountSubtype) ||
    (value.normalBalance !== "debit" && value.normalBalance !== "credit") ||
    !nstr(value.parentAccountId) || !nstr(value.description) ||
    !bool(value.isSystemAccount) || !bool(value.isActive)
  )
    throw new Error("Invalid account");
  return {
    id: value.id, code: value.code, name: value.name, accountType: value.accountType as Account["accountType"],
    accountSubtype: value.accountSubtype, normalBalance: value.normalBalance,
    parentAccountId: value.parentAccountId, description: value.description,
    isSystemAccount: value.isSystemAccount, isActive: value.isActive,
  };
}

function parseBankAccount(value: unknown): BankAccount {
  if (
    !isObject(value) || !str(value.id) || !str(value.accountName) || !nstr(value.bankName) ||
    !nstr(value.accountNumberMasked) || !str(value.currencyCode) || !str(value.ledgerAccountId) ||
    !bool(value.isActive)
  )
    throw new Error("Invalid bank account");
  return {
    id: value.id, accountName: value.accountName, bankName: value.bankName,
    accountNumberMasked: value.accountNumberMasked, currencyCode: value.currencyCode,
    ledgerAccountId: value.ledgerAccountId, isActive: value.isActive,
    ...(str(value.ledgerAccountCode) ? { ledgerAccountCode: value.ledgerAccountCode } : {}),
    ...(str(value.ledgerAccountName) ? { ledgerAccountName: value.ledgerAccountName } : {}),
  };
}

function parsePeriod(value: unknown): AccountingPeriod {
  if (
    !isObject(value) || !str(value.id) || !str(value.name) || !str(value.startDate) ||
    !str(value.endDate) || !PERIOD_STATUSES.includes(value.status as never)
  )
    throw new Error("Invalid accounting period");
  return {
    id: value.id, name: value.name, startDate: value.startDate, endDate: value.endDate,
    status: value.status as AccountingPeriod["status"],
  };
}

function organizationRequired() {
  return clientError(
    "ORGANIZATION_REQUIRED",
    "Choose a company to continue.",
    "validation",
  );
}

/** Query string with the organization and only the defined filters. */
function query(organizationId: string, values: Record<string, string | number | boolean | undefined>) {
  const out: Record<string, string> = { organizationId };
  for (const [key, value] of Object.entries(values)) if (value !== undefined) out[key] = String(value);
  return out;
}

/** Body with the organization and only the defined fields. */
function body(organizationId: string, values: Record<string, unknown>) {
  const out: Record<string, unknown> = { organizationId };
  for (const [key, value] of Object.entries(values)) if (value !== undefined) out[key] = value;
  return out;
}

export function masterDataApi(client: ApiClient, scope: OrganizationScope) {
  const org = () => {
    const id = scope();
    if (!id) throw organizationRequired();
    return id;
  };
  const get = <T>(path: string, parse: (v: unknown) => T) =>
    client.request(path, (v) => parse(data(v)), { query: { organizationId: org() } });
  const list = <T>(path: string, key: string, parse: (v: unknown) => T, q: Record<string, string | number | boolean | undefined>) =>
    client.request(path, (v) => page(v, key, parse), { query: query(org(), q) });
  const post = <T>(path: string, parse: (v: unknown) => T, values: Record<string, unknown>) =>
    client.request(path, (v) => parse(data(v)), { method: "POST", body: body(org(), values) });
  const patch = <T>(path: string, parse: (v: unknown) => T, values: Record<string, unknown>) =>
    client.request(path, (v) => parse(data(v)), { method: "PATCH", body: body(org(), values) });

  return {
    customers: {
      list: (q: CustomerListQuery) =>
        list("/customers", "customers", parseCustomer, { search: q.search, isActive: q.isActive, limit: q.limit, offset: q.offset }),
      get: (id: string) => get(`/customers/${id}`, parseCustomer),
      create: (input: CustomerCreateInput) => post("/customers", parseCustomer, { ...input }),
      update: (id: string, changes: CustomerUpdateInput) => patch(`/customers/${id}`, parseCustomer, { ...changes }),
    },
    suppliers: {
      list: (q: SupplierListQuery) =>
        list("/suppliers", "suppliers", parseSupplier, { search: q.search, isActive: q.isActive, limit: q.limit, offset: q.offset }),
      get: (id: string) => get(`/suppliers/${id}`, parseSupplier),
      create: (input: SupplierCreateInput) => post("/suppliers", parseSupplier, { ...input }),
      update: (id: string, changes: SupplierUpdateInput) => patch(`/suppliers/${id}`, parseSupplier, { ...changes }),
    },
    accounts: {
      list: (q: AccountListQuery) =>
        list("/accounts", "accounts", parseAccount, { accountType: q.accountType, isActive: q.isActive, limit: q.limit, offset: q.offset }),
      get: (id: string) => get(`/accounts/${id}`, parseAccount),
      create: (input: AccountCreateInput) => post("/accounts", parseAccount, { ...input }),
    },
    bankAccounts: {
      list: (q: BankAccountListQuery) =>
        list("/bank-accounts", "bankAccounts", parseBankAccount, { isActive: q.isActive, limit: q.limit, offset: q.offset }),
      get: (id: string) => get(`/bank-accounts/${id}`, parseBankAccount),
      create: (input: BankAccountCreateInput) => post("/bank-accounts", parseBankAccount, { ...input }),
    },
    periods: {
      list: (q: PeriodListQuery) =>
        list("/accounting-periods", "periods", parsePeriod, { status: q.status, containsDate: q.containsDate, limit: q.limit, offset: q.offset }),
      get: (id: string) => get(`/accounting-periods/${id}`, parsePeriod),
      create: (input: PeriodCreateInput) => post("/accounting-periods", parsePeriod, { ...input }),
    },
  };
}

export type MasterDataApi = ReturnType<typeof masterDataApi>;
