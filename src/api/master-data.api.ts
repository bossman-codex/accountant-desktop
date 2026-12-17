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
  type AccountUpdateInput,
  type AccountingSettings,
  type AccountingSettingsInput,
  type Company,
  type CompanyInput,
  type OrganizationMember,
  type MemberUpdateInput,
  type InvitationInput,
  type Invitation,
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
import {
  PRODUCT_SERVICE_TYPES,
  type ProductService,
  type ProductServiceCreateInput,
  type ProductServiceImportResult,
  type ProductServiceImportResultRow,
  type ProductServiceImportRow,
  type ProductServiceListQuery,
  type ProductServiceUpdateInput,
} from "../shared/product-service.types";

/** Resolves the active organization at request time; null when none. */
export type OrganizationScope = () => string | null;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const str = (value: unknown): value is string => typeof value === "string";
const nstr = (value: unknown): value is string | null =>
  value === null || typeof value === "string";
const bool = (value: unknown): value is boolean => typeof value === "boolean";
/** The record's save counter when the API provides one (see Customer.version). */
const versionOf = (value: Record<string, unknown>) =>
  Number.isInteger(value.version) && (value.version as number) > 0
    ? { version: value.version as number }
    : {};

function data(value: unknown): Record<string, unknown> {
  if (!isObject(value) || !isObject(value.data))
    throw new Error("Missing data envelope");
  return value.data;
}

function page<T>(
  value: unknown,
  key: string,
  parse: (row: unknown) => T,
): Page<T> {
  const payload = data(value);
  const rows = payload[key];
  if (
    !Array.isArray(rows) ||
    typeof payload.limit !== "number" ||
    typeof payload.offset !== "number" ||
    !bool(payload.hasMore)
  )
    throw new Error("Invalid page");
  return {
    items: rows.map(parse),
    limit: payload.limit,
    offset: payload.offset,
    hasMore: payload.hasMore,
  };
}

/**
 * The API answers `{ configured: false }` until the accounts are chosen, and the
 * saved pair with their codes and names afterwards.
 */
function parseAccountingSettings(value: unknown): AccountingSettings {
  if (!isObject(value)) throw new Error("Invalid accounting settings");
  if (
    !str(value.accountsReceivableAccountId) ||
    !str(value.accountsPayableAccountId)
  )
    return {
      configured: false,
      accountsReceivableAccountId: null,
      accountsPayableAccountId: null,
      receivableCode: null,
      receivableName: null,
      payableCode: null,
      payableName: null,
      defaultSalesRevenueAccountId: null,
      salesRevenueCode: null,
      salesRevenueName: null,
    };
  return {
    configured: true,
    accountsReceivableAccountId: value.accountsReceivableAccountId,
    accountsPayableAccountId: value.accountsPayableAccountId,
    receivableCode: str(value.receivableCode) ? value.receivableCode : null,
    receivableName: str(value.receivableName) ? value.receivableName : null,
    payableCode: str(value.payableCode) ? value.payableCode : null,
    payableName: str(value.payableName) ? value.payableName : null,
    defaultSalesRevenueAccountId: str(value.defaultSalesRevenueAccountId)
      ? value.defaultSalesRevenueAccountId
      : null,
    salesRevenueCode: str(value.salesRevenueCode)
      ? value.salesRevenueCode
      : null,
    salesRevenueName: str(value.salesRevenueName)
      ? value.salesRevenueName
      : null,
  };
}

