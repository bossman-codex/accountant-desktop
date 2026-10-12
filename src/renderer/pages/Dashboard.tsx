import type { ReactNode } from "react";
import type {
  AgeingData,
  ProfitLossData,
  TrialBalanceData,
} from "../../shared/ledger.types";
import { useIdentity } from "../app/identity";
import { useBranches } from "../app/branches";
import { moduleRoute, newRoute, recordRoute } from "../app/router";
import { useWorkingPeriod } from "../app/working-period";
import { EmptyState } from "../components/EmptyState";
import { Icon, type IconName } from "../components/Icon";
import { ShortcutGrid } from "../components/ShortcutGrid";
import { DataTable } from "../ui/DataTable";
import { entryLabel } from "../books/JournalWorkspace";
import { money, shortDate, sourceLabel, sum } from "../books/format";
import { useDesktop, useOrgKey, useQuery, useReport } from "../books/hooks";

function Metric({
  label,
  href,
  status,
  value,
  detail,
  onRetry,
}: {
  label: string;
  href: string;
  status: "loading" | "ready" | "error";
  value?: ReactNode;
  detail?: ReactNode;
  onRetry: () => void;
}) {
  return (
    <div className="metric">
      <a className="metric__link" href={href}>
        <span className="metric__label">{label}</span>
        {status === "loading" ? (
          <>
            <span className="metric__skeleton" aria-hidden="true" />
            <span className="metric__pending">Loading…</span>
          </>
        ) : status === "error" ? (
          <span className="metric__unavailable">Unavailable</span>
        ) : (
          <>
            <span className="metric__value num">{value}</span>
            {detail ? <span className="metric__detail">{detail}</span> : null}
          </>
        )}
      </a>
      {status === "error" ? (
        <button type="button" className="metric__retry" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </div>
  );
}

function sectionId(title: string) {
  return `dashboard-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

function DashboardSection({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const id = sectionId(title);
  return (
    <section className="dashboard-section" aria-labelledby={id}>
      <div className="dashboard-section__head">
        <div>
          <h2 id={id} className="dashboard-section__title">
            {title}
          </h2>
          {subtitle ? (
            <p className="dashboard-section__subtitle">{subtitle}</p>
          ) : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

interface DashboardLink {
  label: string;
  href: string;
  icon: IconName;
  permission: string;
}

const QUICK_ACTIONS: readonly DashboardLink[] = [
  {
    label: "Create Invoice",
    href: newRoute("sales"),
    icon: "sales",
    permission: "invoices.create",
  },
  {
    label: "Record Expense",
    href: newRoute("expenses"),
    icon: "expenses",
    permission: "expenses.create",
  },
  {
    label: "Receive Payment",
    href: newRoute("receipts"),
    icon: "banking",
    permission: "payments.create",
  },
  {
    label: "Create Bill",
    href: newRoute("purchases"),
    icon: "purchases",
    permission: "bills.create",
  },
  {
    label: "Add Customer",
    href: newRoute("customers"),
    icon: "party",
    permission: "customers.manage",
  },
  {
    label: "Add Product / Service",
    href: newRoute("products-services"),
    icon: "plus",
    permission: "products_services.manage",
  },
];

const SHORTCUTS = [
  {
    id: "invoices",
    label: "Invoices",
    href: moduleRoute("sales"),
    icon: "sales",
    permission: "invoices.view",
  },
  {
    id: "customers",
    label: "Customers",
    href: moduleRoute("customers"),
    icon: "party",
    permission: "customers.view",
  },
  {
    id: "products-services",
    label: "Products & Services",
    href: moduleRoute("products-services"),
    icon: "plus",
    permission: "products_services.view",
  },
  {
    id: "expenses",
    label: "Expenses",
    href: moduleRoute("expenses"),
    icon: "expenses",
    permission: "expenses.view",
  },
  {
    id: "profit-loss",
    label: "Profit & Loss",
    href: moduleRoute("profit-loss"),
    icon: "reports",
    permission: "reports.view",
  },
  {
    id: "balance-sheet",
    label: "Balance Sheet",
    href: moduleRoute("balance-sheet"),
    icon: "reports",
    permission: "reports.view",
  },
  {
    id: "accounts",
    label: "Chart of Accounts",
    href: moduleRoute("accounts"),
    icon: "accounting",
    permission: "accounts.view",
  },
] as const;

const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
};

/** Home combines authoritative report figures with links into existing workflows. */
export function Dashboard() {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  const { can, activeMembership, snapshot } = useIdentity();
  const period = useWorkingPeriod();
  const { selectedBranchId } = useBranches();
  const reports = can("reports.view");

  const tb = useReport<TrialBalanceData>(
    reports
      ? {
          report: "trial-balance",
          asOfDate: period.toDate,
          ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
        }
      : null,
  );
  const pl = useReport<ProfitLossData>(
    reports
      ? {
          report: "profit-loss",
          fromDate: period.fromDate,
          toDate: period.toDate,
          ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
        }
      : null,
  );
  const ar = useReport<AgeingData>(
    reports
      ? {
          report: "receivables-ageing",
          asOfDate: period.toDate,
          ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
        }
      : null,
  );
  const ap = useReport<AgeingData>(
    reports
      ? {
          report: "payables-ageing",
          asOfDate: period.toDate,
          ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
        }
      : null,
  );
  const banks = useQuery(
    desktop && can("bank_accounts.view")
      ? () => desktop.bankAccounts.list({ limit: 200, isActive: true })
      : null,
    `${orgKey}:dash:banks`,
  );
  const recent = useQuery(
    desktop && can("journals.view")
      ? () =>
          desktop.ledger.journals.list({
            status: "posted",
            limit: 8,
            ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
          })
      : null,
    `${orgKey}:dash:recent:${selectedBranchId ?? "all"}`,
  );
  const approvals = useQuery(
    desktop && can("approvals.view")
      ? () => desktop.controls.approvals.list()
      : null,
    `${orgKey}:dash:approvals`,
  );

  const bankLedgers = new Set(
    (banks.data?.items ?? []).map((bank) => bank.ledgerAccountId),
  );
  const bankRows = (tb.data?.data.accounts ?? []).filter((account) =>
    bankLedgers.has(account.id),
  );
  const cash =
    tb.data && banks.data
      ? sum(bankRows.map((account) => account.normalBalanceAmount))
      : null;
  const cashStatus =
    tb.status === "error" || banks.status === "error"
      ? "error"
      : cash === null
        ? "loading"
        : "ready";
  const overdue = (data: AgeingData | undefined) =>
    data
      ? sum(
          data.byBucket
            .filter((bucket) => bucket.bucket > 0)
            .map((bucket) => bucket.amount),
        )
      : "0";
  const reportStatus = (query: { status: string }) =>
    query.status === "error"
      ? "error"
      : query.status === "loading"
        ? "loading"
        : "ready";
  const quickActions = QUICK_ACTIONS.filter((action) => can(action.permission));
  const shortcuts = SHORTCUTS.filter((shortcut) => can(shortcut.permission));
  const firstName = snapshot?.user?.firstName?.trim();

  return (
    <div className="page home">
      <div className="home__header">
        <div className="home__heading">
          <p className="home__welcome">
            {greeting()}
            {firstName ? `, ${firstName}` : ""}
          </p>
          <h1 className="home__title">Financial overview</h1>
          <p className="home__subtitle">
            Here’s how {activeMembership?.name ?? "your business"} is doing from{" "}
            {shortDate(period.fromDate)} to {shortDate(period.toDate)}.
          </p>
        </div>
      </div>

      {reports ? (
        <section
          className="financial-overview"
          aria-label="Financial overview metrics"
        >
          <div className="metrics">
            <Metric
              label="Revenue"
              href={moduleRoute("profit-loss")}
              status={reportStatus(pl)}
              value={money(pl.data?.data.totals.revenue ?? "0")}
              detail="For this working period"
              onRetry={pl.reload}
            />
            <Metric
              label="Expenses"
              href={moduleRoute("profit-loss")}
              status={reportStatus(pl)}
              value={money(pl.data?.data.totals.expense ?? "0")}
              detail="For this working period"
              onRetry={pl.reload}
            />
            <Metric
              label={
                pl.data?.data.totals.netProfit.startsWith("-")
                  ? "Net loss"
                  : "Net profit"
              }
              href={moduleRoute("profit-loss")}
              status={reportStatus(pl)}
              value={money(pl.data?.data.totals.netProfit ?? "0")}
              detail="Revenue less expenses"
              onRetry={pl.reload}
            />
            {can("bank_accounts.view") ? (
              <Metric
                label="Cash & bank"
                href={moduleRoute("bank-accounts")}
                status={cashStatus}
                value={money(cash ?? "0")}
                detail={
                  banks.data
                    ? `${banks.data.items.length} active ${banks.data.items.length === 1 ? "account" : "accounts"}`
                    : undefined
                }
                onRetry={() => {
                  tb.reload();
                  banks.reload();
                }}
              />
            ) : null}
            <Metric
              label="Receivables"
              href={moduleRoute("receivables")}
              status={reportStatus(ar)}
              value={money(ar.data?.data.supportedOutstanding ?? "0")}
              detail={
                ar.data ? `Overdue ${money(overdue(ar.data.data))}` : undefined
              }
              onRetry={ar.reload}
            />
            <Metric
              label="Payables"
              href={moduleRoute("payables")}
              status={reportStatus(ap)}
              value={money(ap.data?.data.supportedOutstanding ?? "0")}
              detail={
                ap.data ? `Overdue ${money(overdue(ap.data.data))}` : undefined
              }
              onRetry={ap.reload}
            />
          </div>
        </section>
      ) : (
        <div className="home__notice">
          Financial summaries are available to memberships with report access.
        </div>
      )}

      {can("approvals.view") &&
      (approvals.status === "loading" ||
        approvals.status === "error" ||
        (approvals.data?.items.length ?? 0) > 0) ? (
        <DashboardSection
          title="Needs your attention"
          subtitle="Transactions awaiting an independent decision."
          action={
            <a
              className="dashboard-section__action"
              href={moduleRoute("approvals")}
            >
              Review approvals <span aria-hidden="true">→</span>
            </a>
          }
        >
          {approvals.status === "loading" ? (
            <p className="dashboard-section__empty">Loading approvals…</p>
          ) : approvals.status === "error" ? (
            <p className="dashboard-section__empty">
              Approvals are unavailable.
            </p>
          ) : (
            <p className="dashboard-section__empty">
              {approvals.data?.items.length ?? 0} transaction
              {(approvals.data?.items.length ?? 0) === 1 ? "" : "s"} awaiting
              approval.
            </p>
          )}
        </DashboardSection>
      ) : null}

      <DashboardSection
        title="Quick Actions"
        subtitle="Start common work without leaving Home."
      >
        {quickActions.length ? (
          <div className="quick-actions">
            {quickActions.map((action) => (
              <a key={action.label} className="quick-action" href={action.href}>
                <Icon name={action.icon} />
                <span>{action.label}</span>
              </a>
            ))}
          </div>
        ) : (
          <p className="dashboard-section__empty">
            Your membership does not include creating transactions or records.
          </p>
        )}
      </DashboardSection>

      <DashboardSection
        title="Recent Activity"
        subtitle="The latest entries posted to the ledger."
      >
        {can("journals.view") ? (
          <DataTable
            className="home-table"
            label="Recent activity"
            rows={recent.data?.items ?? []}
            rowKey={(entry) => entry.id}
            loading={recent.status === "loading"}
            onActivate={(id) => {
              window.location.hash = recordRoute("journal", id);
            }}
            emptyState={
              <EmptyState
                title="Nothing posted yet"
                text="Activity appears here when transactions reach the ledger."
                size="compact"
                className="border-0 py-6"
              />
            }
            columns={[
              {
                key: "reference",
                header: "Reference",
                value: (entry) =>
                  entry.reference ?? entryLabel(entry.entryNumber),
                width: "9rem",
              },
              {
                key: "description",
                header: "Description",
                value: (entry) => entry.description ?? "",
              },
              {
                key: "type",
                header: "Type",
                value: (entry) => sourceLabel(entry.sourceType),
                width: "9rem",
              },
              {
                key: "amount",
                header: "Amount",
                numeric: true,
                render: (entry) => money(entry.totalDebit),
                width: "10rem",
              },
              {
                key: "date",
                header: "Date",
                render: (entry) => shortDate(entry.transactionDate),
                width: "8rem",
              },
            ]}
          />
        ) : (
          <p className="dashboard-section__empty">
            Your membership does not include ledger activity.
          </p>
        )}
      </DashboardSection>

      <DashboardSection
        title="Useful Shortcuts"
        action={
          <a
            className="dashboard-section__action"
            href={moduleRoute("shortcuts")}
          >
            All shortcuts <span aria-hidden="true">→</span>
          </a>
        }
      >
        <ShortcutGrid label="Useful shortcuts" items={shortcuts} />
      </DashboardSection>
    </div>
  );
}
