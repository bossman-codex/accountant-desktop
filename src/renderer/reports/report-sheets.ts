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
import type { Account } from "../../shared/master-data.types";
import type { StatementColumn, StatementRow } from "../ui/statement/types";
import { isZero, shortDate, sourceLabel, subtract, sum } from "../books/format";

// Reports as read-only sheets. Each builder returns columns and rows; section,
// subtotal and total rows carry `kind` so the sheet styles them and leaves them
// out of its own column totals. Row ids of account rows are the account id so a
// double-click can open that account's ledger.

const money = (
  key: string,
  header: string,
  width = 136,
  total = false,
): StatementColumn => ({
  key,
  header,
  type: "money",
  scale: 4,
  allowNegative: true,
  width,
  total,
});
const text = (key: string, header: string, width: number): StatementColumn => ({
  key,
  header,
  type: "text",
  width,
});
const blankZero = (value: string | null | undefined) =>
  isZero(value) ? "" : (value ?? "");

const TYPE_ORDER = [
  "asset",
  "liability",
  "equity",
  "revenue",
  "expense",
] as const;
export const TYPE_TITLES: Record<string, string> = {
  asset: "Assets",
  liability: "Liabilities",
  equity: "Equity",
  revenue: "Revenue",
  expense: "Expenses",
};

const section = (
  key: string,
  title: string,
  firstKey = "name",
): StatementRow => ({
  id: `section:${key}`,
  kind: "section",
  cells: { [firstKey]: title },
});

export interface ReportSheet {
  columns: StatementColumn[];
  rows: StatementRow[];
}

export function trialBalanceSheet(data: TrialBalanceData): ReportSheet {
  const rows: StatementRow[] = [];
  for (const type of TYPE_ORDER) {
    const accounts = data.accounts.filter((a) => a.accountType === type);
    if (!accounts.length) continue;
    rows.push(section(type, TYPE_TITLES[type]!));
    for (const a of accounts)
      rows.push({
        id: a.id,
        cells: {
          code: a.code,
          name: a.name,
          debit: blankZero(a.debitBalance),
          credit: blankZero(a.creditBalance),
        },
      });
    rows.push({
      id: `subtotal:${type}`,
      kind: "subtotal",
      cells: {
        name: `Total ${TYPE_TITLES[type]!.toLowerCase()}`,
        debit: blankZero(sum(accounts.map((a) => a.debitBalance))),
        credit: blankZero(sum(accounts.map((a) => a.creditBalance))),
      },
    });
  }
  rows.push({
    id: "total",
    kind: "total",
    cells: {
      name: "Trial balance total",
      debit: data.totals.totalDebit,
      credit: data.totals.totalCredit,
    },
  });
  return {
    columns: [
      text("code", "Code", 90),
      text("name", "Account", 320),
      money("debit", "Debit"),
      money("credit", "Credit"),
    ],
    rows,
  };
}

/** Amount on the section's natural side: revenue, liabilities and equity in credit; assets and expenses in debit. */
export const naturalAmount = (a: BalanceRow) =>
  a.accountType === "revenue" ||
  a.accountType === "liability" ||
  a.accountType === "equity"
    ? subtract(a.credits, a.debits)
    : subtract(a.debits, a.credits);

function statement(
  sections: Array<{
    key: string;
    title: string;
    accounts: BalanceRow[];
    total: string;
    grand?: boolean;
  }>,
): StatementRow[] {
  const rows: StatementRow[] = [];
  for (const s of sections) {
    rows.push(section(s.key, s.title));
    for (const a of s.accounts)
      rows.push({
        id: a.id,
        cells: { code: a.code, name: a.name, amount: naturalAmount(a) },
      });
    if (!s.accounts.length)
      rows.push({ id: `empty:${s.key}`, cells: { name: "No activity" } });
    rows.push({
      id: `subtotal:${s.key}`,
      kind: s.grand ? "total" : "subtotal",
      cells: { name: `Total ${s.title.toLowerCase()}`, amount: s.total },
    });
  }
  return rows;
}

const statementColumns = (): StatementColumn[] => [
  text("code", "Code", 90),
  text("name", "Account", 360),
  money("amount", "Amount", 150),
];

export function profitLossSheet(data: ProfitLossData): ReportSheet {
  const rows = statement([
    {
      key: "revenue",
      title: "Revenue",
      accounts: data.accounts.filter((a) => a.accountType === "revenue"),
      total: data.totals.revenue,
    },
    {
      key: "expense",
      title: "Expenses",
      accounts: data.accounts.filter((a) => a.accountType === "expense"),
      total: data.totals.expense,
    },
  ]);
  rows.push({
    id: "total",
    kind: "total",
    cells: {
      name: data.totals.netProfit.startsWith("-") ? "Net loss" : "Net profit",
      amount: data.totals.netProfit,
    },
  });
  return { columns: statementColumns(), rows };
}

export function balanceSheetSheet(data: BalanceSheetData): ReportSheet {
  const rows = statement([
    {
      key: "asset",
      title: "Assets",
      accounts: data.accounts.filter((a) => a.accountType === "asset"),
      total: data.totals.totalAssets,
      grand: true,
    },
  ]);
  rows.push(
    ...statement([
      {
        key: "liability",
        title: "Liabilities",
        accounts: data.accounts.filter((a) => a.accountType === "liability"),
        total: data.totals.totalLiabilities,
      },
      {
        key: "equity",
        title: "Equity",
        accounts: data.accounts.filter((a) => a.accountType === "equity"),
        total: data.totals.totalEquity,
      },
    ]),
  );
  rows.push({
    id: "total:le",
    kind: "total",
    cells: {
      name: "Total liabilities and equity",
      amount: data.totals.liabilitiesAndEquity,
    },
  });
  if (!isZero(data.unclosedRevenueExpenseBalance))
    rows.push({
      id: "unclosed",
      cells: {
        name: "Current-year earnings not yet closed to equity",
        amount: data.unclosedRevenueExpenseBalance,
      },
    });
  return { columns: statementColumns(), rows };
}

