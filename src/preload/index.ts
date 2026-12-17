import { contextBridge, ipcRenderer } from "electron";
import type { DocumentsApi } from "../shared/document.types";
import type { IdentityApi, IdentitySnapshot } from "../shared/identity.types";
import type {
  DesktopBridge,
  IpcChannelName,
  LiveChange,
  LiveUpdatesApi,
} from "../shared/ipc.types";
import type {
  AccountingSettingsApi,
  AccountsApi,
  BankAccountsApi,
  CustomersApi,
  PeriodsApi,
  SuppliersApi,
  CompanyApi,
  AccessApi,
} from "../shared/master-data.types";
import type { LedgerApi } from "../shared/ledger.types";
import type { PayrollApi } from "../shared/payroll.types";
import type { ProductServicesApi } from "../shared/product-service.types";
import type { ControlsApi } from "../shared/control.types";
import type { ReconciliationApi } from "../shared/reconciliation.types";

// Sandboxed preload: only Electron may be required at runtime, so the channel
// names are literals type-checked against the shared contract. Every method
// maps to one fixed channel with a fixed argument shape; no raw ipcRenderer,
// generic invoke, URL, path, header, filesystem or process access crosses this
// boundary, and the raw session token never leaves the main process.
const STARTUP = "desktop:startup" satisfies IpcChannelName;
const HEALTH = "desktop:health" satisfies IpcChannelName;
const IDENTITY_STATE = "identity:state" satisfies IpcChannelName;
const IDENTITY_BOOTSTRAP_STATUS =
  "identity:bootstrap-status" satisfies IpcChannelName;
const IDENTITY_SIGN_IN = "identity:sign-in" satisfies IpcChannelName;
const IDENTITY_CREATE_COMPANY =
  "identity:create-company" satisfies IpcChannelName;
const IDENTITY_ACCEPT_INVITATION =
  "identity:accept-invitation" satisfies IpcChannelName;
const IDENTITY_SIGN_OUT = "identity:sign-out" satisfies IpcChannelName;
const IDENTITY_SELECT_ORGANIZATION =
  "identity:select-organization" satisfies IpcChannelName;
const IDENTITY_REFRESH = "identity:refresh" satisfies IpcChannelName;
const IDENTITY_CHANGED = "identity:changed" satisfies IpcChannelName;
const LIVE_CHANGE = "live:change" satisfies IpcChannelName;
const CUSTOMERS_LIST = "customers:list" satisfies IpcChannelName;
const CUSTOMERS_GET = "customers:get" satisfies IpcChannelName;
const CUSTOMERS_CREATE = "customers:create" satisfies IpcChannelName;
const CUSTOMERS_UPDATE = "customers:update" satisfies IpcChannelName;
const SUPPLIERS_LIST = "suppliers:list" satisfies IpcChannelName;
const SUPPLIERS_GET = "suppliers:get" satisfies IpcChannelName;
const SUPPLIERS_CREATE = "suppliers:create" satisfies IpcChannelName;
const SUPPLIERS_UPDATE = "suppliers:update" satisfies IpcChannelName;
const PRODUCTS_SERVICES_LIST =
  "products-services:list" satisfies IpcChannelName;
const PRODUCTS_SERVICES_GET = "products-services:get" satisfies IpcChannelName;
const PRODUCTS_SERVICES_CREATE =
  "products-services:create" satisfies IpcChannelName;
const PRODUCTS_SERVICES_UPDATE =
  "products-services:update" satisfies IpcChannelName;
const PRODUCTS_SERVICES_DELETE =
  "products-services:delete" satisfies IpcChannelName;
const PRODUCTS_SERVICES_IMPORT =
  "products-services:import" satisfies IpcChannelName;
const PRODUCTS_SERVICES_CHOOSE_IMPORT_FILE =
  "products-services:choose-import-file" satisfies IpcChannelName;
const PRODUCTS_SERVICES_SAVE_IMPORT_TEMPLATE =
  "products-services:save-import-template" satisfies IpcChannelName;