function parseCompany(value: unknown): Company {
  if (
    !isObject(value) ||
    !str(value.id) ||
    !str(value.name) ||
    !str(value.countryCode) ||
    !str(value.currencyCode)
  )
    throw new Error("Invalid company");
  if (
    !["hidden", "name", "name_contact"].includes(
      String(value.invoiceBranchDisplay),
    )
  )
    throw new Error("Invalid invoice branch display");
  const optional = (v: unknown) => (str(v) ? v : null);
  return {
    id: value.id,
    name: value.name,
    legalName: optional(value.legalName),
    registrationNumber: optional(value.registrationNumber),
    taxIdentificationNumber: optional(value.taxIdentificationNumber),
    email: optional(value.email),
    phone: optional(value.phone),
    address: optional(value.address),
    countryCode: value.countryCode,
    currencyCode: value.currencyCode,
    logoMediaType: optional(value.logoMediaType),
    logoByteSize:
      typeof value.logoByteSize === "number" ? value.logoByteSize : null,
    logoUpdatedAt: optional(value.logoUpdatedAt),
    invoiceBranchDisplay:
      value.invoiceBranchDisplay as Company["invoiceBranchDisplay"],
    ...versionOf(value),
  };
}

function parseMember(value: unknown): OrganizationMember {
  if (
    !isObject(value) ||
    !str(value.id) ||
    !str(value.userId) ||
    !str(value.email) ||
    !str(value.role) ||
    !str(value.status)
  )
    throw new Error("Invalid member");
  return {
    id: value.id,
    userId: value.userId,
    email: value.email,
    firstName: str(value.firstName) ? value.firstName : null,
    lastName: str(value.lastName) ? value.lastName : null,
    role: value.role,
    status: value.status === "inactive" ? "inactive" : "active",
    branchAccessMode:
      value.branchAccessMode === "specific" ? "specific" : "all",
    branchIds: Array.isArray(value.branchIds)
      ? value.branchIds.filter(str)
      : [],
    permissions: Array.isArray(value.permissions)
      ? value.permissions.filter(str)
      : [],
    permissionOverrides: Array.isArray(value.permissionOverrides)
      ? value.permissionOverrides
          .filter(isObject)
          .filter((item) => str(item.permission) && bool(item.granted))
          .map((item) => ({
            permission: item.permission as string,
            granted: item.granted as boolean,
          }))
      : [],
  };
}

function parseRole(value: unknown): {
  role: string;
  permissions: readonly string[];
} {
  if (!isObject(value) || !str(value.role) || !Array.isArray(value.permissions))
    throw new Error("Invalid role");
  return {
    role: value.role,
    permissions: value.permissions.filter(
      (p): p is string => typeof p === "string",
    ),
  };
}

function parseInvitation(value: unknown): Invitation {
  if (
    !isObject(value) ||
    !str(value.id) ||
    !str(value.email) ||
    !str(value.role) ||
    !str(value.expiresAt)
  )
    throw new Error("Invalid invitation");
  return {
    id: value.id,
    email: value.email,
    role: value.role,
    expiresAt: value.expiresAt,
    acceptedAt: str(value.acceptedAt) ? value.acceptedAt : null,
    revokedAt: str(value.revokedAt) ? value.revokedAt : null,
    ...(str(value.token) ? { token: value.token } : {}),
  };
}

function parseCustomer(value: unknown): Customer {
  if (
    !isObject(value) ||
    !str(value.id) ||
    !str(value.customerCode) ||
    !str(value.name) ||
    !nstr(value.email) ||
    !nstr(value.phone) ||
    !nstr(value.billingAddress) ||
    !nstr(value.taxIdentificationNumber) ||
    !str(value.currencyCode) ||
    !bool(value.isActive)
  )
    throw new Error("Invalid customer");
  return {
    id: value.id,
    customerCode: value.customerCode,
    name: value.name,
    email: value.email,
    phone: value.phone,
    billingAddress: value.billingAddress,
    taxIdentificationNumber: value.taxIdentificationNumber,
    currencyCode: value.currencyCode,
    isActive: value.isActive,
    ...versionOf(value),
  };
}