export const entryLabel = (entry: string) =>
  entry.startsWith("J-") && entry.length > 12
    ? `J-${entry.slice(2, 10).toUpperCase()}`
    : entry;

export function generalLedgerSheet(
  data: GeneralLedgerData,
  accountId: string,
): ReportSheet & { journalByRow: Map<string, string> } {
  const summary = data.summaries.find((s) => s.accountId === accountId);
  const journalByRow = new Map<string, string>();
  const rows: StatementRow[] = [
    {
      id: "opening",
      kind: "subtotal",
      cells: {
        description: "Opening balance",
        balance: summary?.openingBalance ?? "0",
      },
    },
  ];
  for (const r of data.rows) {
    journalByRow.set(r.id, r.journalId);
    rows.push({
      id: r.id,
      cells: {
        date: r.reportDate.slice(0, 10),
        entry: entryLabel(r.entryNumber),
        reference: r.reference ?? "",
        description: r.description ?? "",
        source: sourceLabel(r.sourceType),
        debit: blankZero(r.debit),
        credit: blankZero(r.credit),
        balance: r.runningBalance,
      },
    });
  }
  rows.push({
    id: "closing",
    kind: "total",
    cells: {
      description: "Period totals and closing balance",
      debit: summary?.debits ?? "0",
      credit: summary?.credits ?? "0",
      balance: summary?.closingBalance ?? "0",
    },
  });
  return {
    columns: [
      { key: "date", header: "Date", type: "date", width: 104 },
      text("entry", "Entry", 110),
      text("reference", "Reference", 120),
      text("description", "Description", 280),
      text("source", "Source", 90),
      money("debit", "Debit"),
      money("credit", "Credit"),
      money("balance", "Balance", 140),
    ],
    rows,
    journalByRow,
  };
}

export function statementSheet(
  data: StatementData,
  fromDate: string,
  toDate: string,
): ReportSheet & { journalByRow: Map<string, string> } {
  const journalByRow = new Map<string, string>();
  const rows: StatementRow[] = [
    {
      id: "opening",
      kind: "subtotal",
      cells: {
        description: `Opening balance ${shortDate(fromDate)}`,
        balance: data.totals.openingBalance,
      },
    },
  ];
  for (const r of data.rows) {
    journalByRow.set(r.id, r.journalId);
    rows.push({
      id: r.id,
      cells: {
        date: r.reportDate.slice(0, 10),
        source: sourceLabel(r.sourceType),
        reference: r.reference ?? "",
        description: r.description ?? "",
        debit: blankZero(r.debit),
        credit: blankZero(r.credit),
        balance: r.runningBalance,
      },
    });
  }
  rows.push({
    id: "closing",
    kind: "total",
    cells: {
      description: `Closing balance ${shortDate(toDate)}`,
      debit: data.totals.debits,
      credit: data.totals.credits,
      balance: data.totals.closingBalance,
    },
  });
  return {
    columns: [
      { key: "date", header: "Date", type: "date", width: 104 },
      text("source", "Type", 90),
      text("reference", "Reference", 120),
      text("description", "Description", 280),
      money("debit", "Debit"),
      money("credit", "Credit"),
      money("balance", "Balance", 140),
    ],
    rows,
    journalByRow,
  };
}

export function ageingSheet(
  data: AgeingData,
  partyHeader: string,
): ReportSheet {
  const byParty = new Map<string, { name: string; buckets: string[] }>();
  for (const row of data.rows) {
    const entry = byParty.get(row.partyId) ?? {
      name: row.partyName,
      buckets: data.buckets.map(() => "0"),
    };
    entry.buckets[row.bucket] = sum([
      entry.buckets[row.bucket],
      row.outstandingAmount ?? "0",
    ]);
    byParty.set(row.partyId, entry);
  }
  const bucketHeader = (label: string) =>
    label === "current" ? "Current" : `${label} days`;
  const rows: StatementRow[] = [...byParty.entries()].map(
    ([partyId, entry]) => ({
      id: partyId,
      cells: {
        party: entry.name,
        ...Object.fromEntries(
          entry.buckets.map((v, i) => [`b${i}`, blankZero(v)]),
        ),
        total: sum(entry.buckets),
      },
    }),
  );
  return {
    columns: [
      text("party", partyHeader, 260),
      ...data.buckets.map((b, i) =>
        money(`b${i}`, bucketHeader(b.label), 124, true),
      ),
      money("total", "Total", 140, true),
    ],
    rows,
  };
}

export function taxLiabilitySheet(
  data: TaxLiabilityData,
  accounts: readonly Account[],
): ReportSheet {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  return {
    columns: [
      text("code", "Code", 90),
      text("name", "Tax account", 280),
      money("subledger", "From verified tax results", 190, true),
      money("ledger", "Ledger balance", 150, true),
      money("difference", "Difference", 140, true),
    ],
    rows: data.reconciliation.map((r) => ({
      id: r.accountId,
      cells: {
        code: byId.get(r.accountId)?.code ?? "",
        name: byId.get(r.accountId)?.name ?? "Account",
        subledger: r.subledgerTotal,
        ledger: r.ledgerBalance,
        difference: blankZero(r.difference),
      },
    })),
  };
}