const ACCOUNTS_LIST = "accounts:list" satisfies IpcChannelName;
const ACCOUNTS_GET = "accounts:get" satisfies IpcChannelName;
const ACCOUNTS_CREATE = "accounts:create" satisfies IpcChannelName;
const ACCOUNTS_UPDATE = "accounts:update" satisfies IpcChannelName;
const ACCOUNTING_SETTINGS_GET =
  "accounting-settings:get" satisfies IpcChannelName;
const ACCOUNTING_SETTINGS_SAVE =
  "accounting-settings:save" satisfies IpcChannelName;
const COMPANY_GET = "company:get" satisfies IpcChannelName;
const COMPANY_SAVE = "company:save" satisfies IpcChannelName;
const ACCESS_MEMBERS = "access:members" satisfies IpcChannelName;
const ACCESS_ROLES = "access:roles" satisfies IpcChannelName;
const ACCESS_UPDATE_MEMBER = "access:update-member" satisfies IpcChannelName;
const ACCESS_INVITE = "access:invite" satisfies IpcChannelName;
const ACCESS_INVITATIONS = "access:invitations" satisfies IpcChannelName;
const ACCESS_REVOKE_INVITATION =
  "access:revoke-invitation" satisfies IpcChannelName;
const ACCESS_COPY_INVITATION_TOKEN =
  "access:copy-invitation-token" satisfies IpcChannelName;
const BRANCHES_LIST = "branches:list" satisfies IpcChannelName;
const BRANCHES_CREATE = "branches:create" satisfies IpcChannelName;
const BRANCHES_UPDATE = "branches:update" satisfies IpcChannelName;
const AUDIT_LIST = "audit:list" satisfies IpcChannelName;
const AUDIT_GET = "audit:get" satisfies IpcChannelName;
const APPROVAL_RULES_LIST = "approval-rules:list" satisfies IpcChannelName;
const APPROVAL_RULES_CREATE = "approval-rules:create" satisfies IpcChannelName;
const APPROVAL_RULES_UPDATE = "approval-rules:update" satisfies IpcChannelName;
const APPROVALS_LIST = "approvals:list" satisfies IpcChannelName;
const APPROVALS_SUBMIT = "approvals:submit" satisfies IpcChannelName;
const APPROVALS_APPROVE = "approvals:approve" satisfies IpcChannelName;
const APPROVALS_REJECT = "approvals:reject" satisfies IpcChannelName;
const CUSTOMER_DOCUMENT_GET = "customer-document:get" satisfies IpcChannelName;
const CUSTOMER_DOCUMENT_PRINT =
  "customer-document:print" satisfies IpcChannelName;
const CUSTOMER_DOCUMENT_SAVE =
  "customer-document:save" satisfies IpcChannelName;
const CUSTOMER_DOCUMENT_SEND =
  "customer-document:send" satisfies IpcChannelName;
const BANK_ACCOUNTS_LIST = "bank-accounts:list" satisfies IpcChannelName;
const BANK_ACCOUNTS_GET = "bank-accounts:get" satisfies IpcChannelName;
const BANK_ACCOUNTS_CREATE = "bank-accounts:create" satisfies IpcChannelName;
const RC_STATEMENTS = "reconciliation:statements" satisfies IpcChannelName;
const RC_STATEMENT = "reconciliation:statement" satisfies IpcChannelName;
const RC_IMPORT = "reconciliation:import-statement" satisfies IpcChannelName;
const RC_LIST = "reconciliation:list" satisfies IpcChannelName;
const RC_START = "reconciliation:start" satisfies IpcChannelName;
const RC_GET = "reconciliation:get" satisfies IpcChannelName;
const RC_CANDIDATES = "reconciliation:candidates" satisfies IpcChannelName;
const RC_MATCH = "reconciliation:match" satisfies IpcChannelName;
const RC_UNMATCH = "reconciliation:unmatch" satisfies IpcChannelName;
const RC_AUTO_MATCH = "reconciliation:auto-match" satisfies IpcChannelName;
const RC_COMPLETE = "reconciliation:complete" satisfies IpcChannelName;
const PERIODS_LIST = "periods:list" satisfies IpcChannelName;
const PERIODS_GET = "periods:get" satisfies IpcChannelName;
const PERIODS_CREATE = "periods:create" satisfies IpcChannelName;
const JOURNALS_LIST = "journals:list" satisfies IpcChannelName;
const JOURNALS_GET = "journals:get" satisfies IpcChannelName;
const JOURNALS_CREATE_BATCH = "journals:create-batch" satisfies IpcChannelName;
const JOURNALS_POST_BATCH = "journals:post-batch" satisfies IpcChannelName;
const JOURNALS_VOID = "journals:void" satisfies IpcChannelName;
const JOURNALS_REVERSE = "journals:reverse" satisfies IpcChannelName;
const DOCUMENTS_LIST = "documents:list" satisfies IpcChannelName;
const DOCUMENTS_GET = "documents:get" satisfies IpcChannelName;
const DOCUMENTS_CREATE_BATCH =
  "documents:create-batch" satisfies IpcChannelName;