function parseSupplier(value: unknown): Supplier {
  if (
    !isObject(value) ||
    !str(value.id) ||
    !str(value.supplierCode) ||
    !str(value.name) ||
    !nstr(value.email) ||
    !nstr(value.phone) ||
    !nstr(value.address) ||
    !nstr(value.taxIdentificationNumber) ||
    !str(value.currencyCode) ||
    !bool(value.isActive)
  )
    throw new Error("Invalid supplier");
  return {
    id: value.id,
    supplierCode: value.supplierCode,
    name: value.name,
    email: value.email,
    phone: value.phone,
    address: value.address,
    taxIdentificationNumber: value.taxIdentificationNumber,
    currencyCode: value.currencyCode,
    isActive: value.isActive,
    ...versionOf(value),
  };
}

function parseProductService(value: unknown): ProductService {
  if (
    !isObject(value) ||
    !str(value.id) ||
    !str(value.name) ||
    !PRODUCT_SERVICE_TYPES.includes(value.type as never) ||
    !nstr(value.description) ||
    !str(value.defaultSellingPrice) ||
    !bool(value.isActive)
  )
    throw new Error("Invalid product or service");
  return {
    id: value.id,
    name: value.name,
    type: value.type as ProductService["type"],
    description: value.description,
    defaultSellingPrice: value.defaultSellingPrice,
    isActive: value.isActive,
    ...versionOf(value),
  };
}

function parseProductServiceImportRow(
  value: unknown,
): ProductServiceImportResultRow {
  if (
    !isObject(value) ||
    typeof value.row !== "number" ||
    !str(value.name) ||
    !["created", "skipped", "failed"].includes(String(value.status)) ||
    !str(value.message)
  )
    throw new Error("Invalid product import result");
  return {
    row: value.row,
    name: value.name,
    status: value.status as ProductServiceImportResultRow["status"],
    message: value.message,
    ...(value.productService !== undefined
      ? { productService: parseProductService(value.productService) }
      : {}),
  };
}

function parseProductServiceImport(value: unknown): ProductServiceImportResult {
  if (
    !isObject(value) ||
    typeof value.total !== "number" ||
    typeof value.created !== "number" ||
    typeof value.skipped !== "number" ||
    typeof value.failed !== "number" ||
    !Array.isArray(value.results)
  )
    throw new Error("Invalid product import response");
  return {
    total: value.total,
    created: value.created,
    skipped: value.skipped,
    failed: value.failed,
    results: value.results.map(parseProductServiceImportRow),
  };
}

function parseAccount(value: unknown): Account {
  if (
    !isObject(value) ||
    !str(value.id) ||
    !str(value.code) ||
    !str(value.name) ||
    !ACCOUNT_TYPES.includes(value.accountType as never) ||
    !nstr(value.accountSubtype) ||
    (value.normalBalance !== "debit" && value.normalBalance !== "credit") ||
    !nstr(value.parentAccountId) ||
    !nstr(value.description) ||
    !bool(value.isSystemAccount) ||
    !bool(value.isActive) ||
    !bool(value.isProtected)
  )
    throw new Error("Invalid account");
  return {
    id: value.id,
    code: value.code,
    name: value.name,
    accountType: value.accountType as Account["accountType"],
    accountSubtype: value.accountSubtype,
    normalBalance: value.normalBalance,
    parentAccountId: value.parentAccountId,
    description: value.description,
    isSystemAccount: value.isSystemAccount,
    isActive: value.isActive,
    isProtected: value.isProtected,
    ...versionOf(value),
  };
}

function parseBankAccount(value: unknown): BankAccount {
  if (
    !isObject(value) ||
    !str(value.id) ||
    !str(value.accountName) ||
    !nstr(value.bankName) ||
    !nstr(value.accountNumberMasked) ||
    !str(value.currencyCode) ||
    !str(value.ledgerAccountId) ||
    !bool(value.isActive)
  )
    throw new Error("Invalid bank account");
  return {
    id: value.id,
    accountName: value.accountName,
    bankName: value.bankName,
    accountNumberMasked: value.accountNumberMasked,
    currencyCode: value.currencyCode,
    ledgerAccountId: value.ledgerAccountId,
    isActive: value.isActive,
    ...(str(value.ledgerAccountCode)
      ? { ledgerAccountCode: value.ledgerAccountCode }
      : {}),
    ...(str(value.ledgerAccountName)
      ? { ledgerAccountName: value.ledgerAccountName }
      : {}),
  };
}

