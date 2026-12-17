import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  safeStorage,
  session,
} from "electron";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { ApiClient } from "../api/client";
import { LiveUpdates } from "../api/live-updates";
import { checkHealth } from "../api/health.api";
import { masterDataApi } from "../api/master-data.api";
import { ledgerApi } from "../api/ledger.api";
import { documentsApi } from "../api/documents.api";
import { controlsApi } from "../api/controls.api";
import { reconciliationApi } from "../api/reconciliation.api";
import { printDocument, renderPdf } from "./document-render";
import type { DocumentRef } from "../shared/document.types";
import { parseDocumentRef, parseSendDocument } from "./document-input";
import { payrollApi } from "../api/payroll.api";
import { ApiClientError } from "../api/errors";
import { readDesktopConfig } from "../config/api";
import type { IdentitySnapshot } from "../shared/identity.types";
import {
  IPC_CHANNELS,
  type HealthResponse,
  type Result,
  type StartupInfo,
} from "../shared/ipc.types";
import { IdentityManager } from "./identity";
import {
  parseAcceptInvitationInput,
  parseCreateCompanyInput,
  parseOrganizationId,
  parseSignInInput,
  parseInvitationToken,
} from "./identity-input";
import {
  parseAccountCreate,
  parseAccountUpdate,
  parseAccountingSettings,
  parseAccountListQuery,
  parseBankAccountCreate,
  parseBankAccountListQuery,
  parseCustomerCreate,
  parseCustomerUpdate,
  parseId,
  parseListQuery,
  parsePeriodCreate,
  parsePeriodListQuery,
  parseSupplierCreate,
  parseSupplierUpdate,
  parseCompanySave,
  parseMemberUpdate,
  parseInvitation,
} from "./master-data-input";
import {
  parseExpenseInput,
  parseExpenseList,
  parseIdList,
  parseJournalListQuery,
  parseJournalReverse,
  parseLedgerId,
  parseOpenDocuments,
  parsePaymentInput,
  parsePaymentList,
  parseReportRequest,
  parseTaxOptionsQuery,
  parseTradeBatch,
  parseTradeIds,
  parseTradeList,
  parseTradeRef,
  parseVoucherBatch,
} from "./ledger-input";
import {
  parseAssignmentCreate,
  parseAssignmentEnd,
  parseAssignmentListQuery,
  parseComponentCreate,
  parseComponentListQuery,
  parseEmployeeCreate,
  parseEmployeeListQuery,
  parseEmployeeUpdate,
  parsePayrollId,
  parsePayslipRef,
  parseRunApprove,
  parseRunCreate,
  parseRunListQuery,
  parseRunPost,
} from "./payroll-input";
import {
  parseApprovalRule,
  parseApprovalRuleUpdate,
  parseApprovalSubmit,
  parseAuditQuery,
  parseBranchInput,
  parseBranchUpdate,
  parseDecision,
} from "./control-input";
import {
  parseCandidates,
  parseMatch,
  parseStartReconciliation,
  parseStatementImport,
  parseUnmatch,
} from "./reconciliation-input";
import { trustedSender } from "./security";
import { PreferenceStore, SessionStore } from "./session-store";
import { createWindow, rendererUrl } from "./window";
import {
  parseProductServiceCreate,
  parseProductServiceImport,
  parseProductServiceList,
  parseProductServiceUpdate,
} from "./product-service-input";
import {
  chooseProductServiceImportFile,
  saveProductServiceImportTemplate,
} from "./product-service-import";

// Development only: read the desktop .env next to package.json. Production
// builds take configuration from the launching environment.
let envLoadFailed = false;
try {
  const path = join(app.getAppPath(), ".env");
  if (
    !app.isPackaged &&
    process.env.DESKTOP_ENV !== "production" &&
    existsSync(path)
  )
    process.loadEnvFile(path);
} catch {
  envLoadFailed = true;
}

// Development only: isolated profile directory for test runs, so a smoke test
// never touches the developer's own stored session.
if (!app.isPackaged) {
  const dir = process.env.DESKTOP_USER_DATA_DIR;
  if (dir && isAbsolute(dir)) app.setPath("userData", dir);
  if (process.env.DESKTOP_DISABLE_GPU === "1")
    app.disableHardwareAcceleration();
}

const config = readDesktopConfig(
  envLoadFailed ? {} : process.env,
  app.isPackaged,
);

const configurationError: Result<never> = config.ok
  ? { ok: false, error: unreachable() }
  : config;

