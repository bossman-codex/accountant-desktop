import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "../src/renderer/app/App";
import { groupVouchers } from "../src/renderer/books/JournalWorkspace";
import { groupDocuments, lineAmount } from "../src/renderer/books/TradeWorkspace";
import { amount, money, sides } from "../src/renderer/books/format";
import { newGridRow } from "../src/renderer/ui/grid/TransactionGrid";
import { parseReportRequest, parseTradeBatch, parseVoucherBatch, parseIdList } from "../src/main/ledger-input";
import type { DesktopBridge } from "../src/shared/ipc.types";
import { MEMBERSHIP_A, authenticatedSnapshot, fakeIdentity, fakeLedger, installBridge } from "./helpers";

const id = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;

describe("accounting presentation", () => {
  it("formats money with brackets for negatives and blanks zero debit/credit cells", () => {
    expect(money("1234567.5")).toBe("1,234,567.50");
    expect(money("-45.1")).toBe("(45.10)");
    expect(amount("0.0000")).toBe("");
    expect(amount("12")).toBe("12.00");
    expect(sides("-30")).toEqual({ debit: "0", credit: "30" });
    expect(lineAmount({ quantity: "3", unitPrice: "12.50" })).toBe("37.50");
  });
});

describe("register grouping", () => {
  const line = (voucher: string, accountId: string | null, debit: string, credit: string, date = "2026-05-01") =>
    newGridRow({ voucher, date, accountId, description: "Test", debit, credit });

  it("groups consecutive lines into vouchers and reports imbalance", () => {
    const vouchers = groupVouchers([
      line("JV-1", id(1), "100", ""),
      line("", id(2), "", "100"),
      line("JV-2", id(1), "50", ""),
      line("", id(2), "", "40"),
      newGridRow({ voucher: "", date: "2026-05-01", accountId: null, description: "", debit: "", credit: "" }),
    ]);
    expect(vouchers.map((v) => [v.key, v.rows.length, v.problems.length])).toEqual([["JV-1", 2, 0], ["JV-2", 2, 1]]);
    expect(vouchers[1]!.problems[0]).toBe("Out of balance by 10.00.");
  });

  it("turns sales rows into documents; a row without a customer adds a line", () => {
    const row = (partyId: string | null, reference: string, description: string) =>
      newGridRow({ date: "2026-05-01", due: "", partyId, reference, description, accountId: id(4), quantity: "1", unitPrice: "10.00", taxOptionId: null });
    const drafts = groupDocuments([row(id(1), "A", "One"), row(null, "", "Two"), row(id(1), "A", "Three"), row(id(1), "B", "Four")], "Customer");
    expect(drafts.map((d) => d.input.lines.map((l) => l.description))).toEqual([["One", "Two", "Three"], ["Four"]]);
    expect(drafts[0]!.input.dueDate).toBe("2026-05-01");
    expect(drafts.every((d) => d.problems.length === 0)).toBe(true);
  });
});

