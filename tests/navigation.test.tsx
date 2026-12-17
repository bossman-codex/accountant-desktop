import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { App } from "../src/renderer/app/App";
import { childForRoute, navigationEntries, sectionForRoute, visibleNavigation } from "../src/renderer/app/navigation";
import { MEMBERSHIP_A, MEMBERSHIP_B, STARTUP, authenticatedSnapshot, fakeIdentity, installBridge } from "./helpers";

/** Every destination the approved structure contains, in order. */
const APPROVED: Array<[string, string[]]> = [
  ["Home", []],
  ["Sales", ["Invoices", "Customers", "Products & Services", "Payments"]],
  ["Purchases", ["Bills", "Suppliers", "Expenses", "Payments"]],
  ["Banking", ["Bank Accounts"]],
  ["Accounting", ["Chart of Accounts", "Accounting Periods"]],
  ["Reports", ["Profit & Loss", "Balance Sheet", "Trial Balance", "General Ledger"]],
  ["Tax", ["Tax Overview", "Tax Transactions", "Tax Review"]],
  ["AI Accountant", []],
  ["Settings", ["Company", "Users & Access"]],
];

const EVERYTHING = [
  "organization.view", "invoices.view", "customers.view", "products_services.view", "payments.view", "bills.view", "suppliers.view",
  "expenses.view", "bank_accounts.view", "accounts.view", "periods.view", "reports.view", "tax.view",
  "journals.view", "payroll.view",
];
const FULL = { ...MEMBERSHIP_A, permissions: EVERYTHING };

function mount(hash = "", membership = FULL, memberships = [membership]) {
  const identity = fakeIdentity(authenticatedSnapshot({ memberships, activeOrganizationId: membership.id }));
  installBridge({}, identity);
  window.location.hash = hash;
  render(<App />);
  return { user: userEvent.setup(), identity };
}

const rail = () => screen.getByRole("navigation", { name: "Primary" });
const section = (name: string) => within(rail()).getByRole("button", { name: new RegExp(`^${name}`) });
const sectionState = (name: string) => section(name).getAttribute("aria-expanded");

describe("approved navigation structure", () => {
  it("is the one the product owner approved, in order, and nothing else", () => {
    const entries = navigationEntries.filter((entry) => !entry.developmentOnly);
    expect(entries.map((entry) => entry.label)).toEqual(APPROVED.map(([label]) => label));
    expect(entries.map((entry) => entry.children?.map((child) => child.label) ?? [])).toEqual(
      APPROVED.map(([, children]) => children),
    );
  });

  it("keeps journal, payroll and other routes out of the navigation", () => {
    const labels = navigationEntries.flatMap((entry) => [entry.label, ...(entry.children?.map((c) => c.label) ?? [])]);
    for (const absent of ["Journal", "Journals", "Manual Journals", "Payroll", "Receivables ageing", "Tax liabilities"])
      expect(labels).not.toContain(absent);
    // The routes still exist; they are simply not navigation.
    const routes = navigationEntries.flatMap((entry) => [entry.route, ...(entry.children?.map((c) => c.route) ?? [])]);
    expect(routes).not.toContain("journal");
    expect(routes).not.toContain("payroll");
  });

  it("lists Reconciliation under Banking only for members who may view bank reconciliation", () => {
    const banking = (granted: string[]) =>
      visibleNavigation(false, (permission) => granted.includes(permission))
        .find((entry) => entry.id === "banking")
        ?.children?.map((child) => child.label);
    expect(banking(["bank_accounts.view", "bank.view"])).toEqual([
      "Bank Accounts",
      "Reconciliation",
    ]);
    expect(banking(["bank_accounts.view"])).toEqual(["Bank Accounts"]);
    expect(sectionForRoute("reconciliations")).toBe("banking");
    expect(childForRoute("reconciliations")).toBe("reconciliation");
  });

  it("never lists a create or detail destination", () => {
    const labels = navigationEntries.flatMap((entry) => [entry.label, ...(entry.children?.map((c) => c.label) ?? [])]);
    expect(labels.some((label) => /^(new|edit)\b/i.test(label))).toBe(false);
  });

  it("marks destinations that do not exist yet instead of inventing routes", () => {
    const pending = navigationEntries.flatMap((entry) =>
      (entry.children ?? []).filter((child) => !child.available).map((child) => child.label),
    );
    // Company and Users & Access now exist, so they are no longer inert.
    expect(pending).toEqual(["Tax Overview", "Tax Transactions", "Tax Review"]);
    expect(navigationEntries.find((entry) => entry.id === "ai-accountant")?.available).toBe(false);
  });

  it("hides real destinations this membership cannot view, and empty sections with them", () => {
    const entries = visibleNavigation(false, (permission) => permission === "invoices.view");
    // Settings now has real, permission-gated destinations, so a membership
    // that holds none of them no longer sees the section at all.
    expect(entries.map((entry) => entry.label)).toEqual(["Home", "Sales", "Tax", "AI Accountant"]);
    expect(entries.find((entry) => entry.id === "sales")?.children?.map((child) => child.label)).toEqual(["Invoices"]);
  });

  it("knows which section and child a route belongs to", () => {
    expect(sectionForRoute("sales")).toBe("sales");
    expect(childForRoute("sales")).toBe("invoices");
    expect(sectionForRoute("profit-loss")).toBe("reports");
    expect(sectionForRoute("receipts")).toBe("sales");
    expect(sectionForRoute("payments")).toBe("purchases");
    // A route that is not navigation (journal) belongs to no section.
    expect(sectionForRoute("journal")).toBeNull();
    expect(childForRoute("journal")).toBeNull();
  });
});

