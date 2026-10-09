import type { ReactNode } from "react";
import type { AgeingData, ProfitLossData, TrialBalanceData } from "../../shared/ledger.types";
import { useIdentity } from "../app/identity";
import { moduleRoute, navigate, recordRoute } from "../app/router";
import { useWorkingPeriod } from "../app/working-period";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Icon, type IconName } from "../components/Icon";
import { StatusBadge } from "../components/StatusBadge";
import { DataTable } from "../ui/DataTable";
import { EntryStatus } from "../books/components";
import { entryLabel } from "../books/JournalWorkspace";
import { isNegative, money, shortDate, sourceLabel, sum } from "../books/format";
import { useDesktop, useOrgKey, useQuery, useReport } from "../books/hooks";

/** One summary figure. Values come from the accounting service or not at all. */
function MetricCard({
  label,
  icon,
  href,
  status,
  value,
  detail,
  onRetry,
}: {
  label: string;
  icon: IconName;
  href: string;
  status: "loading" | "ready" | "error";
  value?: ReactNode;
  detail?: ReactNode;
  onRetry: () => void;
}) {
  return (
    <a className="metric" href={href}>
      <span className="metric__head">
        <span className="metric__label">{label}</span>
        <span className="metric__icon" aria-hidden="true">
          <Icon name={icon} />
        </span>
      </span>
      {status === "loading" ? (
        <>
          <span className="metric__skeleton" aria-hidden="true" />
          <span className="metric__pending">Loading…</span>
        </>
      ) : status === "error" ? (
        <>
          <span className="metric__unavailable">Unavailable</span>
          <span className="metric__detail">
            <Button
              variant="ghost"
              size="sm"
              onClick={(event) => {
                event.preventDefault();
                onRetry();
              }}
            >
              Try again
            </Button>
          </span>
        </>
      ) : (
        <>
          <span className="metric__value num">{value}</span>
          {detail ? <span className="metric__detail">{detail}</span> : null}
        </>
      )}
    </a>
  );
}

/** A titled surface on the overview. */
function Card({
  title,
  subtitle,
  action,
  children,
  className,
}: {
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={["card", className].filter(Boolean).join(" ")} aria-label={title}>
      <div className="card__head">
        <div className="card__heading">
          <h2 className="card__title">{title}</h2>
          {subtitle ? <p className="card__subtitle">{subtitle}</p> : null}
        </div>
        {action ? <div className="card__action">{action}</div> : null}
      </div>
      <div className="card__body">{children}</div>
    </section>
  );
}

/** Label / value row used by the smaller overview cards. */
function Row({ label, value, onOpen }: { label: ReactNode; value: ReactNode; onOpen?: () => void }) {
  const content = (
    <>
      <span className="stat-row__label">{label}</span>
      <span className="stat-row__value num">{value}</span>
    </>
  );
  return onOpen ? (
    <button type="button" className="stat-row stat-row--action" onClick={onOpen}>
      {content}
    </button>
  ) : (
    <div className="stat-row">{content}</div>
  );
}

const countText = (query: { status: string; data: { items: unknown[]; hasMore: boolean } | null }) =>
  query.status === "loading" ? "…" : query.data ? `${query.data.items.length}${query.data.hasMore ? "+" : ""}` : "—";

/**
 * Home: the company's live position for the working period. Every figure is
 * produced by the accounting service and opens the screen it comes from;
 * nothing on this page is calculated for display beyond adding up figures the
 * service already returned.
 */