describe("main-process ledger input checks", () => {
  it("accepts well-formed vouchers and refuses bad money, dates and extra organization data", () => {
    const voucher = { transactionDate: "2026-05-01", postingDate: "2026-05-01", description: "Rent", lines: [{ accountId: id(1), debit: "10.00", credit: "0" }, { accountId: id(2), debit: "0", credit: "10.00" }] };
    const ok = parseVoucherBatch([voucher]);
    expect(ok.ok && ok.data[0]).toEqual(voucher);
    expect(parseVoucherBatch([{ ...voucher, lines: [voucher.lines[0]] }]).ok).toBe(false);
    expect(parseVoucherBatch([{ ...voucher, transactionDate: "01/05/2026" }]).ok).toBe(false);
    expect(parseVoucherBatch([{ ...voucher, lines: [{ ...voucher.lines[0], debit: "1e3" }, voucher.lines[1]] }]).ok).toBe(false);
    const withOrg = parseVoucherBatch([{ ...voucher, organizationId: id(9) }]);
    expect(withOrg.ok && "organizationId" in withOrg.data[0]!).toBe(false);
  });

  it("checks trade batches, id lists and report requests", () => {
    const doc = { partyId: id(1), documentDate: "2026-05-02", dueDate: "2026-05-01", lines: [{ description: "x", quantity: "1", unitPrice: "5", accountId: id(2) }] };
    expect(parseTradeBatch({ kind: "invoice", documents: [doc] }).ok).toBe(false);
    expect(parseTradeBatch({ kind: "invoice", documents: [{ ...doc, dueDate: "2026-05-30" }] }).ok).toBe(true);
    expect(parseTradeBatch({ kind: "credit_note", documents: [{ ...doc, dueDate: "2026-05-30" }] }).ok).toBe(false);
    expect(parseIdList([id(1), id(1)]).ok).toBe(false);
    expect(parseReportRequest({ report: "profit-loss", fromDate: "2026-02-01", toDate: "2026-01-01" }).ok).toBe(false);
    expect(parseReportRequest({ report: "general-ledger", fromDate: "2026-01-01", toDate: "2026-01-31", accountId: id(3) }).ok).toBe(true);
    expect(parseReportRequest({ report: "sql", asOfDate: "2026-01-01" }).ok).toBe(false);
  });
});

const BOOKKEEPER = { ...MEMBERSHIP_A, permissions: ["journals.view", "journals.create", "journals.post", "accounts.view", "reports.view", "invoices.view", "invoices.create", "invoices.post", "customers.view"] };

function mount(hash: string, ledger = fakeLedger(), extra: Partial<DesktopBridge> = {}) {
  const accounts = [
    { id: id(1), code: "6000", name: "Rent", accountType: "expense", accountSubtype: null, normalBalance: "debit", parentAccountId: null, description: null, isSystemAccount: false, isActive: true },
    { id: id(2), code: "1000", name: "Cash", accountType: "asset", accountSubtype: null, normalBalance: "debit", parentAccountId: null, description: null, isSystemAccount: false, isActive: true },
  ];
  installBridge(
    {
      ledger,
      accounts: { list: () => Promise.resolve({ ok: true, data: { items: accounts, limit: 500, offset: 0, hasMore: false } }), get: vi.fn(), create: vi.fn() },
      customers: { list: () => Promise.resolve({ ok: true, data: { items: [], limit: 200, offset: 0, hasMore: false } }), get: vi.fn(), create: vi.fn(), update: vi.fn() },
      ...extra,
    } as never,
    fakeIdentity(authenticatedSnapshot({ memberships: [BOOKKEEPER] })),
  );
  window.location.hash = hash;
  render(<App />);
  return userEvent.setup();
}

