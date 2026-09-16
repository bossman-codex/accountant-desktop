import { Fragment, useMemo, type ReactNode } from "react";
import type {
  AgeingData,
  BalanceRow,
  BalanceSheetData,
  GeneralLedgerData,
  ProfitLossData,
  StatementData,
  TaxLiabilityData,
  TrialBalanceData,
} from "../../shared/ledger.types";
import { navigate, recordRoute } from "../app/router";
import { useWorkingPeriod } from "../app/working-period";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { StatusBadge } from "../components/StatusBadge";
import { DateInput } from "../ui/DateInput";
import { EntityPicker } from "../ui/EntityPicker";
import { BooksPage, LoadOrError, Money, ReviewReasons } from "../books/components";
import { amount, money, shortDate, sourceLabel, subtract, sum } from "../books/format";
import { useReferenceData, useReport } from "../books/hooks";

const TYPE_ORDER = ["asset", "liability", "equity", "revenue", "expense"] as const;
const TYPE_TITLES: Record<string, string> = { asset: "Assets", liability: "Liabilities", equity: "Equity", revenue: "Revenue", expense: "Expenses" };

const printAction = (
  <Button variant="secondary" size="sm" onClick={() => window.print()}>
    <Icon name="print" />
    Print
  </Button>
);

/** Report parameters bound to the working period, so changing them here changes it everywhere. */
function PeriodParams({ mode }: { mode: "range" | "asOf" }) {
  const period = useWorkingPeriod();
  return (
    <div className="report-params">
      {mode === "range" ? (
        <DateInput label="From" value={period.fromDate} onChange={(fromDate) => fromDate && period.setRange({ fromDate, toDate: period.toDate })} />
      ) : null}
      <DateInput label={mode === "range" ? "To" : "As at"} value={period.toDate} onChange={(toDate) => toDate && period.setRange({ fromDate: period.fromDate, toDate })} />
    </div>
  );
}

function ReportFrame<T>({
  title,
  mode,
  query,
  noun,
  children,
  extraParams,
}: {
  title: string;
  mode: "range" | "asOf";
  query: ReturnType<typeof useReport<T>>;
  noun: string;
  children: (data: T, currency: string) => ReactNode;
  extraParams?: ReactNode;
}) {
  const period = useWorkingPeriod();
  const subtitle = mode === "range" ? `${shortDate(period.fromDate)} to ${shortDate(period.toDate)}` : `As at ${shortDate(period.toDate)}`;
  return (
    <BooksPage
      title={title}
      actions={printAction}
      params={
        <>
          <PeriodParams mode={mode} />
          {extraParams}
        </>
      }
    >
      <div className="report">
        <div className="report__heading">
          <span className="report__title">{title}</span>
          <span className="report__subtitle">{subtitle}{query.data ? ` · ${query.data.currencyCode}` : ""}</span>
        </div>
        {query.data ? <ReviewReasons reasons={query.data.reviewReasons} /> : null}
        {query.status === "ready" && query.data ? children(query.data.data, query.data.currencyCode) : <LoadOrError status={query.status} error={query.error} onRetry={query.reload} noun={noun} />}
      </div>
    </BooksPage>
  );
}

const openLedger = (accountId: string) => navigate(recordRoute("ledger", accountId));

function AccountCell({ row }: { row: Pick<BalanceRow, "id" | "code" | "name"> }) {
  return (
    <a href={recordRoute("ledger", row.id)} className="report__link">
      <span className="report__code">{row.code}</span> {row.name}
    </a>
  );
}

