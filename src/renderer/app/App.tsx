import { Fragment, useMemo, useState, type ReactNode } from "react";
import { getBridge } from "./bridge";
import { describeConnection, useApiConnection, type ConnectionState } from "./connection";
import { IdentityProvider, useIdentity } from "./identity";
import { useHashRoute, type Route } from "./router";
import { useStartupInfo, type StartupState } from "./startup";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { InlineNotice } from "../components/InlineNotice";
import { AppShell } from "../layout/AppShell";
import { Sidebar } from "../layout/Sidebar";
import { TopBar } from "../layout/TopBar";
import { LabPage } from "../lab/LabPage";
import { Dashboard } from "../pages/Dashboard";
import { ToastProvider } from "../ui/Toasts";
import { WorkingPeriodProvider } from "./working-period";
import { JournalWorkspace } from "../books/JournalWorkspace";
import { PURCHASES, SALES, TradeWorkspace } from "../books/TradeWorkspace";
import { PayrollWorkspace } from "../payroll/PayrollWorkspace";
import { PayrollRunWorkspace } from "../payroll/PayrollRun";
import { ExpensesWorkspace, PaymentsWorkspace } from "../books/CashWorkspaces";
import {
  AgeingReport,
  BalanceSheetReport,
  GeneralLedgerReport,
  ProfitLossReport,
  TaxLiabilitiesReport,
  TrialBalanceReport,
} from "../reports/Reports";
import { AccountsWorkspace } from "../pages/AccountsWorkspace";
import { BankAccountsWorkspace } from "../pages/BankAccountsWorkspace";
import { CustomersWorkspace, SuppliersWorkspace } from "../pages/parties";
import { PeriodsWorkspace } from "../pages/PeriodsWorkspace";
import { CompanyWorkspace } from "../pages/CompanyWorkspace";
import { UsersAccessWorkspace } from "../pages/UsersAccessWorkspace";
import { ProductsServicesWorkspace } from "../pages/ProductsServicesWorkspace";
import { IdentityScreen } from "../pages/identity/IdentityScreen";
import { NoCompanyAccess, StartupScreen, UnavailableScreen } from "../pages/identity/StatusScreens";
import type { DesktopBridge } from "../../shared/ipc.types";

export function App() {
  const bridge = useMemo(getBridge, []);
  return (
    <IdentityProvider identity={bridge?.identity ?? null}>
      <Root bridge={bridge} />
    </IdentityProvider>
  );
}

/**
 * Organization-scoped boundary for future modules: everything rendered inside
 * is remounted when the active organization changes, so no component state
 * from one company can survive into another.
 */
export function OrganizationScope({
  organizationId,
  children,
}: {
  organizationId: string | null;
  children: ReactNode;
}) {
  return <Fragment key={organizationId ?? "none"}>{children}</Fragment>;
}

function Root({ bridge }: { bridge: DesktopBridge | null }) {
  const startup = useStartupInfo(bridge);
  const connection = useApiConnection(bridge);
  const identity = useIdentity();
  const development = startup.environment === "development";
  const route = useHashRoute(development);
  const [retrying, setRetrying] = useState(false);
  const snapshot = identity.snapshot;

  if (identity.bridgeMissing)
    return (
      <UnavailableScreen
        reason="The desktop connection service is unavailable. Restart the application."
        startup={startup}
        retrying
        onRetry={() => undefined}
      />
    );

  // Deterministic startup: nothing of the authenticated shell renders until
  // the main process has validated (or rejected) any stored session.
  if (!snapshot || snapshot.status === "checking") return <StartupScreen />;

  if (snapshot.status === "unavailable")
    return (
      <UnavailableScreen
        reason={snapshot.unavailableReason}
        startup={startup}
        retrying={retrying}
        onRetry={() => {
          setRetrying(true);
          void identity.refresh().finally(() => setRetrying(false));
        }}
      />
    );

  if (snapshot.status === "unauthenticated")
    return <IdentityScreen startup={startup} connection={connection.state.status} />;

  // The shell (rail, bar, working period) is persistent; only the workspace is
  // scoped to the company, so switching companies cannot carry one company's
  // records into another — and cannot rewrite the navigation either.
  return (
    <WorkingPeriodProvider>
      <ToastProvider>
        <AppShell
          topBar={<TopBar connection={connection.state.status} startup={startup} />}
          sidebar={<Sidebar activeRoute={route.id} development={development} can={identity.can} environment={startup.environment} version={startup.version} />}
        >
          <ConnectionNotice connection={connection.state} onRetry={() => void connection.check()} />
          <AuthenticatedNotice />
          <OrganizationScope organizationId={snapshot.activeOrganizationId}>
            {!identity.activeMembership ? <NoCompanyAccess /> : <Workspace route={route} />}
          </OrganizationScope>
        </AppShell>
      </ToastProvider>
    </WorkingPeriodProvider>
  );
}

