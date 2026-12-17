// Master-data contract mirrored from accountant-api (customers, suppliers,
// accounts, banks, accounting-periods modules). Field names and values are
// the API's own; nothing is invented. The renderer never supplies an
// organizationId — the main process injects the active organization.
import type { Result } from "./ipc.types";

export interface PageQuery {
  /** API maximum 200 (accounts: 500). */
  limit?: number;
  offset?: number;
}

export interface Page<T> {
  items: T[];
  limit: number;
  offset: number;
  hasMore: boolean;
}

// ---- Customers ------------------------------------------------------------
export interface Customer {
  id: string;
  customerCode: string;
  name: string;
  email: string | null;
  phone: string | null;
  billingAddress: string | null;
  taxIdentificationNumber: string | null;
  currencyCode: string;
  isActive: boolean;
  /** Rises by one on every save. Sent back with an update so a save made from an outdated copy is refused (VERSION_CONFLICT). Absent from APIs without record versions. */
  version?: number;
}

export interface CustomerListQuery extends PageQuery {
  search?: string;
  isActive?: boolean;
}

export interface CustomerCreateInput {
  /** Omitted so the accounting service assigns one; supplied only by a company that numbers its own customers. */
  customerCode?: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  billingAddress?: string | null;
  taxIdentificationNumber?: string | null;
}

export interface CustomerUpdateInput {
  name?: string;
  email?: string | null;
  phone?: string | null;
  billingAddress?: string | null;
  taxIdentificationNumber?: string | null;
  isActive?: boolean;
  /** The version this edit started from; see the record's version. */
  version?: number;
}

// ---- Suppliers ------------------------------------------------------------
export interface Supplier {
  id: string;
  supplierCode: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  taxIdentificationNumber: string | null;
  currencyCode: string;
  isActive: boolean;
  /** Rises by one on every save. Sent back with an update so a save made from an outdated copy is refused (VERSION_CONFLICT). Absent from APIs without record versions. */
  version?: number;
}

export type SupplierListQuery = CustomerListQuery;

export interface SupplierCreateInput {
  /** Omitted so the accounting service assigns one; supplied only by a company that numbers its own suppliers. */
  supplierCode?: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  taxIdentificationNumber?: string | null;
}

export interface SupplierUpdateInput {
  name?: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  taxIdentificationNumber?: string | null;
  isActive?: boolean;
  /** The version this edit started from; see the record's version. */
  version?: number;
}

// ---- Chart of accounts ----------------------------------------------------
export const ACCOUNT_TYPES = [
  "asset",
  "liability",
  "equity",
  "revenue",
  "expense",
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];
export type NormalBalance = "debit" | "credit";

export interface Account {
  id: string;
  code: string;
  name: string;
  accountType: AccountType;
  accountSubtype: string | null;
  normalBalance: NormalBalance;
  parentAccountId: string | null;
  description: string | null;
  isSystemAccount: boolean;
  isActive: boolean;
  /** True when a posting, tax, bank or control-account workflow depends on it. */
  isProtected: boolean;
  /** Rises by one on every save. Sent back with an update so a save made from an outdated copy is refused (VERSION_CONFLICT). Absent from APIs without record versions. */
  version?: number;
}

export interface AccountListQuery extends PageQuery {
  accountType?: AccountType;
  isActive?: boolean;
}

export interface AccountCreateInput {
  /** Supported for compatibility; the normal desktop flow lets the API assign it. */
  code?: string;
  name: string;
  accountType: AccountType;
  accountSubtype?: string | null;
  /** Supported for compatibility; the API derives the conventional side when omitted. */
  normalBalance?: NormalBalance;
  parentAccountId?: string | null;
  description?: string | null;
}

export interface AccountUpdateInput {
  name?: string;
  accountSubtype?: string | null;
  parentAccountId?: string | null;
  description?: string | null;
  isActive?: boolean;
  /** The version this edit started from; see the record's version. */
  version?: number;
}

// ---- Bank accounts --------------------------------------------------------
export interface BankAccount {
  id: string;
  accountName: string;
  bankName: string | null;
  /** The API never returns the full number; only a masked suffix. */
  accountNumberMasked: string | null;
  currencyCode: string;
  ledgerAccountId: string;
  isActive: boolean;
  /** Present on list responses only (joined by the API). */
  ledgerAccountCode?: string;
  ledgerAccountName?: string;
}

export interface BankAccountListQuery extends PageQuery {
  isActive?: boolean;
}

export interface BankAccountCreateInput {
  accountName: string;
  bankName?: string | null;
  accountNumber?: string | null;
  ledgerAccountId: string;
}

// ---- Control accounts -----------------------------------------------------
/**
 * The receivable and payable control accounts the posting engine needs before
 * an invoice or a bill can be posted. Until they are chosen, a company cannot
 * issue its first document, so the product has to be able to set them.
 */
export interface AccountingSettings {
  configured: boolean;
  accountsReceivableAccountId: string | null;
  accountsPayableAccountId: string | null;
  /** Business-readable labels for the chosen accounts, when they exist. */
  receivableCode: string | null;
  receivableName: string | null;
  payableCode: string | null;
  payableName: string | null;
  defaultSalesRevenueAccountId: string | null;
  salesRevenueCode: string | null;
  salesRevenueName: string | null;
}

