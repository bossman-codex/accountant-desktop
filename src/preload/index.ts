import { contextBridge, ipcRenderer } from "electron";
import type { IdentityApi, IdentitySnapshot } from "../shared/identity.types";
import type { DesktopBridge, IpcChannelName } from "../shared/ipc.types";
import type {
  AccountsApi,
  BankAccountsApi,
  CustomersApi,
  PeriodsApi,
  SuppliersApi,
} from "../shared/master-data.types";
import type { LedgerApi } from "../shared/ledger.types";

// Sandboxed preload: only Electron may be required at runtime, so the channel
// names are literals type-checked against the shared contract. Every method
// maps to one fixed channel with a fixed argument shape; no raw ipcRenderer,
// generic invoke, URL, path, header, filesystem or process access crosses this
// boundary, and the raw session token never leaves the main process.
const STARTUP = "desktop:startup" satisfies IpcChannelName;
const HEALTH = "desktop:health" satisfies IpcChannelName;
const IDENTITY_STATE = "identity:state" satisfies IpcChannelName;
const IDENTITY_BOOTSTRAP_STATUS = "identity:bootstrap-status" satisfies IpcChannelName;
const IDENTITY_SIGN_IN = "identity:sign-in" satisfies IpcChannelName;
const IDENTITY_CREATE_COMPANY = "identity:create-company" satisfies IpcChannelName;
const IDENTITY_ACCEPT_INVITATION = "identity:accept-invitation" satisfies IpcChannelName;
const IDENTITY_SIGN_OUT = "identity:sign-out" satisfies IpcChannelName;
const IDENTITY_SELECT_ORGANIZATION = "identity:select-organization" satisfies IpcChannelName;
const IDENTITY_REFRESH = "identity:refresh" satisfies IpcChannelName;
const IDENTITY_CHANGED = "identity:changed" satisfies IpcChannelName;
const CUSTOMERS_LIST = "customers:list" satisfies IpcChannelName;
const CUSTOMERS_GET = "customers:get" satisfies IpcChannelName;
const CUSTOMERS_CREATE = "customers:create" satisfies IpcChannelName;
const CUSTOMERS_UPDATE = "customers:update" satisfies IpcChannelName;
const SUPPLIERS_LIST = "suppliers:list" satisfies IpcChannelName;
const SUPPLIERS_GET = "suppliers:get" satisfies IpcChannelName;
const SUPPLIERS_CREATE = "suppliers:create" satisfies IpcChannelName;
const SUPPLIERS_UPDATE = "suppliers:update" satisfies IpcChannelName;
const ACCOUNTS_LIST = "accounts:list" satisfies IpcChannelName;
const ACCOUNTS_GET = "accounts:get" satisfies IpcChannelName;
const ACCOUNTS_CREATE = "accounts:create" satisfies IpcChannelName;
const BANK_ACCOUNTS_LIST = "bank-accounts:list" satisfies IpcChannelName;
const BANK_ACCOUNTS_GET = "bank-accounts:get" satisfies IpcChannelName;
const BANK_ACCOUNTS_CREATE = "bank-accounts:create" satisfies IpcChannelName;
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
const DOCUMENTS_CREATE_BATCH = "documents:create-batch" satisfies IpcChannelName;
const DOCUMENTS_POST_BATCH = "documents:post-batch" satisfies IpcChannelName;
const DOCUMENTS_VOID = "documents:void" satisfies IpcChannelName;
const DOCUMENTS_OPEN = "documents:open" satisfies IpcChannelName;
const DOCUMENTS_TAX_OPTIONS = "documents:tax-options" satisfies IpcChannelName;
const PAYMENTS_LIST = "payments:list" satisfies IpcChannelName;
const PAYMENTS_RECORD = "payments:record" satisfies IpcChannelName;
const EXPENSES_LIST = "expenses:list" satisfies IpcChannelName;
const EXPENSES_RECORD = "expenses:record" satisfies IpcChannelName;
const REPORTS_RUN = "reports:run" satisfies IpcChannelName;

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
const accountsApi: AccountsApi = {
  list: (query) => ipcRenderer.invoke(ACCOUNTS_LIST, query),
  get: (id) => ipcRenderer.invoke(ACCOUNTS_GET, id),
  create: (input) => ipcRenderer.invoke(ACCOUNTS_CREATE, input),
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
    createBatch: (vouchers) => ipcRenderer.invoke(JOURNALS_CREATE_BATCH, vouchers),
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

const identityApi: IdentityApi = {
  getState: () => ipcRenderer.invoke(IDENTITY_STATE),
  bootstrapStatus: () => ipcRenderer.invoke(IDENTITY_BOOTSTRAP_STATUS),
  signIn: (input) => ipcRenderer.invoke(IDENTITY_SIGN_IN, input),
  createCompany: (input) => ipcRenderer.invoke(IDENTITY_CREATE_COMPANY, input),
  acceptInvitation: (input) => ipcRenderer.invoke(IDENTITY_ACCEPT_INVITATION, input),
  signOut: () => ipcRenderer.invoke(IDENTITY_SIGN_OUT),
  selectOrganization: (organizationId) =>
    ipcRenderer.invoke(IDENTITY_SELECT_ORGANIZATION, organizationId),
  refresh: () => ipcRenderer.invoke(IDENTITY_REFRESH),
  subscribe: (listener) => {
    const handler = (_event: unknown, snapshot: IdentitySnapshot) => listener(snapshot);
    ipcRenderer.on(IDENTITY_CHANGED, handler);
    return () => {
      ipcRenderer.removeListener(IDENTITY_CHANGED, handler);
    };
  },
};
const identity: IdentityApi = Object.freeze(identityApi);

const bridge: DesktopBridge = Object.freeze({
  getStartupInfo: () => ipcRenderer.invoke(STARTUP),
  checkHealth: () => ipcRenderer.invoke(HEALTH),
  identity,
  customers: Object.freeze(customersApi),
  suppliers: Object.freeze(suppliersApi),
  accounts: Object.freeze(accountsApi),
  bankAccounts: Object.freeze(bankAccountsApi),
  periods: Object.freeze(periodsApi),
  ledger: Object.freeze(ledgerApi),
});

contextBridge.exposeInMainWorld("accountant", bridge);