function unreachable() {
  return {
    code: "API_CONFIGURATION_ERROR",
    message: "API configuration is missing.",
    status: null,
    kind: "configuration" as const,
    isNetworkError: false,
  };
}

// Follows the active company's change stream while signed in; created once
// the API client exists, below.
let liveUpdates: LiveUpdates | null = null;
const followedCompany = (snapshot: IdentitySnapshot) =>
  snapshot.status === "authenticated" ? snapshot.activeOrganizationId : null;

const identity = new IdentityManager({
  store: new SessionStore(app.getPath("userData"), safeStorage),
  preferences: new PreferenceStore(app.getPath("userData")),
  emit: (snapshot: IdentitySnapshot) => {
    for (const window of BrowserWindow.getAllWindows())
      if (!window.isDestroyed())
        window.webContents.send(IPC_CHANNELS.identityChanged, snapshot);
    liveUpdates?.follow(followedCompany(snapshot));
  },
});
const client = config.ok
  ? new ApiClient(config.data, fetch, identity.security())
  : null;
if (client) identity.attach(client);
if (client && config.ok) {
  liveUpdates = new LiveUpdates({
    baseUrl: config.data.apiBaseUrl,
    headers: identity.security().headers,
    emit: (change) => {
      for (const window of BrowserWindow.getAllWindows())
        if (!window.isDestroyed())
          window.webContents.send(IPC_CHANNELS.liveChange, change);
    },
  });
  liveUpdates.follow(followedCompany(identity.state));
}
// Master data is always scoped to the active organization resolved in main.
const masterData = client
  ? masterDataApi(client, () => identity.state.activeOrganizationId)
  : null;
const books = client
  ? ledgerApi(client, () => identity.state.activeOrganizationId)
  : null;
const documents = client
  ? documentsApi(client, () => identity.state.activeOrganizationId)
  : null;
const people = client
  ? payrollApi(client, () => identity.state.activeOrganizationId)
  : null;
const controls = client
  ? controlsApi(client, () => identity.state.activeOrganizationId)
  : null;
const reconciliation = client
  ? reconciliationApi(client, () => identity.state.activeOrganizationId)
  : null;