describe("rail behaviour", () => {
  it("opens the section of the page you are on and leaves the others closed", async () => {
    mount("#/sales");
    await screen.findByRole("navigation", { name: "Primary" });
    expect(sectionState("Sales")).toBe("true");
    for (const other of ["Purchases", "Banking", "Accounting", "Reports", "Tax", "Settings"])
      expect(sectionState(other)).toBe("false");
    expect(within(rail()).getByRole("link", { name: "Invoices" }).getAttribute("aria-current")).toBe("page");
  });

  it("keeps one section open at a time", async () => {
    const { user } = mount("#/sales");
    await screen.findByRole("navigation", { name: "Primary" });
    await user.click(section("Purchases"));
    expect(sectionState("Purchases")).toBe("true");
    expect(sectionState("Sales")).toBe("false");
    await user.click(section("Reports"));
    expect(sectionState("Reports")).toBe("true");
    expect(sectionState("Purchases")).toBe("false");
    // Clicking the open section closes it again.
    await user.click(section("Reports"));
    expect(sectionState("Reports")).toBe("false");
  });

  it("expands the right section for a deep link, and for a record inside it", async () => {
    mount("#/profit-loss");
    await screen.findByRole("navigation", { name: "Primary" });
    expect(sectionState("Reports")).toBe("true");
    expect(within(rail()).getByRole("link", { name: "Profit & Loss" }).getAttribute("aria-current")).toBe("page");

    // An invoice record keeps its workspace context.
    await act(async () => {
      window.location.hash = `#/sales/${"1".repeat(8)}-1111-4111-8111-${"1".repeat(12)}`;
    });
    await waitFor(() => expect(sectionState("Sales")).toBe("true"));
    expect(sectionState("Reports")).toBe("false");
    expect(within(rail()).getByRole("link", { name: "Invoices" }).getAttribute("aria-current")).toBe("page");
  });

  it("marks exactly one destination as current", async () => {
    mount("#/customers");
    await screen.findByRole("navigation", { name: "Primary" });
    const current = within(rail())
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual(["Customers"]);
  });

  it("separates customer receipts from supplier payments", async () => {
    mount("#/receipts");
    await screen.findByRole("navigation", { name: "Primary" });
    expect(sectionState("Sales")).toBe("true");
    const salesPayments = within(rail()).getAllByRole("link", { name: "Payments" });
    expect(salesPayments[0]?.getAttribute("aria-current")).toBe("page");
    expect(salesPayments[0]?.getAttribute("href")).toBe("#/receipts");
    expect(screen.getByRole("heading", { level: 1, name: "Customer receipts" })).toBeTruthy();
  });

  it("offers destinations that do not exist yet without making them links", async () => {
    mount();
    await screen.findByRole("navigation", { name: "Primary" });
    const tax = within(rail()).getByRole("button", { name: /^Tax/ });
    await userEvent.setup().click(tax);
    const overview = within(rail()).getByText("Tax Overview");
    expect(overview.getAttribute("aria-disabled")).toBe("true");
    expect(overview.closest("a")).toBeNull();
    expect(within(rail()).queryByRole("link", { name: "Tax Overview" })).toBeNull();
    expect(within(rail()).getByText("AI Accountant").closest("a")).toBeNull();
  });

  it("does not create navigation for a route that is not in the structure", async () => {
    mount("#/journal");
    await screen.findByRole("navigation", { name: "Primary" });
    expect(within(rail()).queryByText("Journal")).toBeNull();
    // Nothing is marked current, and no section opens itself.
    expect(within(rail()).getAllByRole("link").some((link) => link.getAttribute("aria-current") === "page")).toBe(false);
    for (const name of ["Sales", "Purchases", "Accounting"]) expect(sectionState(name)).toBe("false");
  });
});

describe("the rail is part of the shell", () => {
  it("keeps its structure and its own state while pages come and go", async () => {
    const { user } = mount("#/sales");
    await screen.findByRole("navigation", { name: "Primary" });
    const labels = () => [...rail().querySelectorAll(".nav-item")].map((item) => item.textContent?.trim());
    const before = labels();

    // A section the user opened by hand stays open across a page that belongs
    // to no section: the rail keeps its state, so it did not remount.
    await user.click(section("Reports"));
    expect(sectionState("Reports")).toBe("true");
    await act(async () => {
      window.location.hash = "#/journal";
    });
    await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: "Journal" })).toBeTruthy());
    expect(sectionState("Reports")).toBe("true");
    expect(labels()).toEqual(before);
  });

  it("survives an organization switch without rewriting itself", async () => {
    const other = { ...MEMBERSHIP_B, permissions: EVERYTHING };
    const { identity, user } = mount("#/sales", FULL, [FULL, other]);
    await screen.findByRole("navigation", { name: "Primary" });
    const before = [...rail().querySelectorAll(".nav-item")].map((item) => item.textContent?.trim());
    await user.click(section("Reports"));

    await act(async () => {
      identity.push(authenticatedSnapshot({ version: 9, memberships: [FULL, other], activeOrganizationId: other.id }));
    });
    expect([...rail().querySelectorAll(".nav-item")].map((item) => item.textContent?.trim())).toEqual(before);
    // The company changed under it; the rail did not.
    expect(sectionState("Reports")).toBe("true");
  });

  it("shows the rail only in development for the UI Lab", async () => {
    installBridge({ getStartupInfo: () => Promise.resolve({ ...STARTUP, environment: "production" }) });
    render(<App />);
    await screen.findByRole("navigation", { name: "Primary" });
    expect(within(rail()).queryByText("UI Lab")).toBeNull();
  });
});