// ---- Trial balance -------------------------------------------------------------
export function TrialBalanceReport() {
  const period = useWorkingPeriod();
  const query = useReport<TrialBalanceData>({ report: "trial-balance", asOfDate: period.toDate });
  return (
    <ReportFrame title="Trial balance" mode="asOf" query={query} noun="trial balance">
      {(data) => (
        <table className="ledger-table report-table" aria-label="Trial balance">
          <thead><tr><th>Account</th><th className="num">Debit</th><th className="num">Credit</th></tr></thead>
          <tbody>
            {TYPE_ORDER.map((type) => {
              const rows = data.accounts.filter((a) => a.accountType === type);
              if (!rows.length) return null;
              return (
                <Fragment key={type}>
                  <tr className="report-group"><td colSpan={3}>{TYPE_TITLES[type]}</td></tr>
                  {rows.map((a) => (
                    <tr key={a.id} onDoubleClick={() => openLedger(a.id)}>
                      <td><AccountCell row={a} /></td>
                      <td className="num">{amount(a.debitBalance)}</td>
                      <td className="num">{amount(a.creditBalance)}</td>
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr><td>Total</td><td className="num"><Money value={data.totals.totalDebit} strong /></td><td className="num"><Money value={data.totals.totalCredit} strong /></td></tr>
            <tr>
              <td colSpan={3}>
                {data.totals.isBalanced ? <StatusBadge tone="success">Balanced</StatusBadge> : <StatusBadge tone="danger">Out of balance by {money(data.totals.difference)}</StatusBadge>}
              </td>
            </tr>
          </tfoot>
        </table>
      )}
    </ReportFrame>
  );
}

// ---- Profit and loss -----------------------------------------------------------
/** Amount on the account's natural side for its section (revenue in credit, expense in debit). */
const sectionAmount = (a: BalanceRow) => (a.accountType === "revenue" ? subtract(a.credits, a.debits) : subtract(a.debits, a.credits));

function Statement({ sections, totalLabel, total }: { sections: Array<{ title: string; rows: BalanceRow[]; value: (a: BalanceRow) => string; total: string }>; totalLabel: string; total: string }) {
  return (
    <table className="ledger-table report-table" aria-label={totalLabel}>
      <tbody>
        {sections.map((section) => (
          <Fragment key={section.title}>
            <tr className="report-group"><td colSpan={2}>{section.title}</td></tr>
            {section.rows.map((a) => (
              <tr key={a.id} onDoubleClick={() => openLedger(a.id)}>
                <td><AccountCell row={a} /></td>
                <td className="num">{money(section.value(a))}</td>
              </tr>
            ))}
            {!section.rows.length ? <tr><td className="report__empty" colSpan={2}>No activity</td></tr> : null}
            <tr className="report-subtotal"><td>Total {section.title.toLowerCase()}</td><td className="num"><Money value={section.total} strong /></td></tr>
          </Fragment>
        ))}
      </tbody>
      <tfoot><tr><td>{totalLabel}</td><td className="num"><Money value={total} strong /></td></tr></tfoot>
    </table>
  );
}

export function ProfitLossReport() {
  const period = useWorkingPeriod();
  const query = useReport<ProfitLossData>({ report: "profit-loss", fromDate: period.fromDate, toDate: period.toDate });
  return (
    <ReportFrame title="Profit & loss" mode="range" query={query} noun="profit and loss">
      {(data) => (
        <Statement
          totalLabel={data.totals.netProfit.startsWith("-") ? "Net loss" : "Net profit"}
          total={data.totals.netProfit}
          sections={[
            { title: "Revenue", rows: data.accounts.filter((a) => a.accountType === "revenue"), value: sectionAmount, total: data.totals.revenue },
            { title: "Expenses", rows: data.accounts.filter((a) => a.accountType === "expense"), value: sectionAmount, total: data.totals.expense },
          ]}
        />
      )}
    </ReportFrame>
  );
}

// ---- Balance sheet -------------------------------------------------------------
export function BalanceSheetReport() {
  const period = useWorkingPeriod();
  const query = useReport<BalanceSheetData>({ report: "balance-sheet", asOfDate: period.toDate });
  const debitSide = (a: BalanceRow) => subtract(a.debits, a.credits);
  const creditSide = (a: BalanceRow) => subtract(a.credits, a.debits);
  return (
    <ReportFrame title="Balance sheet" mode="asOf" query={query} noun="balance sheet">
      {(data) => (
        <>
          <Statement
            totalLabel="Total liabilities and equity"
            total={data.totals.liabilitiesAndEquity}
            sections={[
              { title: "Assets", rows: data.accounts.filter((a) => a.accountType === "asset"), value: debitSide, total: data.totals.totalAssets },
              { title: "Liabilities", rows: data.accounts.filter((a) => a.accountType === "liability"), value: creditSide, total: data.totals.totalLiabilities },
              { title: "Equity", rows: data.accounts.filter((a) => a.accountType === "equity"), value: creditSide, total: data.totals.totalEquity },
            ]}
          />
          <div className="report-footnote">
            <span>Current-year earnings not yet closed to equity: <Money value={data.unclosedRevenueExpenseBalance} strong /></span>
            {data.totals.isBalanced ? <StatusBadge tone="success">Balanced</StatusBadge> : <StatusBadge tone="warning">Assets differ from liabilities and equity by {money(data.totals.difference)} until current earnings are closed</StatusBadge>}
          </div>
        </>
      )}
    </ReportFrame>
  );
}

// ---- Ageing --------------------------------------------------------------------
export function AgeingReport({ kind }: { kind: "receivables" | "payables" }) {
  const period = useWorkingPeriod();
  const query = useReport<AgeingData>({ report: kind === "receivables" ? "receivables-ageing" : "payables-ageing", asOfDate: period.toDate });
  const party = kind === "receivables" ? "customers" : "suppliers";
  return (
    <ReportFrame title={kind === "receivables" ? "Receivables ageing" : "Payables ageing"} mode="asOf" query={query} noun="ageing">
      {(data) => {
        const byParty = new Map<string, { name: string; buckets: string[]; total: string }>();
        for (const row of data.rows) {
          const entry = byParty.get(row.partyId) ?? { name: row.partyName, buckets: data.buckets.map(() => "0"), total: "0" };
          const value = row.outstandingAmount ?? "0";
          entry.buckets[row.bucket] = sum([entry.buckets[row.bucket], value]);
          entry.total = sum([entry.total, value]);
          byParty.set(row.partyId, entry);
        }
        const bucketTotals = data.buckets.map((b) => data.byBucket.find((x) => x.bucket === b.index)?.amount ?? "0");
        return (
          <>
            <table className="ledger-table report-table" aria-label="Ageing by party">
              <thead>
                <tr>
                  <th>{kind === "receivables" ? "Customer" : "Supplier"}</th>
                  {data.buckets.map((b) => <th key={b.index} className="num">{b.label === "current" ? "Current" : `${b.label} days`}</th>)}
                  <th className="num">Total</th>
                </tr>
              </thead>
              <tbody>
                {[...byParty.entries()].map(([id, entry]) => (
                  <tr key={id} onDoubleClick={() => navigate(recordRoute(party, id))}>
                    <td><a href={recordRoute(party, id)} className="report__link">{entry.name}</a></td>
                    {entry.buckets.map((value, i) => <td key={i} className="num">{amount(value)}</td>)}
                    <td className="num"><Money value={entry.total} strong /></td>
                  </tr>
                ))}
                {!byParty.size ? <tr><td className="report__empty" colSpan={data.buckets.length + 2}>Nothing outstanding</td></tr> : null}
              </tbody>
              <tfoot>
                <tr><td>Total</td>{bucketTotals.map((v, i) => <td key={i} className="num"><Money value={v} strong /></td>)}<td className="num"><Money value={data.supportedOutstanding} strong /></td></tr>
              </tfoot>
            </table>
            <div className="report-footnote">
              <span>Control account balance <Money value={data.reconciliation.ledgerBalance} strong /></span>
              {data.reconciliation.isReconciled ? <StatusBadge tone="success">Agrees to the ledger</StatusBadge> : <StatusBadge tone="warning">Differs from the ledger by {money(data.reconciliation.difference)}</StatusBadge>}
              {data.totalRows > data.rows.length ? <span>Showing the first {data.rows.length} of {data.totalRows} documents.</span> : null}
            </div>
          </>
        );
      }}
    </ReportFrame>
  );
}

// ---- Tax liabilities -------------------------------------------------------------
export function TaxLiabilitiesReport() {
  const period = useWorkingPeriod();
  const refs = useReferenceData({ accounts: true });
  const query = useReport<TaxLiabilityData>({ report: "tax-liabilities", asOfDate: period.toDate });
  return (
    <ReportFrame title="Tax liabilities" mode="asOf" query={query} noun="tax liabilities">
      {(data) => (
        <>
          <table className="ledger-table report-table" aria-label="Tax liabilities">
            <thead><tr><th>Tax account</th><th className="num">From verified tax results</th><th className="num">Ledger balance</th><th className="num">Difference</th></tr></thead>
            <tbody>
              {data.reconciliation.map((row) => {
                const account = refs.accounts.find((a) => a.id === row.accountId);
                return (
                  <tr key={row.accountId} onDoubleClick={() => openLedger(row.accountId)}>
                    <td>{account ? <AccountCell row={account} /> : <a href={recordRoute("ledger", row.accountId)}>Account</a>}</td>
                    <td className="num">{money(row.subledgerTotal)}</td>
                    <td className="num">{money(row.ledgerBalance)}</td>
                    <td className="num">{amount(row.difference)}</td>
                  </tr>
                );
              })}
              {!data.reconciliation.length ? <tr><td className="report__empty" colSpan={4}>No tax accounts have activity. Tax appears once verified tax rules are used on posted documents.</td></tr> : null}
            </tbody>
          </table>
          {data.limitations.map((text) => <p key={text} className="report-footnote">{text}</p>)}
        </>
      )}
    </ReportFrame>
  );
}

// ---- General ledger ----------------------------------------------------------------
export function GeneralLedgerReport({ accountId }: { accountId?: string }) {
  const period = useWorkingPeriod();
  const refs = useReferenceData({ accounts: true });
  const limit = 500;
  const query = useReport<GeneralLedgerData>(
    accountId ? { report: "general-ledger", fromDate: period.fromDate, toDate: period.toDate, accountId, limit } : null,
  );
  const account = refs.accounts.find((a) => a.id === accountId);
  const picker = (
    <div className="report-params__account">
      <EntityPicker
        label="Account"
        value={accountId ?? null}
        options={refs.accountOptions}
        loading={refs.loading}
        placeholder="Choose an account"
        onChange={(id) => id && navigate(recordRoute("ledger", id))}
      />
    </div>
  );
  if (!accountId)
    return (
      <BooksPage title="General ledger" params={<><PeriodParams mode="range" />{picker}</>}>
        <EmptyState title="Choose an account" text="The ledger lists every posted line for one account, with opening, running and closing balances." size="compact" />
      </BooksPage>
    );
  return (
    <ReportFrame title={account ? `${account.code} — ${account.name}` : "General ledger"} mode="range" query={query} noun="ledger" extraParams={picker}>
      {(data) => {
        const summary = data.summaries.find((s) => s.accountId === accountId);
        return (
          <>
            <table className="ledger-table report-table" aria-label="General ledger">
              <thead>
                <tr><th>Date</th><th>Entry</th><th>Reference</th><th>Description</th><th>Source</th><th className="num">Debit</th><th className="num">Credit</th><th className="num">Balance</th></tr>
              </thead>
              <tbody>
                <tr className="report-subtotal"><td colSpan={7}>Opening balance</td><td className="num"><Money value={summary?.openingBalance ?? "0"} strong /></td></tr>
                {data.rows.map((row) => (
                  <tr key={row.id} className="report-row--link" onDoubleClick={() => navigate(recordRoute("journal", row.journalId))}>
                    <td>{shortDate(row.reportDate)}</td>
                    <td><a href={recordRoute("journal", row.journalId)}>{row.entryNumber.startsWith("J-") && row.entryNumber.length > 12 ? `J-${row.entryNumber.slice(2, 10).toUpperCase()}` : row.entryNumber}</a></td>
                    <td>{row.reference ?? ""}</td>
                    <td>{row.description ?? ""}</td>
                    <td>{sourceLabel(row.sourceType)}</td>
                    <td className="num">{amount(row.debit)}</td>
                    <td className="num">{amount(row.credit)}</td>
                    <td className="num">{money(row.runningBalance)}</td>
                  </tr>
                ))}
                {!data.rows.length ? <tr><td className="report__empty" colSpan={8}>No postings in this period</td></tr> : null}
              </tbody>
              <tfoot>
                <tr><td colSpan={5}>Period totals and closing balance</td><td className="num"><Money value={summary?.debits ?? "0"} strong /></td><td className="num"><Money value={summary?.credits ?? "0"} strong /></td><td className="num"><Money value={summary?.closingBalance ?? "0"} strong /></td></tr>
              </tfoot>
            </table>
            {data.totalRows > data.rows.length ? (
              <div className="report-footnote">
                <span>Showing {data.rows.length} of {data.totalRows} lines. Narrow the working period to see the rest.</span>
              </div>
            ) : null}
          </>
        );
      }}
    </ReportFrame>
  );
}

// ---- Party statement (used on customer and supplier records) ------------------------
export function PartyStatement({ kind, partyId }: { kind: "customer" | "supplier"; partyId: string }) {
  const period = useWorkingPeriod();
  const query = useReport<StatementData>({ report: kind === "customer" ? "customer-statement" : "supplier-statement", partyId, fromDate: period.fromDate, toDate: period.toDate });
  if (query.status !== "ready" || !query.data) return <LoadOrError status={query.status} error={query.error} onRetry={query.reload} noun="statement" />;
  const data = query.data.data;
  return (
    <table className="ledger-table report-table" aria-label="Statement">
      <thead><tr><th>Date</th><th>Entry</th><th>Reference</th><th>Description</th><th className="num">Debit</th><th className="num">Credit</th><th className="num">Balance</th></tr></thead>
      <tbody>
        <tr className="report-subtotal"><td colSpan={6}>Opening balance {shortDate(period.fromDate)}</td><td className="num"><Money value={data.totals.openingBalance} strong /></td></tr>
        {data.rows.map((row) => (
          <tr key={row.id} onDoubleClick={() => navigate(recordRoute("journal", row.journalId))}>
            <td>{shortDate(row.reportDate)}</td>
            <td><a href={recordRoute("journal", row.journalId)}>{sourceLabel(row.sourceType)}</a></td>
            <td>{row.reference ?? ""}</td>
            <td>{row.description ?? ""}</td>
            <td className="num">{amount(row.debit)}</td>
            <td className="num">{amount(row.credit)}</td>
            <td className="num">{money(row.runningBalance)}</td>
          </tr>
        ))}
        {!data.rows.length ? <tr><td className="report__empty" colSpan={7}>No activity in this period</td></tr> : null}
      </tbody>
      <tfoot><tr><td colSpan={4}>Closing balance {shortDate(period.toDate)}</td><td className="num"><Money value={data.totals.debits} /></td><td className="num"><Money value={data.totals.credits} /></td><td className="num"><Money value={data.totals.closingBalance} strong /></td></tr></tfoot>
    </table>
  );
}

// ---- Balances by account (chart of accounts, dashboard) ----------------------------------
export function useAccountBalances(asOfDate: string) {
  const query = useReport<TrialBalanceData>({ report: "trial-balance", asOfDate, includeZeroBalances: true });
  const balances = useMemo(() => new Map((query.data?.data.accounts ?? []).map((a) => [a.id, a])), [query.data]);
  return { query, balances };
}