export function Dashboard() {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  const { can, activeMembership } = useIdentity();
  const period = useWorkingPeriod();
  const reports = can("reports.view");

  const tb = useReport<TrialBalanceData>(reports ? { report: "trial-balance", asOfDate: period.toDate } : null);
  const pl = useReport<ProfitLossData>(reports ? { report: "profit-loss", fromDate: period.fromDate, toDate: period.toDate } : null);
  const ar = useReport<AgeingData>(reports ? { report: "receivables-ageing", asOfDate: period.toDate } : null);
  const ap = useReport<AgeingData>(reports ? { report: "payables-ageing", asOfDate: period.toDate } : null);
  const banks = useQuery(
    desktop && can("bank_accounts.view") ? () => desktop.bankAccounts.list({ limit: 200, isActive: true }) : null,
    `${orgKey}:dash:banks`,
  );
  const draftInvoices = useQuery(
    desktop && can("invoices.view") ? () => desktop.ledger.documents.list({ kind: "invoice", query: { status: "draft", limit: 200 } }) : null,
    `${orgKey}:dash:di`,
  );
  const draftBills = useQuery(
    desktop && can("bills.view") ? () => desktop.ledger.documents.list({ kind: "bill", query: { status: "draft", limit: 200 } }) : null,
    `${orgKey}:dash:db`,
  );
  const draftJournals = useQuery(
    desktop && can("journals.view") ? () => desktop.ledger.journals.list({ status: "draft", sourceType: "manual_journal", limit: 200 }) : null,
    `${orgKey}:dash:dj`,
  );
  const recent = useQuery(
    desktop && can("journals.view") ? () => desktop.ledger.journals.list({ status: "posted", limit: 6 }) : null,
    `${orgKey}:dash:recent`,
  );

  // Cash is the balance of the ledger accounts the company's bank accounts post
  // to, taken from the trial balance the service produced.
  const bankLedgers = new Set((banks.data?.items ?? []).map((b) => b.ledgerAccountId));
  const bankRows = (tb.data?.data.accounts ?? []).filter((a) => bankLedgers.has(a.id));
  const cash = tb.data && banks.data ? sum(bankRows.map((a) => a.normalBalanceAmount)) : null;
  const cashStatus = tb.status === "error" || banks.status === "error" ? "error" : cash === null ? "loading" : "ready";
  const overdue = (data: AgeingData | undefined) => (data ? sum(data.byBucket.filter((b) => b.bucket > 0).map((b) => b.amount)) : "0");
  const reportStatus = (query: { status: string }) => (query.status === "error" ? "error" : query.status === "loading" ? "loading" : "ready");
  const netLabel = pl.data?.data.totals.netProfit.startsWith("-") ? "Net loss" : "Net profit";

  const attention = [
    can("invoices.view") ? { label: "Draft invoices to post", value: countText(draftInvoices), route: "sales" as const } : null,
    can("bills.view") ? { label: "Draft bills to post", value: countText(draftBills), route: "purchases" as const } : null,
    can("journals.view") ? { label: "Draft journals to post", value: countText(draftJournals), route: "journal" as const } : null,
  ].filter(Boolean) as Array<{ label: string; value: string; route: "sales" | "purchases" | "journal" }>;

  return (
    <div className="page home">
      <div className="home__header">
        <div className="home__heading">
          <p className="home__eyebrow">
            Company overview
            <span aria-hidden="true"> · </span>
            {shortDate(period.fromDate)} to {shortDate(period.toDate)}
          </p>
          <h1 className="home__title">Financial overview</h1>
          <p className="home__subtitle">
            Live position for {activeMembership?.name ?? "this company"}, for the working period set in the bar above.
          </p>
        </div>
        <div className="home__actions">
          {reports ? (
            <Button variant="secondary" size="sm" onClick={() => navigate(moduleRoute("trial-balance"))}>
              Trial balance
            </Button>
          ) : null}
          {can("journals.view") ? (
            <Button variant="primary" size="sm" onClick={() => navigate(moduleRoute("journal"))}>
              Open journal
            </Button>
          ) : null}
        </div>
      </div>

      {reports ? (
        <div className="metrics">
          <MetricCard
            label="Cash & bank"
            icon="banking"
            href={moduleRoute("bank-accounts")}
            status={cashStatus}
            value={money(cash ?? "0")}
            detail={
              banks.data
                ? `${banks.data.items.length} ${banks.data.items.length === 1 ? "account" : "accounts"} · at ${shortDate(period.toDate)}`
                : undefined
            }
            onRetry={() => {
              tb.reload();
              banks.reload();
            }}
          />
          <MetricCard
            label="Receivables"
            icon="party"
            href={moduleRoute("receivables")}
            status={reportStatus(ar)}
            value={money(ar.data?.data.supportedOutstanding ?? "0")}
            detail={
              ar.data ? (
                <span className={`chip${overdue(ar.data.data) !== "0" ? " chip--danger" : ""}`}>Overdue {money(overdue(ar.data.data))}</span>
              ) : undefined
            }
            onRetry={ar.reload}
          />
          <MetricCard
            label="Payables"
            icon="purchases"
            href={moduleRoute("payables")}
            status={reportStatus(ap)}
            value={money(ap.data?.data.supportedOutstanding ?? "0")}
            detail={
              ap.data ? (
                <span className={`chip${overdue(ap.data.data) !== "0" ? " chip--warning" : ""}`}>Overdue {money(overdue(ap.data.data))}</span>
              ) : undefined
            }
            onRetry={ap.reload}
          />
          <MetricCard
            label={netLabel}
            icon="reports"
            href={moduleRoute("profit-loss")}
            status={reportStatus(pl)}
            value={money(pl.data?.data.totals.netProfit ?? "0")}
            detail={
              pl.data ? (
                <span className="metric__split">
                  Revenue {money(pl.data.data.totals.revenue)} · Expenses {money(pl.data.data.totals.expense)}
                </span>
              ) : undefined
            }
            onRetry={pl.reload}
          />
        </div>
      ) : (
        <div className="panel home__notice">
          Financial summaries are produced by the reporting service. Your membership in this company does not include viewing
          reports, so this overview shows only the areas you can open.
        </div>
      )}

      <div className="home__grid">
        {can("journals.view") ? (
          <Card
            title="Recently posted"
            subtitle="The last entries to reach the ledger"
            action={
              <Button variant="ghost" size="sm" onClick={() => navigate(moduleRoute("journal"))}>
                View all
              </Button>
            }
            className="card--wide"
          >
            <DataTable
              className="home-table"
              label="Recently posted journals"
              rows={recent.data?.items ?? []}
              rowKey={(j) => j.id}
              loading={recent.status === "loading"}
              onActivate={(id) => navigate(recordRoute("journal", id))}
              emptyState={
                <EmptyState
                  title="Nothing posted yet"
                  text="Entries appear here as soon as they are posted to the ledger."
                  size="compact"
                />
              }
              columns={[
                { key: "date", header: "Date", render: (j) => shortDate(j.transactionDate), width: "8rem" },
                { key: "entry", header: "Entry", value: (j) => entryLabel(j.entryNumber), width: "7rem" },
                { key: "description", header: "Narration", value: (j) => j.description ?? "" },
                { key: "source", header: "Source", value: (j) => sourceLabel(j.sourceType), width: "7rem" },
                { key: "amount", header: "Amount", numeric: true, render: (j) => money(j.totalDebit), width: "9rem" },
                { key: "status", header: "Status", render: (j) => <EntryStatus status={j.status} />, width: "8rem" },
              ]}
            />
          </Card>
        ) : null}

        <Card title="Needs attention" subtitle="Work waiting to be posted or checked">
          {attention.length === 0 && !reports ? (
            <EmptyState title="Nothing to show" text="Your role does not include the books or reports for this company." size="compact" />
          ) : (
            <div className="stat-rows">
              {attention.map((item) => (
                <Row key={item.route} label={item.label} value={item.value} onOpen={() => navigate(moduleRoute(item.route))} />
              ))}
              {reports ? (
                <Row
                  label={`Trial balance at ${shortDate(period.toDate)}`}
                  value={
                    tb.status === "loading" ? (
                      "…"
                    ) : tb.data ? (
                      tb.data.data.totals.isBalanced ? (
                        <StatusBadge tone="success">Balanced</StatusBadge>
                      ) : (
                        <StatusBadge tone="danger">Out by {money(tb.data.data.totals.difference)}</StatusBadge>
                      )
                    ) : (
                      "—"
                    )
                  }
                  onOpen={() => navigate(moduleRoute("trial-balance"))}
                />
              ) : null}
            </div>
          )}
        </Card>

        {can("bank_accounts.view") ? (
          <Card
            title="Cash & bank accounts"
            subtitle={`Balances at ${shortDate(period.toDate)}`}
            action={
              <Button variant="ghost" size="sm" onClick={() => navigate(moduleRoute("bank-accounts"))}>
                View all
              </Button>
            }
            className="card--wide"
          >
            <DataTable
              className="home-table"
              label="Cash and bank accounts"
              rows={banks.data?.items ?? []}
              rowKey={(b) => b.id}
              loading={banks.status === "loading"}
              onActivate={(id) => navigate(recordRoute("bank-accounts", id))}
              emptyState={
                <EmptyState
                  title="No bank accounts yet"
                  text="Add the accounts this company banks with to see their balances here."
                  size="compact"
                />
              }
              columns={[
                { key: "name", header: "Account", value: (b) => b.accountName },
                { key: "bank", header: "Bank", value: (b) => b.bankName ?? "", width: "12rem" },
                { key: "number", header: "Number", value: (b) => b.accountNumberMasked ?? "", width: "9rem" },
                {
                  key: "balance",
                  header: "Balance",
                  numeric: true,
                  width: "10rem",
                  render: (b) => {
                    if (!reports) return "";
                    if (tb.status === "loading") return "…";
                    const row = bankRows.find((a) => a.id === b.ledgerAccountId);
                    return row ? money(row.normalBalanceAmount) : "—";
                  },
                },
              ]}
            />
          </Card>
        ) : null}

        {reports ? (
          <Card
            title="Period result"
            subtitle={`${shortDate(period.fromDate)} to ${shortDate(period.toDate)}`}
            action={
              <Button variant="ghost" size="sm" onClick={() => navigate(moduleRoute("profit-loss"))}>
                Profit & loss
              </Button>
            }
          >
            {pl.status === "error" ? (
              <EmptyState
                title="Profit & loss unavailable"
                text="The reporting service did not answer for this period."
                size="compact"
                action={
                  <Button variant="secondary" size="sm" onClick={pl.reload}>
                    Try again
                  </Button>
                }
              />
            ) : (
              <div className="stat-rows">
                <Row label="Revenue" value={pl.data ? money(pl.data.data.totals.revenue) : "…"} />
                <Row label="Expenses" value={pl.data ? money(pl.data.data.totals.expense) : "…"} />
                <Row
                  label={netLabel}
                  value={
                    pl.data ? (
                      <strong className={isNegative(pl.data.data.totals.netProfit) ? "stat-row__negative" : undefined}>
                        {money(pl.data.data.totals.netProfit)}
                      </strong>
                    ) : (
                      "…"
                    )
                  }
                />
              </div>
            )}
          </Card>
        ) : null}
      </div>
    </div>
  );
}
