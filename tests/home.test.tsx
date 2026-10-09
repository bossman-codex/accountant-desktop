import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "../src/renderer/app/App";
import type { ReportRequest } from "../src/shared/ledger.types";
import type { DesktopBridge } from "../src/shared/ipc.types";
import { MEMBERSHIP_A, STARTUP, authenticatedSnapshot, fakeIdentity, fakeLedger, installBridge } from "./helpers";

const id = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;

const ACCOUNTANT = {
  ...MEMBERSHIP_A,
  permissions: ["organization.view", "reports.view", "journals.view", "invoices.view", "bills.view", "bank_accounts.view"],
};

const BANK = {
  id: id(4), accountName: "Operating account", bankName: "Fictional Bank", accountNumberMasked: "****4321",
  currencyCode: "XTS", ledgerAccountId: id(1), isActive: true,
};

const balanceRow = (n: number, code: string, name: string, normalBalanceAmount: string) => ({
  id: id(n), code, name, accountType: "asset" as const, normalBalance: "debit" as const, parentAccountId: null,
  debits: normalBalanceAmount, credits: "0", debitBalance: normalBalanceAmount, creditBalance: "0", normalBalanceAmount,
});

const envelope = <T,>(name: string, data: T) => ({
  ok: true as const,
  data: { name, currencyCode: "XTS", generatedAt: "", reviewReasons: [], data },
});

const TRIAL_BALANCE = envelope("trial-balance", {
  accounts: [balanceRow(1, "1000", "Cash at bank", "12500.0000")],
  totals: { totalDebit: "12500.0000", totalCredit: "12500.0000", difference: "0.0000", isBalanced: true },
});

const PROFIT_LOSS = envelope("profit-loss", {
  accounts: [],
  totals: { revenue: "40000.0000", expense: "15000.0000", netProfit: "25000.0000" },
});

const ageing = (outstanding: string, overdue: string) =>
  envelope("ageing", {
    rows: [],
    byParty: [],
    byBucket: [
      { bucket: 0, amount: "0" },
      { bucket: 1, amount: overdue },
    ],
    buckets: [],
    supportedOutstanding: outstanding,
    totalRows: 0,
    reconciliation: { subledgerTotal: outstanding, ledgerBalance: outstanding, difference: "0", isReconciled: true },
  });

const JOURNAL = {
  id: id(5), entryNumber: `J-${id(5)}`, transactionDate: "2026-09-04", postingDate: "2026-09-04",
  reference: "JV-1", description: "Rent for September", sourceType: "manual_journal", sourceId: id(5),
  status: "posted", reversalOfId: null, totalDebit: "2500.0000", totalCredit: "2500.0000",
};

/** A ledger whose reports answer per request, as the service does. */
function ledgerWith(reports: Partial<Record<ReportRequest["report"], unknown>>, journals: unknown[] = [JOURNAL]) {
  const ledger = fakeLedger();
  vi.mocked(ledger.report).mockImplementation((request: ReportRequest) => {
    const answer = reports[request.report];
    return Promise.resolve(
      answer ?? ({ ok: false, error: { code: "REPORT_FAILED", message: "x", status: 500, kind: "server", isNetworkError: false } } as never),
    ) as never;
  });
  vi.mocked(ledger.journals.list).mockImplementation((query: { status?: string }) =>
    Promise.resolve({ ok: true, data: { items: query.status === "posted" ? journals : [], hasMore: false } }) as never,
  );
  vi.mocked(ledger.documents.list).mockResolvedValue({ ok: true, data: { items: [], hasMore: false } } as never);
  return ledger;
}

function mount(ledger = fakeLedger(), membership = ACCOUNTANT, extra: Partial<DesktopBridge> = {}) {
  installBridge(
    {
      ledger,
      bankAccounts: { list: () => Promise.resolve({ ok: true, data: { items: [BANK], limit: 200, offset: 0, hasMore: false } }), get: vi.fn(), create: vi.fn() },
      ...extra,
    } as never,
    fakeIdentity(authenticatedSnapshot({ memberships: [membership] })),
  );
  window.location.hash = "";
  render(<App />);
  return userEvent.setup();
}

/** A summary card on the page itself (the rail has links of its own). */
const metric = (name: string) => within(screen.getByRole("main")).getByRole("link", { name: new RegExp(name) });

describe("home shell", () => {
  it("shows the product identity, the real company and the signed-in user", async () => {
    mount();
    await screen.findByRole("heading", { level: 1, name: "Financial overview" });
    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(screen.getByText("Accountant")).toBeTruthy();
    // The navigation rail marks exactly one destination as current.
    const current = within(nav).getAllByRole("link").filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual(["Home"]);
    const banner = screen.getByRole("banner");
    expect(within(banner).getByText("Fictional Company Ltd")).toBeTruthy();
    expect(within(banner).getByText("Fictional Owner")).toBeTruthy();
    // A healthy connection stays quiet; build context lives in the rail footer.
    expect(within(banner).queryByText("Connected")).toBeNull();
    expect(screen.getByText("Development build")).toBeTruthy();
    expect(screen.getByText(`v${STARTUP.version}`)).toBeTruthy();
  });

  it("keeps the working period control in the bar", async () => {
    mount();
    await screen.findByRole("heading", { level: 1, name: "Financial overview" });
    const banner = screen.getByRole("banner");
    expect(within(banner).getByRole("group", { name: "Working period" })).toBeTruthy();
  });
});

