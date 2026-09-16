import type { ReactNode } from "react";
import type { AgeingData, ProfitLossData, TrialBalanceData } from "../../shared/ledger.types";
import { useIdentity } from "../app/identity";
import { moduleRoute, navigate, recordRoute } from "../app/router";
import { useWorkingPeriod } from "../app/working-period";
import { StatusBadge } from "../components/StatusBadge";
import { DataTable } from "../ui/DataTable";
import { BooksPage, EntryStatus, Money, Section } from "../books/components";
import { entryLabel } from "../books/JournalWorkspace";
import { money, shortDate, sourceLabel, sum } from "../books/format";
import { useDesktop, useOrgKey, useQuery, useReport } from "../books/hooks";

function Tile({ label, href, children, detail }: { label: string; href: string; children: ReactNode; detail?: ReactNode }) {
  return (
    <a className="tile" href={href}>
      <span className="tile__label">{label}</span>
      <span className="tile__value">{children}</span>
      {detail ? <span className="tile__detail">{detail}</span> : null}
    </a>
  );
}

const loadingValue = <span className="tile__pending">…</span>;

/** Live company position for the working period. Every figure opens the screen it comes from. */
export function Dashboard() {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  const { can } = useIdentity();
  const period = useWorkingPeriod();
  const reports = can("reports.view");

  const tb = useReport<TrialBalanceData>(reports ? { report: "trial-balance", asOfDate: period.toDate } : null);
  const pl = useReport<ProfitLossData>(reports ? { report: "profit-loss", fromDate: period.fromDate, toDate: period.toDate } : null);
  const ar = useReport<AgeingData>(reports ? { report: "receivables-ageing", asOfDate: period.toDate } : null);
  const ap = useReport<AgeingData>(reports ? { report: "payables-ageing", asOfDate: period.toDate } : null);
  const banks = useQuery(desktop && can("bank_accounts.view") ? () => desktop.bankAccounts.list({ limit: 200, isActive: true }) : null, `${orgKey}:dash:banks`);
  const draftInvoices = useQuery(desktop && can("invoices.view") ? () => desktop.ledger.documents.list({ kind: "invoice", query: { status: "draft", limit: 200 } }) : null, `${orgKey}:dash:di`);
  const draftBills = useQuery(desktop && can("bills.view") ? () => desktop.ledger.documents.list({ kind: "bill", query: { status: "draft", limit: 200 } }) : null, `${orgKey}:dash:db`);
  const draftJournals = useQuery(desktop && can("journals.view") ? () => desktop.ledger.journals.list({ status: "draft", sourceType: "manual_journal", limit: 200 }) : null, `${orgKey}:dash:dj`);
  const recent = useQuery(desktop && can("journals.view") ? () => desktop.ledger.journals.list({ status: "posted", limit: 10 }) : null, `${orgKey}:dash:recent`);

  const bankLedgers = new Set((banks.data?.items ?? []).map((b) => b.ledgerAccountId));
  const cash = tb.data ? sum(tb.data.data.accounts.filter((a) => bankLedgers.has(a.id)).map((a) => a.normalBalanceAmount)) : null;
  const overdue = (data: AgeingData | undefined) => (data ? sum(data.byBucket.filter((b) => b.bucket > 0).map((b) => b.amount)) : "0");
  const count = (q: { data: { items: unknown[]; hasMore: boolean } | null }) => (q.data ? `${q.data.items.length}${q.data.hasMore ? "+" : ""}` : "…");

  return (
    <BooksPage title="Dashboard">
      <p className="books-hint">Working period {shortDate(period.fromDate)} to {shortDate(period.toDate)}. Change it in the top bar.</p>
      {reports ? (
        <div className="tiles">
          <Tile label="Cash & bank" href={moduleRoute("bank-accounts")} detail={`${banks.data?.items.length ?? 0} accounts · at ${shortDate(period.toDate)}`}>
            {cash === null ? loadingValue : <Money value={cash} />}
          </Tile>
          <Tile label="Receivables" href={moduleRoute("receivables")} detail={ar.data ? <>Overdue <Money value={overdue(ar.data.data)} /></> : undefined}>
            {ar.data ? <Money value={ar.data.data.supportedOutstanding} /> : loadingValue}
          </Tile>
          <Tile label="Payables" href={moduleRoute("payables")} detail={ap.data ? <>Overdue <Money value={overdue(ap.data.data)} /></> : undefined}>
            {ap.data ? <Money value={ap.data.data.supportedOutstanding} /> : loadingValue}
          </Tile>
          <Tile label="Revenue" href={moduleRoute("profit-loss")}>{pl.data ? <Money value={pl.data.data.totals.revenue} /> : loadingValue}</Tile>
          <Tile label="Expenses" href={moduleRoute("profit-loss")}>{pl.data ? <Money value={pl.data.data.totals.expense} /> : loadingValue}</Tile>
          <Tile label={pl.data?.data.totals.netProfit.startsWith("-") ? "Net loss" : "Net profit"} href={moduleRoute("profit-loss")}>
            {pl.data ? <Money value={pl.data.data.totals.netProfit} /> : loadingValue}
          </Tile>
        </div>
      ) : null}
      <div className="dashboard-columns">
        <Section title="Needs attention">
          <table className="ledger-table" aria-label="Needs attention">
            <tbody>
              {can("invoices.view") ? <tr onClick={() => navigate(moduleRoute("sales"))} className="report-row--link"><td>Draft invoices waiting to post</td><td className="num">{count(draftInvoices)}</td></tr> : null}
              {can("bills.view") ? <tr onClick={() => navigate(moduleRoute("purchases"))} className="report-row--link"><td>Draft bills waiting to post</td><td className="num">{count(draftBills)}</td></tr> : null}
              {can("journals.view") ? <tr onClick={() => navigate(moduleRoute("journal"))} className="report-row--link"><td>Draft journals waiting to post</td><td className="num">{count(draftJournals)}</td></tr> : null}
              {reports ? (
                <tr onClick={() => navigate(moduleRoute("trial-balance"))} className="report-row--link">
                  <td>Trial balance at {shortDate(period.toDate)}</td>
                  <td className="num">
                    {tb.data ? tb.data.data.totals.isBalanced ? <StatusBadge tone="success">Balanced</StatusBadge> : <StatusBadge tone="danger">Out by {money(tb.data.data.totals.difference)}</StatusBadge> : "…"}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </Section>
        {can("journals.view") ? (
          <Section title="Recently posted">
            <DataTable
              label="Recently posted journals"
              rows={recent.data?.items ?? []}
              rowKey={(j) => j.id}
              loading={recent.status === "loading"}
              onActivate={(id) => navigate(recordRoute("journal", id))}
              columns={[
                { key: "date", header: "Date", render: (j) => shortDate(j.transactionDate), width: "8.75rem" },
                { key: "entry", header: "Entry", value: (j) => entryLabel(j.entryNumber), width: "7.5rem" },
                { key: "description", header: "Narration", value: (j) => j.description ?? "" },
                { key: "source", header: "Source", value: (j) => sourceLabel(j.sourceType), width: "6rem" },
                { key: "amount", header: "Amount", numeric: true, render: (j) => money(j.totalDebit), width: "8.5rem" },
                { key: "status", header: "Status", render: (j) => <EntryStatus status={j.status} />, width: "7.5rem" },
              ]}
            />
          </Section>
        ) : null}
      </div>
    </BooksPage>
  );
}
