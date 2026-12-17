import { describe, expect, it } from "vitest";
import {
  ageingSheet,
  balanceSheetSheet,
  generalLedgerSheet,
  profitLossSheet,
  trialBalanceSheet,
} from "../src/renderer/reports/report-sheets";
import type { BalanceRow } from "../src/shared/ledger.types";

const account = (
  id: string,
  code: string,
  name: string,
  accountType: BalanceRow["accountType"],
  debits: string,
  credits: string,
): BalanceRow => ({
  id,
  code,
  name,
  accountType,
  normalBalance:
    accountType === "asset" || accountType === "expense" ? "debit" : "credit",
  parentAccountId: null,
  debits,
  credits,
  debitBalance: "0",
  creditBalance: "0",
  normalBalanceAmount: "0",
});

describe("report sheets", () => {
  it("lays out profit and loss with sections, subtotals and net profit", () => {
    const sheet = profitLossSheet({
      accounts: [
        account("a1", "4000", "Sales", "revenue", "0", "900.0000"),
        account("a2", "6000", "Rent", "expense", "300.0000", "0"),
      ],
      totals: {
        revenue: "900.0000",
        expense: "300.0000",
        netProfit: "600.0000",
      },
    });
    expect(
      sheet.rows.map((r) => [r.kind ?? "", r.cells.name, r.cells.amount ?? ""]),
    ).toEqual([
      ["section", "Revenue", ""],
      ["", "Sales", "900.0000"],
      ["subtotal", "Total revenue", "900.0000"],
      ["section", "Expenses", ""],
      ["", "Rent", "300.0000"],
      ["subtotal", "Total expenses", "300.0000"],
      ["total", "Net profit", "600.0000"],
    ]);
  });

  it("shows a net loss in brackets and unclosed earnings on the balance sheet", () => {
    expect(
      profitLossSheet({
        accounts: [],
        totals: { revenue: "0", expense: "10", netProfit: "-10.0000" },
      }).rows.at(-1)!.cells.name,
    ).toBe("Net loss");
    const sheet = balanceSheetSheet({
      accounts: [
        account("c", "1000", "Cash", "asset", "500", "0"),
        account("l", "2000", "Payables", "liability", "0", "200"),
      ],
      totals: {
        totalAssets: "500",
        totalLiabilities: "200",
        totalEquity: "0",
        liabilitiesAndEquity: "200",
        difference: "300",
        isBalanced: false,
      },
      unclosedRevenueExpenseBalance: "300.0000",
    });
    expect(
      sheet.rows.filter((r) => r.kind === "total").map((r) => r.cells.name),
    ).toEqual(["Total assets", "Total liabilities and equity"]);
    expect(sheet.rows.at(-1)!.cells).toEqual({
      name: "Current-year earnings not yet closed to equity",
      amount: "300.0000",
    });
  });

  it("builds the trial balance, general ledger and ageing", () => {
    const tb = trialBalanceSheet({
      accounts: [
        {
          ...account("c", "1000", "Cash", "asset", "5", "0"),
          debitBalance: "5.0000",
          creditBalance: "0.0000",
        },
      ],
      totals: {
        totalDebit: "5",
        totalCredit: "0",
        difference: "5",
        isBalanced: false,
      },
    });
    expect(tb.rows.map((r) => r.cells.name)).toEqual([
      "Assets",
      "Cash",
      "Total assets",
      "Trial balance total",
    ]);
    expect(tb.rows[1]!.cells.credit).toBe("");
    const gl = generalLedgerSheet(
      {
        rows: [
          {
            id: "l1",
            journalId: "j1",
            accountId: "c",
            accountCode: "1000",
            accountName: "Cash",
            reportDate: "2026-05-02",
            entryNumber: "J-12345678-aaaa",
            reference: "R1",
            description: "Sale",
            sourceType: "invoice",
            sourceId: null,
            debit: "5.0000",
            credit: "0.0000",
            runningBalance: "15.0000",
          },
        ],
        summaries: [
          {
            accountId: "c",
            openingBalance: "10.0000",
            closingBalance: "15.0000",
            debits: "5.0000",
            credits: "0.0000",
            totalRows: 1,
          },
        ],
        totalRows: 1,
      },
      "c",
    );
    expect(gl.rows.map((r) => r.kind ?? "line")).toEqual([
      "subtotal",
      "line",
      "total",
    ]);
    expect(gl.rows[1]!.cells).toMatchObject({
      entry: "J-12345678",
      source: "Invoice",
      debit: "5.0000",
      credit: "",
    });
    expect(gl.journalByRow.get("l1")).toBe("j1");
    const ageing = ageingSheet(
      {
        rows: [
          {
            id: "d1",
            partyId: "p1",
            partyName: "Ada",
            number: "INV-1",
            documentDate: "",
            dueDate: "",
            originalAmount: "10",
            amountPaid: "0",
            outstandingAmount: "10.0000",
            daysOverdue: 0,
            bucket: 0,
            requiresReview: false,
          },
          {
            id: "d2",
            partyId: "p1",
            partyName: "Ada",
            number: "INV-2",
            documentDate: "",
            dueDate: "",
            originalAmount: "5",
            amountPaid: "0",
            outstandingAmount: "5.0000",
            daysOverdue: 40,
            bucket: 2,
            requiresReview: false,
          },
        ],
        byParty: [],
        byBucket: [],
        buckets: [
          { index: 0, label: "current" },
          { index: 1, label: "1-30" },
          { index: 2, label: "31-60" },
        ],
        supportedOutstanding: "15",
        totalRows: 2,
        reconciliation: {
          subledgerTotal: "15",
          ledgerBalance: "15",
          difference: "0",
          isReconciled: true,
        },
      },
      "Customer",
    );
    expect(ageing.columns.map((c) => c.header)).toEqual([
      "Customer",
      "Current",
      "1-30 days",
      "31-60 days",
      "Total",
    ]);
    expect(ageing.rows[0]!.cells).toEqual({
      party: "Ada",
      b0: "10.0000",
      b1: "",
      b2: "5.0000",
      total: "15.0000",
    });
  });
});
