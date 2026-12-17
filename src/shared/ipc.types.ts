// The complete renderer <-> main contract. Every method on the bridge maps to
// one fixed IPC channel handled in the main process. Nothing here accepts a
// URL, path, method, header, or channel name from the renderer.
import type { DocumentsApi } from "./document.types";
import type { IdentityApi } from "./identity.types";
import type { LedgerApi } from "./ledger.types";
import type { PayrollApi } from "./payroll.types";
import type { ProductServicesApi } from "./product-service.types";
import type { ControlsApi } from "./control.types";
import type { ReconciliationApi } from "./reconciliation.types";
import type {
  AccountingSettingsApi,
  AccountsApi,
  BankAccountsApi,
  CustomersApi,
  PeriodsApi,
  SuppliersApi,
  CompanyApi,
  AccessApi,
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
  /**
   * Safe business facts the service attached to a refusal, so the desktop can
   * explain it in the user's own terms -- an accounting date, a period's name,
   * dates and status. Scalars only, and never an internal id.
   */
  details?: Readonly<Record<string, string | number | boolean>>;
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

/** What a live-update notice can be about: the API stream's type names. */
export const LIVE_TYPES = [
  "company",
  "member",
  "branch",
  "account",
  "accounting_period",
  "customer",
  "supplier",
  "product_service",
  "invoice",
  "bill",
  "expense",
  "payment",
  "journal",
  "bank_account",
  "bank_statement",
  "reconciliation",
  "employee",
  "payroll_run",
  "document",
  "approval_rule",
  "approval",
] as const;
export type LiveType = (typeof LIVE_TYPES)[number];

/**
 * Something changed in the active company. Only a hint: screens refetch
 * through the normal routes. "resync" means changes may have been missed, so
 * everything shown should be refetched.
 */
export type LiveChange =
  | { type: LiveType; action: "created" | "updated" | "deleted"; id: string }
  | { type: "all"; action: "resync"; id: null };

export interface LiveUpdatesApi {
  /** Returns the unsubscribe function. */
  subscribe(listener: (change: LiveChange) => void): () => void;
}

export interface DesktopBridge {
  getStartupInfo(): Promise<StartupInfo>;
  checkHealth(): Promise<Result<HealthResponse>>;
  identity: IdentityApi;
  liveUpdates: LiveUpdatesApi;
  customers: CustomersApi;
  suppliers: SuppliersApi;
  productServices: ProductServicesApi;
  accounts: AccountsApi;
  accountingSettings: AccountingSettingsApi;
  company: CompanyApi;
  access: AccessApi;
  documents: DocumentsApi;
  bankAccounts: BankAccountsApi;
  periods: PeriodsApi;
  ledger: LedgerApi;
  payroll: PayrollApi;
  controls: ControlsApi;
  reconciliation: ReconciliationApi;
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
  liveChange: "live:change",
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
  productsServicesList: "products-services:list",
  productsServicesGet: "products-services:get",
  productsServicesCreate: "products-services:create",
  productsServicesUpdate: "products-services:update",
  productsServicesDelete: "products-services:delete",
  productsServicesImport: "products-services:import",
  productsServicesChooseImportFile: "products-services:choose-import-file",
  productsServicesSaveImportTemplate: "products-services:save-import-template",
  accountsList: "accounts:list",
  accountsGet: "accounts:get",
  accountsCreate: "accounts:create",
  accountsUpdate: "accounts:update",
  accountingSettingsGet: "accounting-settings:get",
  accountingSettingsSave: "accounting-settings:save",
  // Company identity and who may work in this company.
  companyGet: "company:get",
  companySave: "company:save",
  accessMembers: "access:members",
  accessRoles: "access:roles",
  accessUpdateMember: "access:update-member",
  accessInvite: "access:invite",
  accessInvitations: "access:invitations",
  accessRevokeInvitation: "access:revoke-invitation",
  accessCopyInvitationToken: "access:copy-invitation-token",
  branchesList: "branches:list",
  branchesCreate: "branches:create",
  branchesUpdate: "branches:update",
  auditList: "audit:list",
  auditGet: "audit:get",
  approvalRulesList: "approval-rules:list",
  approvalRulesCreate: "approval-rules:create",
  approvalRulesUpdate: "approval-rules:update",
  approvalsList: "approvals:list",
  approvalsSubmit: "approvals:submit",
  approvalsApprove: "approvals:approve",
  approvalsReject: "approvals:reject",
  // Customer-facing documents: named by record, never by content.
  customerDocumentGet: "customer-document:get",
  customerDocumentPrint: "customer-document:print",
  customerDocumentSave: "customer-document:save",
  customerDocumentSend: "customer-document:send",
  bankAccountsList: "bank-accounts:list",
  bankAccountsGet: "bank-accounts:get",
  bankAccountsCreate: "bank-accounts:create",
  // Bank reconciliation: statements are evidence, matching never posts.
  reconciliationStatements: "reconciliation:statements",
  reconciliationStatement: "reconciliation:statement",
  reconciliationImportStatement: "reconciliation:import-statement",
  reconciliationList: "reconciliation:list",
  reconciliationStart: "reconciliation:start",
  reconciliationGet: "reconciliation:get",
  reconciliationCandidates: "reconciliation:candidates",
  reconciliationMatch: "reconciliation:match",
  reconciliationUnmatch: "reconciliation:unmatch",
  reconciliationAutoMatch: "reconciliation:auto-match",
  reconciliationComplete: "reconciliation:complete",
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
  // Payroll: people, pay setup and runs. One fixed channel per operation.
  payrollEmployeesList: "payroll:employees-list",
  payrollEmployeesCreate: "payroll:employees-create",
  payrollEmployeesUpdate: "payroll:employees-update",
  payrollComponentsList: "payroll:components-list",
  payrollComponentsCreate: "payroll:components-create",
  payrollAssignmentsList: "payroll:assignments-list",
  payrollAssignmentsCreate: "payroll:assignments-create",
  payrollAssignmentsEnd: "payroll:assignments-end",
  payrollRunsList: "payroll:runs-list",
  payrollRunsGet: "payroll:runs-get",
  payrollRunsCreate: "payroll:runs-create",
  payrollRunsCalculate: "payroll:runs-calculate",
  payrollRunsApprove: "payroll:runs-approve",
  payrollRunsPost: "payroll:runs-post",
  payrollRunsPayslip: "payroll:runs-payslip",
} as const;

export type IpcChannelName = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];
