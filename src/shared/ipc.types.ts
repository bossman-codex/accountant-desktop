// The complete renderer <-> main contract. Every method on the bridge maps to
// one fixed IPC channel handled in the main process. Nothing here accepts a
// URL, path, method, header, or channel name from the renderer.
import type { IdentityApi } from "./identity.types";
import type { LedgerApi } from "./ledger.types";
import type {
  AccountsApi,
  BankAccountsApi,
  CustomersApi,
  PeriodsApi,
  SuppliersApi,
} from "./master-data.types";

export type ApiErrorKind =
  | "configuration"
  | "network"
  | "timeout"
  | "authentication"
  | "validation"
  | "server"
  | "http"
  | "malformed";

export interface ApiError {
  code: string;
  /** Deliberately authored, safe sentence. Never a raw exception message. */
  message: string;
  status: number | null;
  kind: ApiErrorKind;
  isNetworkError: boolean;
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: ApiError };

export interface HealthResponse {
  status: "ok";
}

export type DesktopEnvironment = "development" | "production" | "test";

export interface DesktopConfig {
  apiBaseUrl: string;
  timeoutMs: number;
  environment: DesktopEnvironment;
}

export interface StartupInfo {
  version: string;
  environment: DesktopEnvironment;
  /** Configuration errors are reported here instead of failing startup. */
  config: Result<{ apiBaseUrl: string }>;
}

export interface DesktopBridge {
  getStartupInfo(): Promise<StartupInfo>;
  checkHealth(): Promise<Result<HealthResponse>>;
  identity: IdentityApi;
  customers: CustomersApi;
  suppliers: SuppliersApi;
  accounts: AccountsApi;
  bankAccounts: BankAccountsApi;
  periods: PeriodsApi;
  ledger: LedgerApi;
}

// The main process registers exactly these channels. The sandboxed preload
// cannot require local modules, so it repeats the literals and type-checks
// them against IpcChannelName (see src/preload/index.ts).
export const IPC_CHANNELS = {
  startup: "desktop:startup",
  health: "desktop:health",
  identityState: "identity:state",
  identityBootstrapStatus: "identity:bootstrap-status",
  identitySignIn: "identity:sign-in",
  identityCreateCompany: "identity:create-company",
  identityAcceptInvitation: "identity:accept-invitation",
  identitySignOut: "identity:sign-out",
  identitySelectOrganization: "identity:select-organization",
  identityRefresh: "identity:refresh",
  /** main -> renderer push of a new IdentitySnapshot. */
  identityChanged: "identity:changed",
  // Master data (Phase 4). One fixed channel per operation; the active
  // organization is injected by the main process.
  customersList: "customers:list",
  customersGet: "customers:get",
  customersCreate: "customers:create",
  customersUpdate: "customers:update",
  suppliersList: "suppliers:list",
  suppliersGet: "suppliers:get",
  suppliersCreate: "suppliers:create",
  suppliersUpdate: "suppliers:update",
  accountsList: "accounts:list",
  accountsGet: "accounts:get",
  accountsCreate: "accounts:create",
  bankAccountsList: "bank-accounts:list",
  bankAccountsGet: "bank-accounts:get",
  bankAccountsCreate: "bank-accounts:create",
  periodsList: "periods:list",
  periodsGet: "periods:get",
  periodsCreate: "periods:create",
  // Books, ledgers and reports (Phase 5). One fixed channel per operation.
  journalsList: "journals:list",
  journalsGet: "journals:get",
  journalsCreateBatch: "journals:create-batch",
  journalsPostBatch: "journals:post-batch",
  journalsVoid: "journals:void",
  journalsReverse: "journals:reverse",
  documentsList: "documents:list",
  documentsGet: "documents:get",
  documentsCreateBatch: "documents:create-batch",
  documentsPostBatch: "documents:post-batch",
  documentsVoid: "documents:void",
  documentsOpen: "documents:open",
  documentsTaxOptions: "documents:tax-options",
  paymentsList: "payments:list",
  paymentsRecord: "payments:record",
  expensesList: "expenses:list",
  expensesRecord: "expenses:record",
  reportsRun: "reports:run",
} as const;

export type IpcChannelName = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];
