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
}

export interface CustomerListQuery extends PageQuery {
  search?: string;
  isActive?: boolean;
}

export interface CustomerCreateInput {
  customerCode: string;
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
}

export type SupplierListQuery = CustomerListQuery;

export interface SupplierCreateInput {
  supplierCode: string;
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
}

// ---- Chart of accounts ----------------------------------------------------
export const ACCOUNT_TYPES = ["asset", "liability", "equity", "revenue", "expense"] as const;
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
}

export interface AccountListQuery extends PageQuery {
  accountType?: AccountType;
  isActive?: boolean;
}

export interface AccountCreateInput {
  code: string;
  name: string;
  accountType: AccountType;
  accountSubtype?: string | null;
  normalBalance: NormalBalance;
  parentAccountId?: string | null;
  description?: string | null;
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
  update(input: { id: string; changes: CustomerUpdateInput }): Promise<Result<Customer>>;
}

export interface SuppliersApi {
  list(query: SupplierListQuery): Promise<Result<Page<Supplier>>>;
  get(id: string): Promise<Result<Supplier>>;
  create(input: SupplierCreateInput): Promise<Result<Supplier>>;
  update(input: { id: string; changes: SupplierUpdateInput }): Promise<Result<Supplier>>;
}

export interface AccountsApi {
  list(query: AccountListQuery): Promise<Result<Page<Account>>>;
  get(id: string): Promise<Result<Account>>;
  create(input: AccountCreateInput): Promise<Result<Account>>;
}

export interface BankAccountsApi {
  list(query: BankAccountListQuery): Promise<Result<Page<BankAccount>>>;
  get(id: string): Promise<Result<BankAccount>>;
  create(input: BankAccountCreateInput): Promise<Result<BankAccount>>;
}

export interface PeriodsApi {
  list(query: PeriodListQuery): Promise<Result<Page<AccountingPeriod>>>;
  get(id: string): Promise<Result<AccountingPeriod>>;
  create(input: PeriodCreateInput): Promise<Result<AccountingPeriod>>;
}