/** Routes the workspace; every destination requires its view permission. */
function Workspace({ route }: { route: Route }) {
  const { can } = useIdentity();
  const guard = (permission: string, page: ReactNode) =>
    can(permission) ? (
      page
    ) : (
      <div className="page">
        <div className="page-body">
          <EmptyState title="Not available for your role" text="Your membership in this company does not include viewing this area." size="compact" />
        </div>
      </div>
    );
  const id = route.recordId;
  switch (route.id) {
    case "lab":
      return <LabPage />;
    case "journal":
      return guard("journals.view", <JournalWorkspace recordId={id} />);
    case "sales":
      return guard("invoices.view", <TradeWorkspace key="sales" config={SALES} recordId={id} />);
    case "purchases":
      return guard("bills.view", <TradeWorkspace key="purchases" config={PURCHASES} recordId={id} />);
    // Customer receipts and supplier payments are one workspace with two
    // destinations; "banking" is kept for links made before they were split.
    case "receipts":
    case "banking":
      return guard("payments.view", <PaymentsWorkspace key="receipts" kind="customer_receipt" />);
    case "payments":
      return guard("payments.view", <PaymentsWorkspace key="payments" kind="supplier_payment" />);
    case "expenses":
      return guard("expenses.view", <ExpensesWorkspace />);
    case "payroll":
      return guard("payroll.view", id ? <PayrollRunWorkspace key={id} runId={id} /> : <PayrollWorkspace />);
    case "accounts":
      return guard("accounts.view", <AccountsWorkspace recordId={id} />);
    case "ledger":
      return guard("reports.view", <GeneralLedgerReport key={id ?? "none"} accountId={id} />);
    case "customers":
      return guard("customers.view", <CustomersWorkspace recordId={id} />);
    case "suppliers":
      return guard("suppliers.view", <SuppliersWorkspace recordId={id} />);
    case "products-services":
      return guard("products_services.view", <ProductsServicesWorkspace recordId={id} />);
    case "bank-accounts":
      return guard("bank_accounts.view", <BankAccountsWorkspace recordId={id} />);
    case "trial-balance":
      return guard("reports.view", <TrialBalanceReport />);
    case "profit-loss":
      return guard("reports.view", <ProfitLossReport />);
    case "balance-sheet":
      return guard("reports.view", <BalanceSheetReport />);
    case "receivables":
      return guard("reports.view", <AgeingReport key="receivables" kind="receivables" />);
    case "payables":
      return guard("reports.view", <AgeingReport key="payables" kind="payables" />);
    case "tax-liabilities":
      return guard("tax.view", <TaxLiabilitiesReport />);
    case "periods":
      return guard("periods.view", <PeriodsWorkspace recordId={id} />);
    case "company":
      return guard("organization.view", <CompanyWorkspace />);
    case "users-access":
      return guard("organization.manage_members", <UsersAccessWorkspace />);
    default:
      return <Dashboard />;
  }
}

/** Shown only when the accounting service cannot be used; the shell stays intact around it. */
function ConnectionNotice({ connection, onRetry }: { connection: ConnectionState; onRetry: () => void }) {
  if (connection.status === "connected" || connection.status === "checking") return null;
  const { label } = describeConnection(connection.status);
  return (
    <div className="workspace-notice">
      <InlineNotice
        tone={connection.status === "error" ? "danger" : "warning"}
        title={label}
        actions={<Button variant="secondary" size="sm" onClick={onRetry}>Retry</Button>}
      >
        {connection.detail}
      </InlineNotice>
    </div>
  );
}

/** Notices that matter while signed in, e.g. losing access to a company. */
function AuthenticatedNotice() {
  const { snapshot, dismissNotice } = useIdentity();
  const notice = snapshot?.notice;
  if (!notice) return null;
  return (
    <div className="workspace-notice">
      <InlineNotice
        tone={notice.kind === "organization-lost" ? "warning" : "info"}
        title={notice.message}
        actions={
          <Button variant="ghost" size="sm" onClick={dismissNotice}>
            Dismiss
          </Button>
        }
      />
    </div>
  );
}

export type { StartupState };