describe("financial summary", () => {
  it("shows each figure the reporting service supplied, and nothing it did not", async () => {
    mount(
      ledgerWith({
        "trial-balance": TRIAL_BALANCE,
        "profit-loss": PROFIT_LOSS,
        "receivables-ageing": ageing("3200.0000", "1200.0000"),
        "payables-ageing": ageing("800.0000", "0"),
      }),
    );
    await screen.findByRole("heading", { level: 1, name: "Financial overview" });

    // Cash is the balance of the ledger accounts the bank accounts post to.
    await waitFor(() => expect(metric("Cash & bank").textContent).toContain("12,500.00"));
    expect(metric("Cash & bank").textContent).toContain("1 account");
    expect(metric("Receivables").textContent).toContain("3,200.00");
    expect(metric("Receivables").textContent).toContain("Overdue 1,200.00");
    expect(metric("Payables").textContent).toContain("800.00");
    expect(metric("Net profit").textContent).toContain("25,000.00");
    expect(metric("Net profit").textContent).toContain("Revenue 40,000.00");

    // Each summary opens the screen its figure comes from.
    expect(metric("Cash & bank").getAttribute("href")).toBe("#/bank-accounts");
    expect(metric("Receivables").getAttribute("href")).toBe("#/receivables");
    expect(metric("Net profit").getAttribute("href")).toBe("#/profit-loss");
  });

  it("reserves the space instead of inventing a figure while a report is loading", async () => {
    const ledger = fakeLedger();
    vi.mocked(ledger.report).mockImplementation(() => new Promise(() => undefined) as never);
    mount(ledger);
    await screen.findByRole("heading", { level: 1, name: "Financial overview" });
    const cards = screen.getAllByText("Loading…");
    expect(cards.length).toBeGreaterThan(0);
    // No figure, real or invented, is shown while the service has not answered.
    expect(screen.queryByText(/\d[\d,]*\.\d\d/)).toBeNull();
  });

  it("says a figure is unavailable and offers to try again when its report fails", async () => {
    const ledger = ledgerWith({ "profit-loss": PROFIT_LOSS });
    const user = mount(ledger);
    await screen.findByRole("heading", { level: 1, name: "Financial overview" });
    await waitFor(() => expect(metric("Receivables").textContent).toContain("Unavailable"));
    const calls = vi.mocked(ledger.report).mock.calls.length;
    await user.click(within(metric("Receivables")).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(vi.mocked(ledger.report).mock.calls.length).toBeGreaterThan(calls));
    // A failed figure never becomes a zero.
    expect(metric("Receivables").textContent).not.toMatch(/0\.00/);
  });

  it("explains rather than fabricates when the role cannot see reports", async () => {
    mount(fakeLedger(), { ...MEMBERSHIP_A, permissions: ["organization.view", "journals.view"] });
    await screen.findByRole("heading", { level: 1, name: "Financial overview" });
    expect(screen.getByText(/does not include viewing\s+reports/)).toBeTruthy();
    expect(within(screen.getByRole("main")).queryByRole("link", { name: /Receivables/ })).toBeNull();
  });
});

describe("home sections", () => {
  it("previews recently posted journals and links to the register", async () => {
    const user = mount(ledgerWith({ "trial-balance": TRIAL_BALANCE }));
    const table = await screen.findByRole("grid", { name: "Recently posted journals" });
    expect(await within(table).findByText("Rent for September")).toBeTruthy();
    expect(within(table).getByText("2,500.00")).toBeTruthy();
    const card = screen.getByRole("region", { name: "Recently posted" });
    await user.click(within(card).getByRole("button", { name: "View all" }));
    expect(window.location.hash).toBe("#/journal");
  });

  it("shows an empty state instead of rows when nothing is posted yet", async () => {
    mount(ledgerWith({ "trial-balance": TRIAL_BALANCE }, []));
    await screen.findByRole("heading", { level: 1, name: "Financial overview" });
    expect(await screen.findByText("Nothing posted yet")).toBeTruthy();
  });

  it("lists bank accounts with the balance the trial balance reports", async () => {
    mount(ledgerWith({ "trial-balance": TRIAL_BALANCE }));
    const table = await screen.findByRole("grid", { name: "Cash and bank accounts" });
    const row = await within(table).findByText("Operating account");
    expect(row.closest("tr")?.textContent).toContain("****4321");
    await waitFor(() => expect(within(table).getByText("12,500.00")).toBeTruthy());
  });

  it("counts the work waiting to be posted and opens the register it belongs to", async () => {
    const ledger = ledgerWith({ "trial-balance": TRIAL_BALANCE });
    vi.mocked(ledger.documents.list).mockImplementation((input: { query: { status?: string } }) =>
      Promise.resolve({
        ok: true,
        data: { items: input.query.status === "draft" ? [{ id: id(6) }, { id: id(7) }] : [], hasMore: false },
      }) as never,
    );
    const user = mount(ledger);
    const card = await screen.findByRole("region", { name: "Needs attention" });
    const invoices = await within(card).findByRole("button", { name: /Draft invoices to post/ });
    expect(invoices.textContent).toContain("2");
    expect(within(card).getByText("Balanced")).toBeTruthy();
    await user.click(invoices);
    expect(window.location.hash).toBe("#/sales");
  });

  it("shows the period result from the profit and loss report", async () => {
    mount(ledgerWith({ "trial-balance": TRIAL_BALANCE, "profit-loss": PROFIT_LOSS }));
    const card = await screen.findByRole("region", { name: "Period result" });
    await waitFor(() => expect(within(card).getByText("40,000.00")).toBeTruthy());
    expect(within(card).getByText("15,000.00")).toBeTruthy();
    expect(within(card).getByText("25,000.00")).toBeTruthy();
  });
});