const DOCUMENTS_POST_BATCH = "documents:post-batch" satisfies IpcChannelName;
const DOCUMENTS_VOID = "documents:void" satisfies IpcChannelName;
const DOCUMENTS_OPEN = "documents:open" satisfies IpcChannelName;
const DOCUMENTS_TAX_OPTIONS = "documents:tax-options" satisfies IpcChannelName;
const PAYMENTS_LIST = "payments:list" satisfies IpcChannelName;
const PAYMENTS_RECORD = "payments:record" satisfies IpcChannelName;
const EXPENSES_LIST = "expenses:list" satisfies IpcChannelName;
const EXPENSES_RECORD = "expenses:record" satisfies IpcChannelName;
const REPORTS_RUN = "reports:run" satisfies IpcChannelName;
const PAYROLL_EMPLOYEES_LIST =
  "payroll:employees-list" satisfies IpcChannelName;
const PAYROLL_EMPLOYEES_CREATE =
  "payroll:employees-create" satisfies IpcChannelName;
const PAYROLL_EMPLOYEES_UPDATE =
  "payroll:employees-update" satisfies IpcChannelName;
const PAYROLL_COMPONENTS_LIST =
  "payroll:components-list" satisfies IpcChannelName;
const PAYROLL_COMPONENTS_CREATE =
  "payroll:components-create" satisfies IpcChannelName;
const PAYROLL_ASSIGNMENTS_LIST =
  "payroll:assignments-list" satisfies IpcChannelName;
const PAYROLL_ASSIGNMENTS_CREATE =
  "payroll:assignments-create" satisfies IpcChannelName;
const PAYROLL_ASSIGNMENTS_END =
  "payroll:assignments-end" satisfies IpcChannelName;
const PAYROLL_RUNS_LIST = "payroll:runs-list" satisfies IpcChannelName;
const PAYROLL_RUNS_GET = "payroll:runs-get" satisfies IpcChannelName;
const PAYROLL_RUNS_CREATE = "payroll:runs-create" satisfies IpcChannelName;
const PAYROLL_RUNS_CALCULATE =
  "payroll:runs-calculate" satisfies IpcChannelName;
const PAYROLL_RUNS_APPROVE = "payroll:runs-approve" satisfies IpcChannelName;
const PAYROLL_RUNS_POST = "payroll:runs-post" satisfies IpcChannelName;
const PAYROLL_RUNS_PAYSLIP = "payroll:runs-payslip" satisfies IpcChannelName;