function parsePeriod(value: unknown): AccountingPeriod {
  if (
    !isObject(value) ||
    !str(value.id) ||
    !str(value.name) ||
    !str(value.startDate) ||
    !str(value.endDate) ||
    !PERIOD_STATUSES.includes(value.status as never)
  )
    throw new Error("Invalid accounting period");
  return {
    id: value.id,
    name: value.name,
    startDate: value.startDate,
    endDate: value.endDate,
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
function query(
  organizationId: string,
  values: Record<string, string | number | boolean | undefined>,
) {
  const out: Record<string, string> = { organizationId };
  for (const [key, value] of Object.entries(values))
    if (value !== undefined) out[key] = String(value);
  return out;
}

/** Body with the organization and only the defined fields. */
function body(organizationId: string, values: Record<string, unknown>) {
  const out: Record<string, unknown> = { organizationId };
  for (const [key, value] of Object.entries(values))
    if (value !== undefined) out[key] = value;
  return out;
}

export function masterDataApi(client: ApiClient, scope: OrganizationScope) {
  const org = () => {
    const id = scope();
    if (!id) throw organizationRequired();
    return id;
  };
  const get = <T>(path: string, parse: (v: unknown) => T) =>
    client.request(path, (v) => parse(data(v)), {
      query: { organizationId: org() },
    });
  const list = <T>(
    path: string,
    key: string,
    parse: (v: unknown) => T,
    q: Record<string, string | number | boolean | undefined>,
  ) =>
    client.request(path, (v) => page(v, key, parse), {
      query: query(org(), q),
    });
  const post = <T>(
    path: string,
    parse: (v: unknown) => T,
    values: Record<string, unknown>,
  ) =>
    client.request(path, (v) => parse(data(v)), {
      method: "POST",
      body: body(org(), values),
    });
  const patch = <T>(
    path: string,
    parse: (v: unknown) => T,
    values: Record<string, unknown>,
  ) =>
    client.request(path, (v) => parse(data(v)), {
      method: "PATCH",
      body: body(org(), values),
    });

  const remove = <T>(path: string, parse: (v: unknown) => T) =>
    client.request(path, (v) => parse(data(v)), {
      method: "DELETE",
      body: body(org(), {}),
    });

  const put = <T>(
    path: string,
    parse: (v: unknown) => T,
    values: Record<string, unknown>,
  ) =>
    client.request(path, (v) => parse(data(v)), {
      method: "PUT",
      body: body(org(), values),
    });

  /** The API answers with a bare array for these, not a page. */
  const arrayOf = <T>(path: string, parse: (v: unknown) => T, key?: string) =>
    client.request(
      path,
      (v) => {
        const payload = data(v);
        const rows = key ? (payload as Record<string, unknown>)[key] : payload;
        if (!Array.isArray(rows)) throw new Error("Invalid list");
        return rows.map(parse);
      },
      { query: { organizationId: org() } },
    );

  return {
    company: {
      get: () => get("/organization/company", parseCompany),
      save: (input: CompanyInput) =>
        patch("/organization/company", parseCompany, { ...input }),
    },
    access: {
      members: () => arrayOf("/organization/members", parseMember),
      roles: () => arrayOf("/organization/roles", parseRole),
      updateMember: ({ id, ...changes }: MemberUpdateInput) =>
        patch(`/organization/members/${id}`, parseMember, changes),
      invite: (input: InvitationInput) =>
        post("/organization/invitations", parseInvitation, { ...input }),
      invitations: () => arrayOf("/organization/invitations", parseInvitation),
      revokeInvitation: (id: string) =>
        post(
          `/organization/invitations/${id}/revoke`,
          (v) => ({ id: String((v as { id?: unknown }).id ?? id) }),
          {},
        ),
    },
    accountingSettings: {
      get: () => get("/accounting-settings", parseAccountingSettings),
      save: (input: AccountingSettingsInput) =>
        put("/accounting-settings", parseAccountingSettings, { ...input }),
    },
    customers: {
      list: (q: CustomerListQuery) =>
        list("/customers", "customers", parseCustomer, {
          search: q.search,
          isActive: q.isActive,
          limit: q.limit,
          offset: q.offset,
        }),
      get: (id: string) => get(`/customers/${id}`, parseCustomer),
      create: (input: CustomerCreateInput) =>
        post("/customers", parseCustomer, { ...input }),
      update: (id: string, changes: CustomerUpdateInput) =>
        patch(`/customers/${id}`, parseCustomer, { ...changes }),
    },
    suppliers: {
      list: (q: SupplierListQuery) =>
        list("/suppliers", "suppliers", parseSupplier, {
          search: q.search,
          isActive: q.isActive,
          limit: q.limit,
          offset: q.offset,
        }),
      get: (id: string) => get(`/suppliers/${id}`, parseSupplier),
      create: (input: SupplierCreateInput) =>
        post("/suppliers", parseSupplier, { ...input }),
      update: (id: string, changes: SupplierUpdateInput) =>
        patch(`/suppliers/${id}`, parseSupplier, { ...changes }),
    },
    productServices: {
      list: (q: ProductServiceListQuery) =>
        list("/products-services", "productServices", parseProductService, {
          search: q.search,
          type: q.type,
          isActive: q.isActive,
          limit: q.limit,
          offset: q.offset,
        }),
      get: (id: string) => get(`/products-services/${id}`, parseProductService),
      create: (input: ProductServiceCreateInput) =>
        post("/products-services", parseProductService, { ...input }),
      update: (id: string, changes: ProductServiceUpdateInput) =>
        patch(`/products-services/${id}`, parseProductService, { ...changes }),
      delete: (id: string) =>
        remove(`/products-services/${id}`, (value) => {
          if (!isObject(value) || !str(value.id))
            throw new Error("Invalid deleted record");
          return { id: value.id };
        }),
      import: (rows: ProductServiceImportRow[]) =>
        post("/products-services/import", parseProductServiceImport, { rows }),
    },
    accounts: {
      list: (q: AccountListQuery) =>
        list("/accounts", "accounts", parseAccount, {
          accountType: q.accountType,
          isActive: q.isActive,
          limit: q.limit,
          offset: q.offset,
        }),
      get: (id: string) => get(`/accounts/${id}`, parseAccount),
      create: (input: AccountCreateInput) =>
        post("/accounts", parseAccount, { ...input }),
      update: (id: string, changes: AccountUpdateInput) =>
        patch(`/accounts/${id}`, parseAccount, { ...changes }),
    },
    bankAccounts: {
      list: (q: BankAccountListQuery) =>
        list("/bank-accounts", "bankAccounts", parseBankAccount, {
          isActive: q.isActive,
          limit: q.limit,
          offset: q.offset,
        }),
      get: (id: string) => get(`/bank-accounts/${id}`, parseBankAccount),
      create: (input: BankAccountCreateInput) =>
        post("/bank-accounts", parseBankAccount, { ...input }),
    },
    periods: {
      list: (q: PeriodListQuery) =>
        list("/accounting-periods", "periods", parsePeriod, {
          status: q.status,
          containsDate: q.containsDate,
          limit: q.limit,
          offset: q.offset,
        }),
      get: (id: string) => get(`/accounting-periods/${id}`, parsePeriod),
      create: (input: PeriodCreateInput) =>
        post("/accounting-periods", parsePeriod, { ...input }),
    },
  };
}

export type MasterDataApi = ReturnType<typeof masterDataApi>;