void app
  .whenReady()
  .then(() => {
    session.defaultSession.setPermissionRequestHandler((_c, _p, callback) =>
      callback(false),
    );
    session.defaultSession.setPermissionCheckHandler(() => false);

    const authorize = (
      event: Electron.IpcMainInvokeEvent,
      args: unknown[],
      count: number,
    ) => {
      if (
        !trustedSender(
          {
            knownWindow: !!BrowserWindow.fromWebContents(event.sender),
            mainFrame: event.senderFrame === event.sender.mainFrame,
            url: event.senderFrame?.url ?? "",
            argumentCount: args.length,
          },
          rendererUrl,
          count,
        )
      )
        throw new Error("Unapproved IPC request.");
    };

    /** Registers a fixed channel with an exact argument count. */
    const fixed = (
      channel: string,
      count: number,
      run: (args: unknown[]) => unknown,
    ) =>
      ipcMain.handle(channel, (event, ...args: unknown[]) => {
        authorize(event, args, count);
        if (!client) return configurationError;
        return run(args);
      });

    ipcMain.handle(
      IPC_CHANNELS.startup,
      (event, ...args: unknown[]): StartupInfo => {
        authorize(event, args, 0);
        return {
          version: app.getVersion(),
          environment: config.ok ? config.data.environment : "development",
          config: config.ok
            ? { ok: true, data: { apiBaseUrl: config.data.apiBaseUrl } }
            : config,
        };
      },
    );

    // Concurrent health requests share one in-flight probe.
    let pending: Promise<Result<HealthResponse>> | null = null;
    fixed(IPC_CHANNELS.health, 0, () => {
      if (!pending)
        pending = checkHealth(client!).finally(() => {
          pending = null;
        });
      return pending;
    });

    // Identity: fixed channels, validated argument shapes, no token in results.
    fixed(IPC_CHANNELS.identityState, 0, () => identity.getState());
    fixed(IPC_CHANNELS.identityBootstrapStatus, 0, () =>
      identity.bootstrapStatus(),
    );
    fixed(IPC_CHANNELS.identityRefresh, 0, () => identity.refresh());
    fixed(IPC_CHANNELS.identitySignOut, 0, () => identity.signOut());
    fixed(IPC_CHANNELS.identitySignIn, 1, (args) => {
      const input = parseSignInInput(args[0]);
      return input.ok ? identity.signIn(input.data) : input;
    });
    fixed(IPC_CHANNELS.identityCreateCompany, 1, (args) => {
      const input = parseCreateCompanyInput(args[0]);
      return input.ok ? identity.createCompany(input.data) : input;
    });
    fixed(IPC_CHANNELS.identityAcceptInvitation, 1, (args) => {
      const input = parseAcceptInvitationInput(args[0]);
      return input.ok ? identity.acceptInvitation(input.data) : input;
    });
    fixed(IPC_CHANNELS.identitySelectOrganization, 1, (args) => {
      const input = parseOrganizationId(args[0]);
      return input.ok ? identity.selectOrganization(input.data) : input;
    });

    // Master data: one fixed channel per operation, validated argument
    // shapes, organization injected from identity state, ApiError results.
    const operation = <I, O>(
      channel: string,
      parse: (value: unknown) => Result<I>,
      run: (input: I) => Promise<O>,
    ) =>
      fixed(channel, 1, async (args): Promise<Result<O>> => {
        const input = parse(args[0]);
        if (!input.ok) return input;
        try {
          return { ok: true, data: await run(input.data) };
        } catch (error) {
          if (error instanceof ApiClientError)
            return { ok: false, error: error.error };
          return {
            ok: false,
            error: {
              code: "DESKTOP_REQUEST_FAILED",
              message: "The desktop could not complete the request.",
              status: null,
              kind: "malformed",
              isNetworkError: false,
            },
          };
        }
      });
    const md = () => masterData!;
    operation(IPC_CHANNELS.customersList, parseListQuery, (q) =>
      md().customers.list(q),
    );
    operation(IPC_CHANNELS.customersGet, parseId, (id) =>
      md().customers.get(id),
    );
    operation(IPC_CHANNELS.customersCreate, parseCustomerCreate, (i) =>
      md().customers.create(i),
    );
    operation(IPC_CHANNELS.customersUpdate, parseCustomerUpdate, (i) =>
      md().customers.update(i.id, i.changes),
    );
    operation(IPC_CHANNELS.suppliersList, parseListQuery, (q) =>
      md().suppliers.list(q),
    );
    operation(IPC_CHANNELS.suppliersGet, parseId, (id) =>
      md().suppliers.get(id),
    );
    operation(IPC_CHANNELS.suppliersCreate, parseSupplierCreate, (i) =>
      md().suppliers.create(i),
    );
    operation(IPC_CHANNELS.suppliersUpdate, parseSupplierUpdate, (i) =>
      md().suppliers.update(i.id, i.changes),
    );
    operation(IPC_CHANNELS.productsServicesList, parseProductServiceList, (q) =>
      md().productServices.list(q),
    );
    operation(IPC_CHANNELS.productsServicesGet, parseId, (id) =>
      md().productServices.get(id),
    );
    operation(
      IPC_CHANNELS.productsServicesCreate,
      parseProductServiceCreate,
      (i) => md().productServices.create(i),
    );
    operation(
      IPC_CHANNELS.productsServicesUpdate,
      parseProductServiceUpdate,
      (i) => md().productServices.update(i.id, i.changes),
    );
    operation(IPC_CHANNELS.productsServicesDelete, parseId, (id) =>
      md().productServices.delete(id),
    );
    operation(
      IPC_CHANNELS.productsServicesImport,
      parseProductServiceImport,
      (rows) => md().productServices.import(rows),
    );
    // Paths and file bytes remain in main. Both channels have zero arguments,
    // so the renderer cannot ask Electron to read or write an arbitrary path.
    fixed(IPC_CHANNELS.productsServicesChooseImportFile, 0, () =>
      chooseProductServiceImportFile(),
    );
    fixed(IPC_CHANNELS.productsServicesSaveImportTemplate, 0, () =>
      saveProductServiceImportTemplate(),
    );
    operation(IPC_CHANNELS.accountsList, parseAccountListQuery, (q) =>
      md().accounts.list(q),
    );
    operation(IPC_CHANNELS.accountsGet, parseId, (id) => md().accounts.get(id));
    operation(IPC_CHANNELS.accountsCreate, parseAccountCreate, (i) =>
      md().accounts.create(i),
    );
    operation(IPC_CHANNELS.accountsUpdate, parseAccountUpdate, (i) =>
      md().accounts.update(i.id, i.changes),
    );
    // The control accounts a company must choose before it can post a document.
    fixed(IPC_CHANNELS.accountingSettingsGet, 0, async () => {
      try {
        return { ok: true as const, data: await md().accountingSettings.get() };
      } catch (error) {
        if (error instanceof ApiClientError)
          return { ok: false as const, error: error.error };
        throw error;
      }
    });
    operation(
      IPC_CHANNELS.accountingSettingsSave,
      parseAccountingSettings,
      (i) => md().accountingSettings.save(i),
    );
    // The company as its customers see it, and who may work in it. Reads take no
    // argument; the organization is injected here, never supplied by the renderer.
    for (const [channel, read] of [
      [IPC_CHANNELS.companyGet, () => md().company.get()],
      [IPC_CHANNELS.accessMembers, () => md().access.members()],
      [IPC_CHANNELS.accessRoles, () => md().access.roles()],
      [IPC_CHANNELS.accessInvitations, () => md().access.invitations()],
    ] as const)
      fixed(channel, 0, async () => {
        try {
          return { ok: true as const, data: await read() };
        } catch (error) {
          if (error instanceof ApiClientError)
            return { ok: false as const, error: error.error };
          throw error;
        }
      });
    operation(IPC_CHANNELS.companySave, parseCompanySave, (i) =>
      md().company.save(i),
    );
    operation(IPC_CHANNELS.accessUpdateMember, parseMemberUpdate, (i) =>
      md().access.updateMember(i),
    );
    operation(IPC_CHANNELS.accessInvite, parseInvitation, (i) =>
      md().access.invite(i),
    );
    operation(IPC_CHANNELS.accessRevokeInvitation, parseId, (id) =>
      md().access.revokeInvitation(id),
    );
    fixed(IPC_CHANNELS.accessCopyInvitationToken, 1, (args) => {
      const parsed = parseInvitationToken(args[0]);
      if (!parsed.ok) return parsed;
      clipboard.writeText(parsed.data);
      return { ok: true as const, data: { copied: true as const } };
    });
    const ct = () => controls!;
    fixed(IPC_CHANNELS.branchesList, 0, async () => {
      try {
        return { ok: true as const, data: await ct().branches.list() };
      } catch (error) {
        if (error instanceof ApiClientError)
          return { ok: false as const, error: error.error };
        throw error;
      }
    });
    operation(IPC_CHANNELS.branchesCreate, parseBranchInput, (i) =>
      ct().branches.create(i),
    );
    operation(IPC_CHANNELS.branchesUpdate, parseBranchUpdate, (i) =>
      ct().branches.update(i),
    );
    operation(IPC_CHANNELS.auditList, parseAuditQuery, (q) =>
      ct().audit.list(q),
    );
    operation(IPC_CHANNELS.auditGet, parseId, (id) => ct().audit.get(id));
    fixed(IPC_CHANNELS.approvalRulesList, 0, async () => {
      try {
        return { ok: true as const, data: await ct().approvalRules.list() };
      } catch (error) {
        if (error instanceof ApiClientError)
          return { ok: false as const, error: error.error };
        throw error;
      }
    });
    operation(IPC_CHANNELS.approvalRulesCreate, parseApprovalRule, (i) =>
      ct().approvalRules.create(i),
    );
    operation(IPC_CHANNELS.approvalRulesUpdate, parseApprovalRuleUpdate, (i) =>
      ct().approvalRules.update(i),
    );
    fixed(IPC_CHANNELS.approvalsList, 0, async () => {
      try {
        return { ok: true as const, data: await ct().approvals.list() };
      } catch (error) {
        if (error instanceof ApiClientError)
          return { ok: false as const, error: error.error };
        throw error;
      }
    });
    operation(IPC_CHANNELS.approvalsSubmit, parseApprovalSubmit, (i) =>
      ct().approvals.submit(i.kind, i.id),
    );
    operation(IPC_CHANNELS.approvalsApprove, parseDecision, (i) =>
      ct().approvals.approve(i.id, i.reason),
    );
    operation(IPC_CHANNELS.approvalsReject, parseDecision, (i) =>
      ct().approvals.reject(i.id, i.reason ?? ""),
    );

    // ---- Bank reconciliation -------------------------------------------
    // Statements are the bank's evidence; matching never creates entries.
    const rc = () => reconciliation!;
    operation(IPC_CHANNELS.reconciliationStatements, parseId, (id) =>
      rc().statements(id),
    );
    operation(IPC_CHANNELS.reconciliationStatement, parseId, (id) =>
      rc().statement(id),
    );
    operation(
      IPC_CHANNELS.reconciliationImportStatement,
      parseStatementImport,
      (i) => rc().importStatement(i),
    );
    operation(IPC_CHANNELS.reconciliationList, parseId, (id) => rc().list(id));
    operation(IPC_CHANNELS.reconciliationStart, parseStartReconciliation, (i) =>
      rc().start(i),
    );
    operation(IPC_CHANNELS.reconciliationGet, parseId, (id) => rc().get(id));
    operation(IPC_CHANNELS.reconciliationCandidates, parseCandidates, (i) =>
      rc().candidates(i),
    );
    operation(IPC_CHANNELS.reconciliationMatch, parseMatch, (i) =>
      rc().match(i),
    );
    operation(IPC_CHANNELS.reconciliationUnmatch, parseUnmatch, (i) =>
      rc().unmatch(i),
    );
    operation(IPC_CHANNELS.reconciliationAutoMatch, parseId, (id) =>
      rc().autoMatch(id),
    );
    operation(IPC_CHANNELS.reconciliationComplete, parseId, (id) =>
      rc().complete(id),
    );

    // ---- Customer-facing documents ------------------------------------
    // The renderer names a record; main fetches the authoritative document from
    // the accounting service and renders the one template it owns. No markup,
    // path or byte array is ever accepted from the renderer, and printing,
    // saving and emailing all use that same rendered document.
    const docs = () => documents!;
    const loadDocument = async (ref: DocumentRef) => {
      const result = await docs().get(ref);
      return result;
    };
    operation(IPC_CHANNELS.customerDocumentGet, parseDocumentRef, (ref) =>
      loadDocument(ref),
    );

    operation(
      IPC_CHANNELS.customerDocumentPrint,
      parseDocumentRef,
      async (ref) => {
        const document = await loadDocument(ref);
        const printed = await printDocument(document);
        return { printed };
      },
    );

    operation(
      IPC_CHANNELS.customerDocumentSave,
      parseDocumentRef,
      async (ref) => {
        const document = await loadDocument(ref);
        const pdf = await renderPdf(document);
        // The user chooses where it goes; the renderer never sees or supplies a
        // path, and nothing is written without that choice.
        const chosen = await dialog.showSaveDialog({
          title: "Save document",
          defaultPath: document.fileName,
          filters: [{ name: "PDF document", extensions: ["pdf"] }],
        });
        if (chosen.canceled || !chosen.filePath)
          return { saved: false, fileName: document.fileName };
        await writeFile(chosen.filePath, pdf);
        return { saved: true, fileName: document.fileName };
      },
    );

    operation(
      IPC_CHANNELS.customerDocumentSend,
      parseSendDocument,
      async (input) => {
        const document = await loadDocument(input.document);
        // The same bytes the user would have downloaded: one renderer, one
        // document, whichever way it reaches the customer.
        const pdf = await renderPdf(document);
        return docs().send(input.document, {
          to: input.to,
          subject: input.subject,
          body: input.message,
          pdfBase64: pdf.toString("base64"),
        });
      },
    );
    operation(IPC_CHANNELS.bankAccountsList, parseBankAccountListQuery, (q) =>
      md().bankAccounts.list(q),
    );
    operation(IPC_CHANNELS.bankAccountsGet, parseId, (id) =>
      md().bankAccounts.get(id),
    );
    operation(IPC_CHANNELS.bankAccountsCreate, parseBankAccountCreate, (i) =>
      md().bankAccounts.create(i),
    );
    operation(IPC_CHANNELS.periodsList, parsePeriodListQuery, (q) =>
      md().periods.list(q),
    );
    operation(IPC_CHANNELS.periodsGet, parseId, (id) => md().periods.get(id));
    operation(IPC_CHANNELS.periodsCreate, parsePeriodCreate, (i) =>
      md().periods.create(i),
    );

    // Books, ledgers and reports: same fixed-channel contract as master data.
    const lg = () => books!;
    operation(IPC_CHANNELS.journalsList, parseJournalListQuery, (q) =>
      lg().journals.list(q),
    );
    operation(IPC_CHANNELS.journalsGet, parseLedgerId, (id) =>
      lg().journals.get(id),
    );
    operation(IPC_CHANNELS.journalsCreateBatch, parseVoucherBatch, (rows) =>
      lg().journals.createBatch(rows),
    );
    operation(IPC_CHANNELS.journalsPostBatch, parseIdList, (ids) =>
      lg().journals.postBatch(ids),
    );
    operation(IPC_CHANNELS.journalsVoid, parseLedgerId, (id) =>
      lg().journals.voidDraft(id),
    );
    operation(IPC_CHANNELS.journalsReverse, parseJournalReverse, (i) =>
      lg().journals.reverse(i),
    );
    operation(IPC_CHANNELS.documentsList, parseTradeList, (i) =>
      lg().documents.list(i.kind, i.query),
    );
    operation(IPC_CHANNELS.documentsGet, parseTradeRef, (i) =>
      lg().documents.get(i.kind, i.id),
    );
    operation(IPC_CHANNELS.documentsCreateBatch, parseTradeBatch, (i) =>
      lg().documents.createBatch(i.kind, i.documents),
    );
    operation(IPC_CHANNELS.documentsPostBatch, parseTradeIds, (i) =>
      lg().documents.postBatch(i.kind, i.ids),
    );
    operation(IPC_CHANNELS.documentsVoid, parseTradeRef, (i) =>
      lg().documents.voidDraft(i.kind, i.id),
    );
    operation(IPC_CHANNELS.documentsOpen, parseOpenDocuments, (i) =>
      lg().documents.open(i.kind, i.partyId, i.branchId),
    );
    operation(IPC_CHANNELS.documentsTaxOptions, parseTaxOptionsQuery, (i) =>
      lg().documents.taxOptions(i.kind, i.onDate),
    );
    operation(IPC_CHANNELS.paymentsList, parsePaymentList, (q) =>
      lg().payments.list(q),
    );
    operation(IPC_CHANNELS.paymentsRecord, parsePaymentInput, (i) =>
      lg().payments.record(i),
    );
    operation(IPC_CHANNELS.expensesList, parseExpenseList, (q) =>
      lg().expenses.list(q),
    );
    operation(IPC_CHANNELS.expensesRecord, parseExpenseInput, (i) =>
      lg().expenses.record(i),
    );
    operation(IPC_CHANNELS.reportsRun, parseReportRequest, (r) =>
      lg().report(r),
    );

    // Payroll: people and pay setup in, calculated figures out. Every amount
    // on a run comes from the API's payroll engine.
    const pr = () => people!;
    operation(IPC_CHANNELS.payrollEmployeesList, parseEmployeeListQuery, (q) =>
      pr().employees.list(q),
    );
    operation(IPC_CHANNELS.payrollEmployeesCreate, parseEmployeeCreate, (i) =>
      pr().employees.create(i),
    );
    operation(IPC_CHANNELS.payrollEmployeesUpdate, parseEmployeeUpdate, (i) =>
      pr().employees.update(i.id, i.changes),
    );
    operation(
      IPC_CHANNELS.payrollComponentsList,
      parseComponentListQuery,
      (q) => pr().components.list(q),
    );
    operation(IPC_CHANNELS.payrollComponentsCreate, parseComponentCreate, (i) =>
      pr().components.create(i),
    );
    operation(
      IPC_CHANNELS.payrollAssignmentsList,
      parseAssignmentListQuery,
      (q) => pr().assignments.list(q),
    );
    operation(
      IPC_CHANNELS.payrollAssignmentsCreate,
      parseAssignmentCreate,
      (i) => pr().assignments.create(i),
    );
    operation(IPC_CHANNELS.payrollAssignmentsEnd, parseAssignmentEnd, (i) =>
      pr().assignments.end(i.id, i.effectiveTo),
    );
    operation(IPC_CHANNELS.payrollRunsList, parseRunListQuery, (q) =>
      pr().runs.list(q),
    );
    operation(IPC_CHANNELS.payrollRunsGet, parsePayrollId, (id) =>
      pr().runs.get(id),
    );
    operation(IPC_CHANNELS.payrollRunsCreate, parseRunCreate, (i) =>
      pr().runs.create(i),
    );
    operation(IPC_CHANNELS.payrollRunsCalculate, parsePayrollId, (id) =>
      pr().runs.calculate(id),
    );
    operation(IPC_CHANNELS.payrollRunsApprove, parseRunApprove, (i) =>
      pr().runs.approve(i.id, i.reason),
    );
    operation(IPC_CHANNELS.payrollRunsPost, parseRunPost, (i) =>
      pr().runs.post(i.id, i.postingDate),
    );
    operation(IPC_CHANNELS.payrollRunsPayslip, parsePayslipRef, (i) =>
      pr().runs.payslip(i.runId, i.employeeId),
    );

    createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  })
  .catch(() => {
    console.error("Desktop startup failed.");
    app.quit();
  });

app.on("before-quit", () => liveUpdates?.stop());

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