// Master data: every method takes exactly one argument (a query, an id or an
// input). The active organization is added by the main process.
const customersApi: CustomersApi = {
  list: (query) => ipcRenderer.invoke(CUSTOMERS_LIST, query),
  get: (id) => ipcRenderer.invoke(CUSTOMERS_GET, id),
  create: (input) => ipcRenderer.invoke(CUSTOMERS_CREATE, input),
  update: (input) => ipcRenderer.invoke(CUSTOMERS_UPDATE, input),
};
const suppliersApi: SuppliersApi = {
  list: (query) => ipcRenderer.invoke(SUPPLIERS_LIST, query),
  get: (id) => ipcRenderer.invoke(SUPPLIERS_GET, id),
  create: (input) => ipcRenderer.invoke(SUPPLIERS_CREATE, input),
  update: (input) => ipcRenderer.invoke(SUPPLIERS_UPDATE, input),
};
const productServicesApi: ProductServicesApi = {
  list: (query) => ipcRenderer.invoke(PRODUCTS_SERVICES_LIST, query),
  get: (id) => ipcRenderer.invoke(PRODUCTS_SERVICES_GET, id),
  create: (input) => ipcRenderer.invoke(PRODUCTS_SERVICES_CREATE, input),
  update: (input) => ipcRenderer.invoke(PRODUCTS_SERVICES_UPDATE, input),
  delete: (id) => ipcRenderer.invoke(PRODUCTS_SERVICES_DELETE, id),
  import: (rows) => ipcRenderer.invoke(PRODUCTS_SERVICES_IMPORT, rows),
  chooseImportFile: () =>
    ipcRenderer.invoke(PRODUCTS_SERVICES_CHOOSE_IMPORT_FILE),
  saveImportTemplate: () =>
    ipcRenderer.invoke(PRODUCTS_SERVICES_SAVE_IMPORT_TEMPLATE),
};
const accountsApi: AccountsApi = {
  list: (query) => ipcRenderer.invoke(ACCOUNTS_LIST, query),
  get: (id) => ipcRenderer.invoke(ACCOUNTS_GET, id),
  create: (input) => ipcRenderer.invoke(ACCOUNTS_CREATE, input),
  update: (input) => ipcRenderer.invoke(ACCOUNTS_UPDATE, input),
};
const accountingSettingsApi: AccountingSettingsApi = {
  get: () => ipcRenderer.invoke(ACCOUNTING_SETTINGS_GET),
  save: (input) => ipcRenderer.invoke(ACCOUNTING_SETTINGS_SAVE, input),
};
const companyApi: CompanyApi = {
  get: () => ipcRenderer.invoke(COMPANY_GET),
  save: (input) => ipcRenderer.invoke(COMPANY_SAVE, input),
};
const documentsApi: DocumentsApi = {
  get: (ref) => ipcRenderer.invoke(CUSTOMER_DOCUMENT_GET, ref),
  print: (ref) => ipcRenderer.invoke(CUSTOMER_DOCUMENT_PRINT, ref),
  save: (ref) => ipcRenderer.invoke(CUSTOMER_DOCUMENT_SAVE, ref),
  send: (input) => ipcRenderer.invoke(CUSTOMER_DOCUMENT_SEND, input),
};
const accessApi: AccessApi = {
  members: () => ipcRenderer.invoke(ACCESS_MEMBERS),
  roles: () => ipcRenderer.invoke(ACCESS_ROLES),
  updateMember: (input) => ipcRenderer.invoke(ACCESS_UPDATE_MEMBER, input),
  invite: (input) => ipcRenderer.invoke(ACCESS_INVITE, input),
  invitations: () => ipcRenderer.invoke(ACCESS_INVITATIONS),
  revokeInvitation: (id) => ipcRenderer.invoke(ACCESS_REVOKE_INVITATION, id),
  copyInvitationToken: (token) =>
    ipcRenderer.invoke(ACCESS_COPY_INVITATION_TOKEN, token),
};
const controlsApi: ControlsApi = {
  branches: Object.freeze({
    list: () => ipcRenderer.invoke(BRANCHES_LIST),
    create: (input) => ipcRenderer.invoke(BRANCHES_CREATE, input),
    update: (input) => ipcRenderer.invoke(BRANCHES_UPDATE, input),
  }),
  audit: Object.freeze({
    list: (query) => ipcRenderer.invoke(AUDIT_LIST, query),
    get: (id) => ipcRenderer.invoke(AUDIT_GET, id),
  }),
  approvalRules: Object.freeze({
    list: () => ipcRenderer.invoke(APPROVAL_RULES_LIST),
    create: (input) => ipcRenderer.invoke(APPROVAL_RULES_CREATE, input),
    update: (input) => ipcRenderer.invoke(APPROVAL_RULES_UPDATE, input),
  }),
  approvals: Object.freeze({
    list: () => ipcRenderer.invoke(APPROVALS_LIST),
    submit: (kind, id) => ipcRenderer.invoke(APPROVALS_SUBMIT, { kind, id }),
    approve: (id, reason) =>
      ipcRenderer.invoke(APPROVALS_APPROVE, { id, reason }),
    reject: (id, reason) =>
      ipcRenderer.invoke(APPROVALS_REJECT, { id, reason }),
  }),
};
const reconciliationApi: ReconciliationApi = {
  statements: (id) => ipcRenderer.invoke(RC_STATEMENTS, id),
  statement: (id) => ipcRenderer.invoke(RC_STATEMENT, id),
  importStatement: (input) => ipcRenderer.invoke(RC_IMPORT, input),
  list: (id) => ipcRenderer.invoke(RC_LIST, id),
  start: (input) => ipcRenderer.invoke(RC_START, input),
  get: (id) => ipcRenderer.invoke(RC_GET, id),
  candidates: (input) => ipcRenderer.invoke(RC_CANDIDATES, input),
  match: (input) => ipcRenderer.invoke(RC_MATCH, input),
  unmatch: (input) => ipcRenderer.invoke(RC_UNMATCH, input),
  autoMatch: (id) => ipcRenderer.invoke(RC_AUTO_MATCH, id),
  complete: (id) => ipcRenderer.invoke(RC_COMPLETE, id),
};

