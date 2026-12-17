import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "../src/renderer/app/App";
import type { ReportRequest } from "../src/shared/ledger.types";
import type { DesktopBridge } from "../src/shared/ipc.types";
import {
  MEMBERSHIP_A,
  authenticatedSnapshot,
  fakeIdentity,
  fakeLedger,
  installBridge,
} from "./helpers";

const id = (n: number) =>
  `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;

const ACCOUNTANT = {
  ...MEMBERSHIP_A,
  permissions: [
    "organization.view",
    "organization.manage_members",
    "reports.view",
    "journals.view",
    "invoices.view",
    "invoices.create",
    "bills.view",
    "bills.create",
    "payments.view",
    "payments.create",
    "expenses.view",
    "expenses.create",
    "bank_accounts.view",
    "customers.view",
    "customers.manage",
    "products_services.view",
    "products_services.manage",
    "accounts.view",
  ],
};

const BANK = {
  id: id(4),
  accountName: "Operating account",
  bankName: "Fictional Bank",
  accountNumberMasked: "****4321",
  currencyCode: "XTS",
  ledgerAccountId: id(1),
  isActive: true,
};
const balanceRow = (
  n: number,
  code: string,
  name: string,
  normalBalanceAmount: string,
) => ({
  id: id(n),
  code,
  name,
  accountType: "asset" as const,
  normalBalance: "debit" as const,
  parentAccountId: null,
  debits: normalBalanceAmount,
  credits: "0",
  debitBalance: normalBalanceAmount,
  creditBalance: "0",
  normalBalanceAmount,
});
const envelope = <T,>(name: string, data: T) => ({
  ok: true as const,
  data: { name, currencyCode: "XTS", generatedAt: "", reviewReasons: [], data },
});
const TRIAL_BALANCE = envelope("trial-balance", {
  accounts: [balanceRow(1, "1000", "Cash at bank", "12500.0000")],
  totals: {
    totalDebit: "12500.0000",
    totalCredit: "12500.0000",
    difference: "0.0000",
    isBalanced: true,
  },
});
const PROFIT_LOSS = envelope("profit-loss", {
  accounts: [],
  totals: {
    revenue: "40000.0000",
    expense: "15000.0000",
    netProfit: "25000.0000",
  },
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
    reconciliation: {
      subledgerTotal: outstanding,
      ledgerBalance: outstanding,
      difference: "0",
      isReconciled: true,
    },
  });
const JOURNAL = {
  id: id(5),
  entryNumber: `J-${id(5)}`,
  transactionDate: "2026-09-04",
  postingDate: "2026-09-04",
  reference: "JV-1",
  description: "Rent for September",
  sourceType: "manual_journal",
  sourceId: id(5),
  status: "posted",
  reversalOfId: null,
  totalDebit: "2500.0000",
  totalCredit: "2500.0000",
};

function ledgerWith(
  reports: Partial<Record<ReportRequest["report"], unknown>>,
  journals: unknown[] = [JOURNAL],
) {
  const ledger = fakeLedger();
  vi.mocked(ledger.report).mockImplementation((request: ReportRequest) => {
    const answer = reports[request.report];
    return Promise.resolve(
      answer ??
        ({
          ok: false,
          error: {
            code: "REPORT_FAILED",
            message: "x",
            status: 500,
            kind: "server",
            isNetworkError: false,
          },
        } as never),
    ) as never;
  });
  vi.mocked(ledger.journals.list).mockImplementation(
    (query: { status?: string }) =>
      Promise.resolve({
        ok: true,
        data: {
          items: query.status === "posted" ? journals : [],
          hasMore: false,
        },
      }) as never,
  );
  vi.mocked(ledger.documents.list).mockResolvedValue({
    ok: true,
    data: { items: [], hasMore: false },
  } as never);
  return ledger;
}

function mount(
  ledger = fakeLedger(),
  membership = ACCOUNTANT,
  extra: Partial<DesktopBridge> = {},
) {
  installBridge(
    {
      ledger,
      bankAccounts: {
        list: () =>
          Promise.resolve({
            ok: true,
            data: { items: [BANK], limit: 200, offset: 0, hasMore: false },
          }),
        get: vi.fn(),
        create: vi.fn(),
      },
      ...extra,
    } as never,
    fakeIdentity(authenticatedSnapshot({ memberships: [membership] })),
  );
  window.location.hash = "";
  render(<App />);
  return userEvent.setup();
}

const metric = (name: string) =>
  within(screen.getByRole("region", { name: "Financial overview metrics" }))
    .getByText(name)
    .closest(".metric") as HTMLElement;

describe("home shell", () => {
  it("uses top navigation with Home current and no permanent sidebar", async () => {
    mount();
    await screen.findByRole("heading", {
      level: 1,
      name: "Financial overview",
    });
    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(
      within(nav)
        .getByRole("link", { name: "Home" })
        .getAttribute("aria-current"),
    ).toBe("page");
    expect(document.querySelector(".sidebar")).toBeNull();
    expect(screen.getByText("Accountant")).toBeTruthy();
    expect(
      within(screen.getByRole("banner")).getByText("Fictional Company Ltd"),
    ).toBeTruthy();
    expect(screen.getByRole("group", { name: "Working period" })).toBeTruthy();
  });
});

describe("financial overview", () => {
  it("shows six figures from the existing reporting and bank-account read models", async () => {
    mount(
      ledgerWith({
        "trial-balance": TRIAL_BALANCE,
        "profit-loss": PROFIT_LOSS,
        "receivables-ageing": ageing("3200.0000", "1200.0000"),
        "payables-ageing": ageing("800.0000", "0"),
      }),
    );
    await screen.findByRole("region", { name: "Financial overview metrics" });
    await waitFor(() =>
      expect(metric("Cash & bank").textContent).toContain("12,500.00"),
    );
    expect(metric("Revenue").textContent).toContain("40,000.00");
    expect(metric("Expenses").textContent).toContain("15,000.00");
    expect(metric("Net profit").textContent).toContain("25,000.00");
    expect(metric("Receivables").textContent).toContain("3,200.00");
    expect(metric("Receivables").textContent).toContain("Overdue 1,200.00");
    expect(metric("Payables").textContent).toContain("800.00");
    expect(
      within(metric("Revenue")).getByRole("link").getAttribute("href"),
    ).toBe("#/profit-loss");
  });

  it("never invents figures while reports are loading or unavailable", async () => {
    const ledger = fakeLedger();
    vi.mocked(ledger.report).mockImplementation(
      () => new Promise(() => undefined) as never,
    );
    mount(ledger);
    await screen.findByRole("region", { name: "Financial overview metrics" });
    expect(screen.getAllByText("Loading…").length).toBeGreaterThan(0);
    expect(screen.queryByText(/\d[\d,]*\.\d\d/)).toBeNull();
  });

  it("offers a retry for a failed authoritative metric", async () => {
    const ledger = ledgerWith({ "profit-loss": PROFIT_LOSS });
    const user = mount(ledger);
    await waitFor(() =>
      expect(metric("Receivables").textContent).toContain("Unavailable"),
    );
    const calls = vi.mocked(ledger.report).mock.calls.length;
    await user.click(
      within(metric("Receivables")).getByRole("button", { name: "Try again" }),
    );
    await waitFor(() =>
      expect(vi.mocked(ledger.report).mock.calls.length).toBeGreaterThan(calls),
    );
  });

  it("explains the permission boundary without showing financial metrics", async () => {
    mount(fakeLedger(), {
      ...MEMBERSHIP_A,
      permissions: ["organization.view", "journals.view"],
    });
    await screen.findByRole("heading", { name: "Financial overview" });
    expect(
      screen.getByText(/available to memberships with report access/),
    ).toBeTruthy();
    expect(
      screen.queryByRole("region", { name: "Financial overview metrics" }),
    ).toBeNull();
  });
});

describe("working hub", () => {
  it("shows permission-aware quick actions and direct create-workflow routes", async () => {
    mount();
    const section = await screen.findByRole("region", {
      name: "Quick Actions",
    });
    const expected = [
      ["Create Invoice", "#/sales/new"],
      ["Record Expense", "#/expenses/new"],
      ["Receive Payment", "#/receipts/new"],
      ["Create Bill", "#/purchases/new"],
      ["Add Customer", "#/customers/new"],
      ["Add Product / Service", "#/products-services/new"],
    ];
    for (const [label, href] of expected)
      expect(
        within(section).getByRole("link", { name: label }).getAttribute("href"),
      ).toBe(href);
  });

  it("opens the existing invoice form from Home", async () => {
    const user = mount();
    const action = await screen.findByRole("link", { name: "Create Invoice" });
    await user.click(action);
    expect(
      await screen.findByRole("heading", { level: 1, name: "New invoice" }),
    ).toBeTruthy();
    expect(window.location.hash).toBe("#/sales/new");
  });

  it("hides actions the membership cannot perform", async () => {
    mount(fakeLedger(), {
      ...MEMBERSHIP_A,
      permissions: ["invoices.view", "invoices.create"],
    });
    const section = await screen.findByRole("region", {
      name: "Quick Actions",
    });
    expect(
      within(section).getByRole("link", { name: "Create Invoice" }),
    ).toBeTruthy();
    expect(within(section).queryByText("Create Bill")).toBeNull();
  });

  it("renders actual recent ledger activity and opens the resolvable source record", async () => {
    const user = mount(ledgerWith({ "trial-balance": TRIAL_BALANCE }));
    const table = await screen.findByRole("grid", { name: "Recent activity" });
    expect(await within(table).findByText("JV-1")).toBeTruthy();
    expect(within(table).getByText("Rent for September")).toBeTruthy();
    expect(within(table).getByText("2,500.00")).toBeTruthy();
    await user.click(within(table).getByText("Rent for September"));
    expect(window.location.hash).toBe(`#/journal/${id(5)}`);
  });

  it("keeps an honest empty activity state", async () => {
    mount(ledgerWith({ "trial-balance": TRIAL_BALANCE }, []));
    expect(await screen.findByText("Nothing posted yet")).toBeTruthy();
  });

  it("provides useful shortcuts only for viewable destinations", async () => {
    mount();
    const section = await screen.findByRole("region", {
      name: "Useful Shortcuts",
    });
    expect(
      within(section).getByLabelText("Useful shortcuts").className,
    ).toContain("shortcut-grid");
    expect(
      within(section)
        .getByRole("link", { name: /Profit & Loss/ })
        .getAttribute("href"),
    ).toBe("#/profit-loss");
    expect(
      within(section)
        .getByRole("link", { name: /Chart of Accounts/ })
        .getAttribute("href"),
    ).toBe("#/accounts");
    expect(
      within(section)
        .getByRole("link", { name: /All shortcuts/ })
        .getAttribute("href"),
    ).toBe("#/shortcuts");
  });

  it("opens a grouped directory of every permitted user-facing page", async () => {
    const user = mount();
    const all = await screen.findByRole("link", { name: /All shortcuts/ });
    await user.click(all);

    expect(
      await screen.findByRole("heading", { level: 1, name: "All shortcuts" }),
    ).toBeTruthy();
    expect(screen.getByLabelText("General shortcuts").className).toContain(
      "shortcut-grid",
    );
    expect(
      screen.getAllByRole("heading", { level: 2, name: "General" }),
    ).toHaveLength(1);
    const general = within(screen.getByLabelText("General shortcuts"));
    expect(
      general.getByRole("link", { name: /^Dashboard/ }).getAttribute("href"),
    ).toBe("#/shortcuts");
    expect(
      general.getByRole("link", { name: /^Home/ }).getAttribute("href"),
    ).toBe("#/");
    const expected = [
      ["Dashboard", "#/shortcuts"],
      ["Home", "#/"],
      ["Invoices", "#/sales"],
      ["Customers", "#/customers"],
      ["Bills", "#/purchases"],
      ["Expenses", "#/expenses"],
      ["Bank Accounts", "#/bank-accounts"],
      ["Chart of Accounts", "#/accounts"],
      ["Profit & Loss", "#/profit-loss"],
      ["Company", "#/company"],
      ["Users & Access", "#/users-access"],
    ];
    for (const [label, href] of expected) {
      const links = screen.getAllByRole("link", {
        name: new RegExp(`^${label}`),
      });
      expect(links.some((link) => link.getAttribute("href") === href)).toBe(
        true,
      );
    }
    expect(screen.queryByText("Tax Overview")).toBeNull();
    expect(screen.queryByText("AI Accountant")).toBeNull();
    expect(screen.queryByText("Journal")).toBeNull();
  });

  it("filters the all-shortcuts directory with actual membership permissions", async () => {
    mount(fakeLedger(), { ...MEMBERSHIP_A, permissions: ["invoices.view"] });
    await act(async () => {
      window.location.hash = "#/shortcuts";
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "All shortcuts" }),
    ).toBeTruthy();
    expect(
      within(screen.getByLabelText("General shortcuts"))
        .getByRole("link", { name: /^Home/ })
        .getAttribute("href"),
    ).toBe("#/");
    expect(
      within(screen.getByLabelText("Sales shortcuts"))
        .getByRole("link", { name: /^Invoices/ })
        .getAttribute("href"),
    ).toBe("#/sales");
    expect(screen.queryByText("Customers")).toBeNull();
    expect(screen.queryByText("Reports")).toBeNull();
    expect(screen.queryByText("Settings")).toBeNull();
  });

  it("opens each other create workflow from its additive deep link", async () => {
    mount();
    const cases: Array<[string, string]> = [
      ["#/purchases/new", "New bill"],
      ["#/receipts/new", "New customer receipt"],
      ["#/expenses/new", "New expense"],
    ];
    for (const [hash, heading] of cases) {
      await act(async () => {
        window.location.hash = hash;
      });
      expect(
        await screen.findByRole("heading", { level: 1, name: heading }),
      ).toBeTruthy();
    }
    await act(async () => {
      window.location.hash = "#/customers/new";
    });
    expect(
      await screen.findByRole("dialog", { name: "New customer" }),
    ).toBeTruthy();
    await act(async () => {
      window.location.hash = "#/products-services/new";
    });
    expect(
      await screen.findByRole("dialog", { name: "New product or service" }),
    ).toBeTruthy();
  });
});
