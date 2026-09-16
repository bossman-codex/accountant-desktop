import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../src/renderer/app/App";
import { navigationGroups, permittedNavigationGroups, visibleNavigationGroups } from "../src/renderer/app/navigation";
import { resolveRoute } from "../src/renderer/app/router";
import { MEMBERSHIP_A, STARTUP, authenticatedSnapshot, fakeIdentity, installBridge } from "./helpers";

const EVERYTHING = [
  "journals.view", "invoices.view", "bills.view", "payments.view", "expenses.view", "accounts.view", "reports.view",
  "customers.view", "suppliers.view", "bank_accounts.view", "tax.view", "periods.view",
];

describe("ledger-first navigation", () => {
  it("groups destinations as an ERP: books, ledgers, reports, setup", () => {
    const groups = visibleNavigationGroups(false);
    expect(groups.map((g) => g.label ?? g.items[0]!.label)).toEqual(["Dashboard", "Books", "Ledgers", "Reports", "Setup"]);
    expect(groups.find((g) => g.id === "books")!.items.map((i) => i.label)).toEqual(["Journal", "Sales", "Purchases", "Receipts & payments", "Expenses"]);
    expect(groups.find((g) => g.id === "ledgers")!.items.map((i) => i.label)).toEqual(["Chart of accounts", "General ledger", "Customers", "Suppliers", "Bank & cash"]);
    expect(groups.find((g) => g.id === "reports")!.items.map((i) => i.label)).toEqual(["Trial balance", "Profit & loss", "Balance sheet", "Receivables ageing", "Payables ageing", "Tax liabilities"]);
    // Every item is a real destination: nothing greyed out or inert.
    expect(groups.flatMap((g) => g.items).every((i) => i.href.startsWith("#/"))).toBe(true);
    expect(navigationGroups.filter((g) => g.developmentOnly).flatMap((g) => g.items).map((i) => i.label)).toEqual(["UI Lab"]);
  });

  it("hides destinations the membership cannot view and drops empty groups", () => {
    const groups = permittedNavigationGroups(false, (p) => p === "customers.view");
    expect(groups.flatMap((g) => g.items).map((i) => i.label)).toEqual(["Dashboard", "Customers"]);
  });

  it("resolves every module route and record ids, falling back to the dashboard", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    for (const route of ["journal", "sales", "purchases", "banking", "expenses", "ledger", "trial-balance", "receivables"])
      expect(resolveRoute(`#/${route}`, false)).toEqual({ id: route });
    expect(resolveRoute(`#/ledger/${id}`, false)).toEqual({ id: "ledger", recordId: id });
    expect(resolveRoute("#/nowhere", false)).toEqual({ id: "home" });
    expect(resolveRoute(`#/sales/not-an-id`, false)).toEqual({ id: "home" });
  });

  it("renders real links in the sidebar with the current page marked", async () => {
    installBridge({ getStartupInfo: () => Promise.resolve({ ...STARTUP, environment: "production" }) }, fakeIdentity(authenticatedSnapshot({ memberships: [{ ...MEMBERSHIP_A, permissions: EVERYTHING }] })));
    window.location.hash = "#/trial-balance";
    render(<App />);
    const nav = await screen.findByRole("navigation", { name: "Primary" });
    const links = within(nav).getAllByRole("link");
    expect(links).toHaveLength(18);
    expect(within(nav).getByRole("link", { name: "Trial balance" }).getAttribute("aria-current")).toBe("page");
    expect(nav.querySelector("[aria-disabled]")).toBeNull();
    expect(within(nav).queryByText(/later phases/)).toBeNull();
    window.location.hash = "";
  });
});