const bankAccountsApi: BankAccountsApi = {
  list: (query) => ipcRenderer.invoke(BANK_ACCOUNTS_LIST, query),
  get: (id) => ipcRenderer.invoke(BANK_ACCOUNTS_GET, id),
  create: (input) => ipcRenderer.invoke(BANK_ACCOUNTS_CREATE, input),
};
const periodsApi: PeriodsApi = {
  list: (query) => ipcRenderer.invoke(PERIODS_LIST, query),
  get: (id) => ipcRenderer.invoke(PERIODS_GET, id),
  create: (input) => ipcRenderer.invoke(PERIODS_CREATE, input),
};

// Books, ledgers and reports: one argument per call, organization added in main.
const ledgerApi: LedgerApi = {
  journals: Object.freeze({
    list: (query) => ipcRenderer.invoke(JOURNALS_LIST, query),
    get: (id) => ipcRenderer.invoke(JOURNALS_GET, id),
    createBatch: (vouchers) =>
      ipcRenderer.invoke(JOURNALS_CREATE_BATCH, vouchers),
    postBatch: (ids) => ipcRenderer.invoke(JOURNALS_POST_BATCH, ids),
    voidDraft: (id) => ipcRenderer.invoke(JOURNALS_VOID, id),
    reverse: (input) => ipcRenderer.invoke(JOURNALS_REVERSE, input),
  }),
  documents: Object.freeze({
    list: (input) => ipcRenderer.invoke(DOCUMENTS_LIST, input),
    get: (input) => ipcRenderer.invoke(DOCUMENTS_GET, input),
    createBatch: (input) => ipcRenderer.invoke(DOCUMENTS_CREATE_BATCH, input),
    postBatch: (input) => ipcRenderer.invoke(DOCUMENTS_POST_BATCH, input),
    voidDraft: (input) => ipcRenderer.invoke(DOCUMENTS_VOID, input),
    open: (input) => ipcRenderer.invoke(DOCUMENTS_OPEN, input),
    taxOptions: (input) => ipcRenderer.invoke(DOCUMENTS_TAX_OPTIONS, input),
  }),
  payments: Object.freeze({
    list: (query) => ipcRenderer.invoke(PAYMENTS_LIST, query),
    record: (input) => ipcRenderer.invoke(PAYMENTS_RECORD, input),
  }),
  expenses: Object.freeze({
    list: (query) => ipcRenderer.invoke(EXPENSES_LIST, query),
    record: (input) => ipcRenderer.invoke(EXPENSES_RECORD, input),
  }),
  report: (request) => ipcRenderer.invoke(REPORTS_RUN, request),
};

