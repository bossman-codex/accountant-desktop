import { useMemo, type ReactNode } from "react";
import type {
  AgeingData,
  BalanceSheetData,
  GeneralLedgerData,
  ProfitLossData,
  StatementData,
  TaxLiabilityData,
  TrialBalanceData,
} from "../../shared/ledger.types";
import { navigate, recordRoute } from "../app/router";
import { useWorkingPeriod } from "../app/working-period";
import { useBranches } from "../app/branches";
import { EmptyState } from "../components/EmptyState";
import { InlineNotice } from "../components/InlineNotice";
import { DateInput } from "../ui/DateInput";
import { EntityPicker } from "../ui/EntityPicker";
import { BooksPage, LoadOrError, ReviewReasons } from "../books/components";
import { money, shortDate } from "../books/format";
import { StatementGrid } from "../ui/statement/StatementGrid";
import type { StatementRow } from "../ui/statement/types";
import {
  ageingSheet,
  balanceSheetSheet,
  generalLedgerSheet,
  profitLossSheet,
  statementSheet,
  taxLiabilitySheet,
  trialBalanceSheet,
  type ReportSheet,
} from "./report-sheets";
import { useReferenceData, useReport } from "../books/hooks";

/** Report parameters bound to the working period, so changing them here changes it everywhere. */
function PeriodParams({ mode }: { mode: "range" | "asOf" }) {
  const period = useWorkingPeriod();
  return (
    <div className="report-params">
      {mode === "range" ? (
        <DateInput
          label="From"
          value={period.fromDate}
          onChange={(fromDate) =>
            fromDate && period.setRange({ fromDate, toDate: period.toDate })
          }
        />
      ) : null}
      <DateInput
        label={mode === "range" ? "To" : "As at"}
        value={period.toDate}
        onChange={(toDate) =>
          toDate && period.setRange({ fromDate: period.fromDate, toDate })
        }
      />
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
  const subtitle =
    mode === "range"
      ? `${shortDate(period.fromDate)} to ${shortDate(period.toDate)}`
      : `As at ${shortDate(period.toDate)}`;
  return (
    <BooksPage
      title={title}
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
          <span className="report__subtitle">
            {subtitle}
            {query.data ? ` · ${query.data.currencyCode}` : ""}
          </span>
        </div>
        {query.data ? (
          <ReviewReasons reasons={query.data.reviewReasons} />
        ) : null}
        {query.status === "ready" && query.data ? (
          children(query.data.data, query.data.currencyCode)
        ) : (
          <LoadOrError
            status={query.status}
            error={query.error}
            onRetry={query.reload}
            noun={noun}
          />
        )}
      </div>
    </BooksPage>
  );
}

const openLedger = (accountId: string) =>
  navigate(recordRoute("ledger", accountId));
const REPORT_HEIGHT = "max(300px, calc(100vh - 268px))";

/** A report shown as a read-only sheet with drill-down. */
function ReportSheetView({
  label,
  sheet,
  onOpen,
  status,
  height = REPORT_HEIGHT,
  openHint = "Double-click a row to open its ledger.",
}: {
  label: string;
  sheet: ReportSheet;
  onOpen?: (row: StatementRow) => void;
  status?: ReactNode;
  height?: string;
  openHint?: string;
}) {
  return (
    <div className="report-sheet">
      {onOpen ? (
        <div className="report-sheet__tools">
          <span className="books-hint">{openHint}</span>
        </div>
      ) : null}
      <StatementGrid
        label={label}
        columns={sheet.columns}
        rows={sheet.rows}
        height={height}
        onOpenRow={onOpen ? (row) => onOpen(row) : undefined}
        emptyMessage="Nothing to show for these dates."
        status={status}
      />
    </div>
  );
}

const accountRow = (row: StatementRow) => {
  if (
    !row.kind &&
    !row.id.includes(":") &&
    row.id !== "total" &&
    row.id !== "unclosed"
  )
    openLedger(row.id);
};

// ---- Trial balance -------------------------------------------------------------
export function TrialBalanceReport() {
  const period = useWorkingPeriod();
  const { selectedBranchId } = useBranches();
  const query = useReport<TrialBalanceData>({
    report: "trial-balance",
    asOfDate: period.toDate,
    ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
  });
  return (
    <ReportFrame
      title="Trial balance"
      mode="asOf"
      query={query}
      noun="trial balance"
    >
      {(data) => (
        <ReportSheetView
          label="Trial balance"
          sheet={trialBalanceSheet(data)}
          onOpen={accountRow}
          status={
            data.totals.isBalanced ? (
              <span className="sheet__status-ok">Balanced</span>
            ) : (
              <span className="sheet__status-errors">
                Out of balance by {money(data.totals.difference)}
              </span>
            )
          }
        />
      )}
    </ReportFrame>
  );
}

// ---- Profit and loss -----------------------------------------------------------
export function ProfitLossReport() {
  const period = useWorkingPeriod();
  const { selectedBranchId } = useBranches();
  const query = useReport<ProfitLossData>({
    report: "profit-loss",
    fromDate: period.fromDate,
    toDate: period.toDate,
    ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
  });
  return (
    <ReportFrame
      title="Profit & loss"
      mode="range"
      query={query}
      noun="profit and loss"
    >
      {(data) => (
        <ReportSheetView
          label="Profit and loss"
          sheet={profitLossSheet(data)}
          onOpen={accountRow}
        />
      )}
    </ReportFrame>
  );
}

// ---- Balance sheet -------------------------------------------------------------
export function BalanceSheetReport() {
  const period = useWorkingPeriod();
  const { selectedBranchId } = useBranches();
  const query = useReport<BalanceSheetData>({
    report: "balance-sheet",
    asOfDate: period.toDate,
  });
  return (
    <ReportFrame
      title="Balance sheet"
      mode="asOf"
      query={query}
      noun="balance sheet"
    >
      {(data) => (
        <>
          {selectedBranchId ? (
            <InlineNotice tone="info" title="Consolidated balance sheet">
              Branch-level equity allocation is not configured, so this report
              remains company-wide.
            </InlineNotice>
          ) : null}
          <ReportSheetView
            label="Balance sheet"
            sheet={balanceSheetSheet(data)}
            onOpen={accountRow}
            status={
              data.totals.isBalanced ? (
                <span className="sheet__status-ok">
                  Assets = liabilities + equity
                </span>
              ) : (
                <span className="sheet__status-errors">
                  Assets differ from liabilities and equity by{" "}
                  {money(data.totals.difference)} until current earnings are
                  closed
                </span>
              )
            }
          />
        </>
      )}
    </ReportFrame>
  );
}

// ---- Ageing --------------------------------------------------------------------
export function AgeingReport({ kind }: { kind: "receivables" | "payables" }) {
  const period = useWorkingPeriod();
  const { selectedBranchId } = useBranches();
  const query = useReport<AgeingData>({
    report: kind === "receivables" ? "receivables-ageing" : "payables-ageing",
    asOfDate: period.toDate,
    ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
  });
  const party = kind === "receivables" ? "customers" : "suppliers";
  return (
    <ReportFrame
      title={kind === "receivables" ? "Receivables ageing" : "Payables ageing"}
      mode="asOf"
      query={query}
      noun="ageing"
    >
      {(data) => (
        <ReportSheetView
          label="Ageing by party"
          sheet={ageingSheet(
            data,
            kind === "receivables" ? "Customer" : "Supplier",
          )}
          onOpen={(row) => navigate(recordRoute(party, row.id))}
          openHint={`Double-click a row to open the ${kind === "receivables" ? "customer" : "supplier"}.`}
          status={
            <>
              <span>
                Control account {money(data.reconciliation.ledgerBalance)}
              </span>
              {data.reconciliation.isReconciled ? (
                <span className="sheet__status-ok">Agrees to the ledger</span>
              ) : (
                <span className="sheet__status-errors">
                  Differs from the ledger by{" "}
                  {money(data.reconciliation.difference)}
                </span>
              )}
              {data.totalRows > data.rows.length ? (
                <span>
                  First {data.rows.length} of {data.totalRows} documents
                </span>
              ) : null}
            </>
          }
        />
      )}
    </ReportFrame>
  );
}

// ---- Tax liabilities -------------------------------------------------------------
export function TaxLiabilitiesReport() {
  const period = useWorkingPeriod();
  const refs = useReferenceData({ accounts: true });
  const query = useReport<TaxLiabilityData>({
    report: "tax-liabilities",
    asOfDate: period.toDate,
  });
  return (
    <ReportFrame
      title="Tax liabilities"
      mode="asOf"
      query={query}
      noun="tax liabilities"
    >
      {(data) => (
        <>
          <ReportSheetView
            label="Tax liabilities"
            sheet={taxLiabilitySheet(data, refs.accounts)}
            onOpen={accountRow}
          />
          {data.limitations.map((text) => (
            <p key={text} className="report-footnote">
              {text}
            </p>
          ))}
        </>
      )}
    </ReportFrame>
  );
}

// ---- General ledger ----------------------------------------------------------------
export function GeneralLedgerReport({ accountId }: { accountId?: string }) {
  const period = useWorkingPeriod();
  const { selectedBranchId } = useBranches();
  const refs = useReferenceData({ accounts: true });
  const limit = 500;
  const query = useReport<GeneralLedgerData>(
    accountId
      ? {
          report: "general-ledger",
          fromDate: period.fromDate,
          toDate: period.toDate,
          accountId,
          limit,
          ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
        }
      : null,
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
      <BooksPage
        title="General ledger"
        params={
          <>
            <PeriodParams mode="range" />
            {picker}
          </>
        }
      >
        <EmptyState
          title="Choose an account"
          text="The ledger lists every posted line for one account, with opening, running and closing balances."
          size="compact"
        />
      </BooksPage>
    );
  return (
    <ReportFrame
      title={account?.name ?? "General ledger"}
      mode="range"
      query={query}
      noun="ledger"
      extraParams={picker}
    >
      {(data) => {
        const sheet = generalLedgerSheet(data, accountId);
        return (
          <ReportSheetView
            label="General ledger"
            sheet={sheet}
            onOpen={(row) =>
              sheet.journalByRow.get(row.id) &&
              navigate(recordRoute("journal", sheet.journalByRow.get(row.id)!))
            }
            openHint="Double-click a line to open its journal."
            status={
              data.totalRows > data.rows.length ? (
                <span>
                  Showing {data.rows.length} of {data.totalRows} lines. Narrow
                  the dates to see the rest.
                </span>
              ) : null
            }
          />
        );
      }}
    </ReportFrame>
  );
}

// ---- Party statement (used on customer and supplier records) ------------------------
export function PartyStatement({
  kind,
  partyId,
}: {
  kind: "customer" | "supplier";
  partyId: string;
}) {
  const period = useWorkingPeriod();
  const { selectedBranchId } = useBranches();
  const query = useReport<StatementData>({
    report: kind === "customer" ? "customer-statement" : "supplier-statement",
    partyId,
    fromDate: period.fromDate,
    toDate: period.toDate,
    ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
  });
  if (query.status !== "ready" || !query.data)
    return (
      <LoadOrError
        status={query.status}
        error={query.error}
        onRetry={query.reload}
        noun="statement"
      />
    );
  const sheet = statementSheet(query.data.data, period.fromDate, period.toDate);
  return (
    <ReportSheetView
      label="Statement"
      sheet={sheet}
      height="max(260px, calc(100vh - 330px))"
      onOpen={(row) =>
        sheet.journalByRow.get(row.id) &&
        navigate(recordRoute("journal", sheet.journalByRow.get(row.id)!))
      }
      openHint="Double-click a line to open its journal."
    />
  );
}

// ---- Balances by account (chart of accounts, dashboard) ----------------------------------
export function useAccountBalances(asOfDate: string) {
  const query = useReport<TrialBalanceData>({
    report: "trial-balance",
    asOfDate,
    includeZeroBalances: true,
  });
  const balances = useMemo(
    () => new Map((query.data?.data.accounts ?? []).map((a) => [a.id, a])),
    [query.data],
  );
  return { query, balances };
}