export interface AccountingSettingsInput {
  accountsReceivableAccountId: string;
  accountsPayableAccountId: string;
  defaultSalesRevenueAccountId?: string | null;
}

// ---- Accounting periods ---------------------------------------------------
export const PERIOD_STATUSES = ["open", "closing", "closed", "locked"] as const;
export type PeriodStatus = (typeof PERIOD_STATUSES)[number];

export interface AccountingPeriod {
  id: string;
  name: string;
  /** Calendar dates "YYYY-MM-DD". */
  startDate: string;
  endDate: string;
  status: PeriodStatus;
}

export interface PeriodListQuery extends PageQuery {
  status?: PeriodStatus;
  containsDate?: string;
}

export interface PeriodCreateInput {
  name: string;
  startDate: string;
  endDate: string;
}

// ---- Bridge namespaces ----------------------------------------------------
export interface CustomersApi {
  list(query: CustomerListQuery): Promise<Result<Page<Customer>>>;
  get(id: string): Promise<Result<Customer>>;
  create(input: CustomerCreateInput): Promise<Result<Customer>>;
  update(input: {
    id: string;
    changes: CustomerUpdateInput;
  }): Promise<Result<Customer>>;
}

export interface SuppliersApi {
  list(query: SupplierListQuery): Promise<Result<Page<Supplier>>>;
  get(id: string): Promise<Result<Supplier>>;
  create(input: SupplierCreateInput): Promise<Result<Supplier>>;
  update(input: {
    id: string;
    changes: SupplierUpdateInput;
  }): Promise<Result<Supplier>>;
}

export interface AccountsApi {
  list(query: AccountListQuery): Promise<Result<Page<Account>>>;
  get(id: string): Promise<Result<Account>>;
  create(input: AccountCreateInput): Promise<Result<Account>>;
  update(input: {
    id: string;
    changes: AccountUpdateInput;
  }): Promise<Result<Account>>;
}

export interface BankAccountsApi {
  list(query: BankAccountListQuery): Promise<Result<Page<BankAccount>>>;
  get(id: string): Promise<Result<BankAccount>>;
  create(input: BankAccountCreateInput): Promise<Result<BankAccount>>;
}

export interface AccountingSettingsApi {
  get(): Promise<Result<AccountingSettings>>;
  save(input: AccountingSettingsInput): Promise<Result<AccountingSettings>>;
}

export interface PeriodsApi {
  list(query: PeriodListQuery): Promise<Result<Page<AccountingPeriod>>>;
  get(id: string): Promise<Result<AccountingPeriod>>;
  create(input: PeriodCreateInput): Promise<Result<AccountingPeriod>>;
}

// ---- Company identity and access ------------------------------------------
/** The company as its customers see it. The organization row is the only source. */
export interface Company {
  id: string;
  name: string;
  legalName: string | null;
  registrationNumber: string | null;
  taxIdentificationNumber: string | null;
  email: string | null;
  phone: string | null;
  /** One free-form block, so no jurisdiction's address shape is assumed. */
  address: string | null;
  countryCode: string;
  currencyCode: string;
  logoMediaType: string | null;
  logoByteSize: number | null;
  logoUpdatedAt: string | null;
  invoiceBranchDisplay: "hidden" | "name" | "name_contact";
  /** Rises by one on every save. Sent back with an update so a save made from an outdated copy is refused (VERSION_CONFLICT). Absent from APIs without record versions. */
  version?: number;
}

export interface CompanyInput {
  name: string;
  legalName?: string | null;
  registrationNumber?: string | null;
  taxIdentificationNumber?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  invoiceBranchDisplay: "hidden" | "name" | "name_contact";
  /** The version this edit started from; see the record's version. */
  version?: number;
}

export interface CompanyApi {
  get(): Promise<Result<Company>>;
  save(input: CompanyInput): Promise<Result<Company>>;
}

/** A person's access to this company. Ids are internal and never displayed. */
export interface OrganizationMember {
  id: string;
  userId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  role: string;
  status: "active" | "inactive";
  branchAccessMode?: "all" | "specific";
  branchIds?: string[];
  permissions?: readonly string[];
  permissionOverrides?: Array<{ permission: string; granted: boolean }>;
}

export interface MemberUpdateInput {
  id: string;
  role: string;
  status: "active" | "inactive";
  branchAccessMode?: "all" | "specific";
  branchIds?: string[];
  permissionOverrides?: Array<{ permission: string; granted: boolean }>;
}

export interface InvitationInput {
  email: string;
  role: string;
}

export interface Invitation {
  id: string;
  email: string;
  role: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  /** Returned once by creation only. Never persisted by the renderer. */
  token?: string;
}

export interface AccessApi {
  members(): Promise<Result<OrganizationMember[]>>;
  roles(): Promise<
    Result<Array<{ role: string; permissions: readonly string[] }>>
  >;
  updateMember(input: MemberUpdateInput): Promise<Result<OrganizationMember>>;
  invite(input: InvitationInput): Promise<Result<Invitation>>;
  invitations(): Promise<Result<Invitation[]>>;
  revokeInvitation(id: string): Promise<Result<{ id: string }>>;
  copyInvitationToken(token: string): Promise<Result<{ copied: true }>>;
}