const payrollApi: PayrollApi = {
  employees: Object.freeze({
    list: (query) => ipcRenderer.invoke(PAYROLL_EMPLOYEES_LIST, query),
    create: (input) => ipcRenderer.invoke(PAYROLL_EMPLOYEES_CREATE, input),
    update: (input) => ipcRenderer.invoke(PAYROLL_EMPLOYEES_UPDATE, input),
  }),
  components: Object.freeze({
    list: (query) => ipcRenderer.invoke(PAYROLL_COMPONENTS_LIST, query),
    create: (input) => ipcRenderer.invoke(PAYROLL_COMPONENTS_CREATE, input),
  }),
  assignments: Object.freeze({
    list: (query) => ipcRenderer.invoke(PAYROLL_ASSIGNMENTS_LIST, query),
    create: (input) => ipcRenderer.invoke(PAYROLL_ASSIGNMENTS_CREATE, input),
    end: (input) => ipcRenderer.invoke(PAYROLL_ASSIGNMENTS_END, input),
  }),
  runs: Object.freeze({
    list: (query) => ipcRenderer.invoke(PAYROLL_RUNS_LIST, query),
    get: (id) => ipcRenderer.invoke(PAYROLL_RUNS_GET, id),
    create: (input) => ipcRenderer.invoke(PAYROLL_RUNS_CREATE, input),
    calculate: (id) => ipcRenderer.invoke(PAYROLL_RUNS_CALCULATE, id),
    approve: (input) => ipcRenderer.invoke(PAYROLL_RUNS_APPROVE, input),
    post: (input) => ipcRenderer.invoke(PAYROLL_RUNS_POST, input),
    payslip: (input) => ipcRenderer.invoke(PAYROLL_RUNS_PAYSLIP, input),
  }),
};

const identityApi: IdentityApi = {
  getState: () => ipcRenderer.invoke(IDENTITY_STATE),
  bootstrapStatus: () => ipcRenderer.invoke(IDENTITY_BOOTSTRAP_STATUS),
  signIn: (input) => ipcRenderer.invoke(IDENTITY_SIGN_IN, input),
  createCompany: (input) => ipcRenderer.invoke(IDENTITY_CREATE_COMPANY, input),
  acceptInvitation: (input) =>
    ipcRenderer.invoke(IDENTITY_ACCEPT_INVITATION, input),
  signOut: () => ipcRenderer.invoke(IDENTITY_SIGN_OUT),
  selectOrganization: (organizationId) =>
    ipcRenderer.invoke(IDENTITY_SELECT_ORGANIZATION, organizationId),
  refresh: () => ipcRenderer.invoke(IDENTITY_REFRESH),
  subscribe: (listener) => {
    const handler = (_event: unknown, snapshot: IdentitySnapshot) =>
      listener(snapshot);
    ipcRenderer.on(IDENTITY_CHANGED, handler);
    return () => {
      ipcRenderer.removeListener(IDENTITY_CHANGED, handler);
    };
  },
};
const identity: IdentityApi = Object.freeze(identityApi);

// Change notices pushed by main for the active company (see
// src/api/live-updates.ts). Main has already checked their shape; only the
// three known fields are passed on.
const liveUpdatesApi: LiveUpdatesApi = {
  subscribe: (listener) => {
    const handler = (_event: unknown, change: LiveChange) =>
      listener(
        change.type === "all"
          ? { type: "all", action: "resync", id: null }
          : { type: change.type, action: change.action, id: change.id },
      );
    ipcRenderer.on(LIVE_CHANGE, handler);
    return () => {
      ipcRenderer.removeListener(LIVE_CHANGE, handler);
    };
  },
};

const bridge: DesktopBridge = Object.freeze({
  getStartupInfo: () => ipcRenderer.invoke(STARTUP),
  checkHealth: () => ipcRenderer.invoke(HEALTH),
  identity,
  liveUpdates: Object.freeze(liveUpdatesApi),
  customers: Object.freeze(customersApi),
  suppliers: Object.freeze(suppliersApi),
  productServices: Object.freeze(productServicesApi),
  accounts: Object.freeze(accountsApi),
  accountingSettings: Object.freeze(accountingSettingsApi),
  company: Object.freeze(companyApi),
  access: Object.freeze(accessApi),
  documents: Object.freeze(documentsApi),
  bankAccounts: Object.freeze(bankAccountsApi),
  periods: Object.freeze(periodsApi),
  ledger: Object.freeze(ledgerApi),
  payroll: Object.freeze(payrollApi),
  controls: Object.freeze(controlsApi),
  reconciliation: Object.freeze(reconciliationApi),
});

contextBridge.exposeInMainWorld("accountant", bridge);