describe("journal register", () => {
  it("refuses to save an unbalanced voucher and saves a balanced one as a draft batch", async () => {
    const ledger = fakeLedger();
    vi.mocked(ledger.journals.createBatch).mockResolvedValue({ ok: true, data: { results: [{ index: 0, ok: true, data: { id: id(7) } }], succeeded: 1, failed: 0 } });
    const user = mount("#/journal", ledger);
    const grid = await screen.findByRole("table", { name: "Journal voucher entry" });
    await user.type(within(grid).getByRole("combobox", { name: "Account, row 1" }), "Rent{Enter}");
    await user.type(within(grid).getByRole("textbox", { name: "Narration, row 1" }), "May rent");
    await user.type(within(grid).getByRole("textbox", { name: "Debit, row 1" }), "250");
    await user.click(screen.getByRole("button", { name: "Add line" }));
    await user.type(within(grid).getByRole("combobox", { name: "Account, row 2" }), "Cash{Enter}");
    await user.type(within(grid).getByRole("textbox", { name: "Credit, row 2" }), "200");
    await user.click(screen.getByRole("button", { name: "Save drafts" }));
    expect(await screen.findByText(/Out of balance by 50\.00/)).toBeTruthy();
    expect(ledger.journals.createBatch).not.toHaveBeenCalled();

    const credit = within(grid).getByRole("textbox", { name: "Credit, row 2" });
    await user.clear(credit);
    await user.type(credit, "250");
    expect(screen.getByText("Balanced")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Save drafts" }));
    await waitFor(() => expect(ledger.journals.createBatch).toHaveBeenCalledTimes(1));
    const [vouchers] = vi.mocked(ledger.journals.createBatch).mock.calls[0]!;
    expect(vouchers).toEqual([
      expect.objectContaining({
        description: "May rent",
        reference: "JV-1",
        lines: [
          expect.objectContaining({ accountId: id(1), debit: "250.00", credit: "0" }),
          expect.objectContaining({ accountId: id(2), debit: "0", credit: "250.00" }),
        ],
      }),
    ]);
    expect(await screen.findByText("1 saved as draft.")).toBeTruthy();
  });

  it("posts the selected drafts in one batch", async () => {
    const ledger = fakeLedger();
    const draft = { id: id(5), entryNumber: `J-${id(5)}`, transactionDate: "2026-05-01", postingDate: "2026-05-01", reference: "JV-9", description: "Accrual", sourceType: "manual_journal", sourceId: id(5), status: "draft", reversalOfId: null, totalDebit: "80.0000", totalCredit: "80.0000" };
    vi.mocked(ledger.journals.list).mockResolvedValue({ ok: true, data: { items: [draft as never], hasMore: false } });
    vi.mocked(ledger.journals.postBatch).mockResolvedValue({ ok: true, data: { results: [{ index: 0, ok: true, data: { id: id(5), journalId: id(5), entryNumber: "J" } }], succeeded: 1, failed: 0 } });
    const user = mount("#/journal", ledger);
    const table = await screen.findByRole("grid", { name: "Journals" });
    await within(table).findByText("Accrual");
    expect(within(table).getAllByText("80.00")).toHaveLength(2);
    await user.click(within(table).getByRole("checkbox", { name: "Select J-55555555" }));
    await user.click(screen.getByRole("button", { name: "Post selected (1)" }));
    await waitFor(() => expect(ledger.journals.postBatch).toHaveBeenCalledWith([id(5)]));
    expect(await screen.findByText("1 posted.")).toBeTruthy();
  });
});

describe("reports", () => {
  it("renders the trial balance by account type with drill-down links and a balance check", async () => {
    const ledger = fakeLedger();
    const row = (n: number, code: string, name: string, accountType: string, debitBalance: string, creditBalance: string) => ({ id: id(n), code, name, accountType, normalBalance: "debit", parentAccountId: null, debits: debitBalance, credits: creditBalance, debitBalance, creditBalance, normalBalanceAmount: "0" });
    vi.mocked(ledger.report).mockResolvedValue({
      ok: true,
      data: {
        name: "trial-balance", currencyCode: "XTS", generatedAt: "", reviewReasons: [],
        data: { accounts: [row(2, "1000", "Cash", "asset", "300.0000", "0.0000"), row(3, "4000", "Sales", "revenue", "0.0000", "300.0000")], totals: { totalDebit: "300.0000", totalCredit: "300.0000", difference: "0.0000", isBalanced: true } },
      } as never,
    });
    mount("#/trial-balance", ledger);
    const table = await screen.findByRole("table", { name: "Trial balance" });
    expect(within(table).getByText("Assets")).toBeTruthy();
    expect(within(table).getByText("Revenue")).toBeTruthy();
    expect(within(table).getByRole("link", { name: /1000\s+Cash/ }).getAttribute("href")).toBe(`#/ledger/${id(2)}`);
    expect(within(table).getByText("Balanced")).toBeTruthy();
    expect(vi.mocked(ledger.report).mock.calls.some(([request]) => request.report === "trial-balance")).toBe(true);
  });
});
