import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { App } from "../src/renderer/app/App";
import {
  childForRoute,
  navigationEntries,
  sectionForRoute,
  visibleNavigation,
} from "../src/renderer/app/navigation";
import { newRoute, resolveRoute } from "../src/renderer/app/router";
import {
  MEMBERSHIP_A,
  MEMBERSHIP_B,
  authenticatedSnapshot,
  fakeIdentity,
  installBridge,
} from "./helpers";

const EVERYTHING = [
  "organization.view",
  "organization.manage_members",
  "invoices.view",
  "invoices.create",
  "customers.view",
  "customers.manage",
  "products_services.view",
  "products_services.manage",
  "payments.view",
  "payments.create",
  "bills.view",
  "bills.create",
  "suppliers.view",
  "suppliers.manage",
  "expenses.view",
  "expenses.create",
  "bank_accounts.view",
  "accounts.view",
  "periods.view",
  "reports.view",
  "tax.view",
  "journals.view",
  "payroll.view",
];
const FULL = { ...MEMBERSHIP_A, permissions: EVERYTHING };

function mount(hash = "", membership = FULL, memberships = [membership]) {
  const identity = fakeIdentity(
    authenticatedSnapshot({ memberships, activeOrganizationId: membership.id }),
  );
  installBridge(
    {
      company: {
        get: () =>
          Promise.resolve({
            ok: true,
            data: {
              id: membership.id,
              name: membership.name,
              legalName: null,
              registrationNumber: null,
              taxIdentificationNumber: null,
              email: null,
              phone: null,
              address: null,
              countryCode: "NG",
              currencyCode: "NGN",
              logoMediaType: null,
              logoByteSize: null,
              logoUpdatedAt: null,
            },
          }),
        save: () => Promise.reject(new Error("not used")),
      },
    } as never,
    identity,
  );
  window.location.hash = hash;
  render(<App />);
  return { user: userEvent.setup(), identity };
}

const nav = () => screen.getByRole("navigation", { name: "Primary" });
const trigger = (name: string) => within(nav()).getByRole("button", { name });
const openMenu = async (
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) => {
  await user.click(trigger(name));
  return screen.getByRole("menu", { name });
};

describe("top navigation structure", () => {
  it("keeps the product map centralized while rendering only implemented destinations", () => {
    expect(
      navigationEntries
        .find((entry) => entry.id === "tax")
        ?.children?.every((child) => !child.available),
    ).toBe(true);
    expect(
      navigationEntries.find((entry) => entry.id === "ai-accountant")
        ?.available,
    ).toBe(false);
    expect(
      visibleNavigation(false, () => true).map((entry) => entry.label),
    ).toEqual([
      "Dashboard",
      "Home",
      "Sales",
      "Purchases",
      "Banking",
      "Accounting",
      "Reports",
      "Settings",
    ]);
  });

  it("keeps journals, payroll, unavailable Tax and AI out of primary navigation", async () => {
    mount();
    await screen.findByRole("navigation", { name: "Primary" });
    for (const absent of [
      "Journal",
      "Payroll",
      "Tax",
      "AI Accountant",
      "Settings",
    ])
      expect(within(nav()).queryByText(absent)).toBeNull();
  });

  it("filters children and whole sections with actual membership permissions", () => {
    const entries = visibleNavigation(
      false,
      (permission) => permission === "invoices.view",
    );
    expect(entries.map((entry) => entry.label)).toEqual([
      "Dashboard",
      "Home",
      "Sales",
    ]);
    expect(
      entries
        .find((entry) => entry.id === "sales")
        ?.children?.map((child) => child.label),
    ).toEqual(["Invoices"]);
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

  it("maps record and report routes to their parent section", () => {
    expect(sectionForRoute("sales")).toBe("sales");
    expect(childForRoute("sales")).toBe("invoices");
    expect(sectionForRoute("profit-loss")).toBe("reports");
    expect(sectionForRoute("journal")).toBeNull();
  });

  it("adds create-workflow deep links without changing existing routes", () => {
    expect(resolveRoute("#/sales", false)).toEqual({ id: "sales" });
    expect(resolveRoute("#/shortcuts", false)).toEqual({ id: "shortcuts" });
    expect(resolveRoute(newRoute("sales"), false)).toEqual({
      id: "sales",
      action: "new",
    });
    expect(resolveRoute("#/profit-loss/new", false)).toEqual({ id: "home" });
  });
});

describe("top navigation interaction", () => {
  it("opens the full Sales trigger, navigates to a child, and marks the section active", async () => {
    const { user } = mount("#/sales");
    await screen.findByRole("navigation", { name: "Primary" });
    expect(trigger("Sales").className).toContain(
      "primary-nav__trigger--active",
    );
    const menu = await openMenu(user, "Sales");
    expect(
      within(menu)
        .getByRole("menuitem", { name: "Invoices" })
        .getAttribute("aria-current"),
    ).toBe("page");
    await user.click(within(menu).getByRole("menuitem", { name: "Customers" }));
    expect(window.location.hash).toBe("#/customers");
    await waitFor(() =>
      expect(screen.getByLabelText("Breadcrumb").textContent).toBe(
        "Sales/Customers",
      ),
    );
  });

  it("makes label, empty trigger area and chevron part of the same click target", async () => {
    mount();
    await screen.findByRole("navigation", { name: "Primary" });
    const sales = trigger("Sales");
    fireEvent.click(within(sales).getByText("Sales"));
    expect(screen.getByRole("menu", { name: "Sales" })).toBeTruthy();
    fireEvent.click(sales);
    expect(screen.queryByRole("menu", { name: "Sales" })).toBeNull();
    fireEvent.click(sales.querySelector("svg")!);
    expect(screen.getByRole("menu", { name: "Sales" })).toBeTruthy();
  });

  it("closes on outside click and keeps only one dropdown open", async () => {
    const { user } = mount();
    await screen.findByRole("navigation", { name: "Primary" });
    await openMenu(user, "Sales");
    await user.click(trigger("Reports"));
    expect(screen.queryByRole("menu", { name: "Sales" })).toBeNull();
    expect(screen.getByRole("menu", { name: "Reports" })).toBeTruthy();
    await user.click(screen.getByRole("main"));
    expect(screen.queryByRole("menu", { name: "Reports" })).toBeNull();
  });

  it("supports Arrow Down, menu focus, arrow movement and Escape focus restoration", async () => {
    const { user } = mount();
    await screen.findByRole("navigation", { name: "Primary" });
    const sales = trigger("Sales");
    sales.focus();
    await user.keyboard("{ArrowDown}");
    const menu = screen.getByRole("menu", { name: "Sales" });
    const items = within(menu).getAllByRole("menuitem");
    expect(document.activeElement).toBe(items[0]);
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(items[1]);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu", { name: "Sales" })).toBeNull();
    expect(document.activeElement).toBe(sales);
  });

  it("shows the active section and breadcrumb for deep links and records", async () => {
    mount("#/profit-loss");
    await screen.findByRole("navigation", { name: "Primary" });
    expect(trigger("Reports").className).toContain(
      "primary-nav__trigger--active",
    );
    expect(screen.getByLabelText("Breadcrumb").textContent).toBe(
      "Reports/Profit & Loss",
    );
    await act(async () => {
      window.location.hash = `#/sales/${"1".repeat(8)}-1111-4111-8111-${"1".repeat(12)}`;
    });
    await waitFor(() =>
      expect(trigger("Sales").className).toContain(
        "primary-nav__trigger--active",
      ),
    );
    expect(screen.getByLabelText("Breadcrumb").textContent).toBe(
      "Sales/Invoices",
    );
  });

  it("keeps Settings destinations in the permission-aware account menu", async () => {
    const { user } = mount();
    await screen.findByRole("navigation", { name: "Primary" });
    await user.click(screen.getByRole("button", { name: /Account menu/ }));
    const menu = screen.getByRole("menu", { name: "Company and account menu" });
    expect(
      within(menu).getByRole("menuitem", { name: "Company" }),
    ).toBeTruthy();
    expect(
      within(menu).getByRole("menuitem", { name: "Users & Access" }),
    ).toBeTruthy();
    await user.click(within(menu).getByRole("menuitem", { name: "Company" }));
    expect(window.location.hash).toBe("#/company");
    await waitFor(() =>
      expect(screen.getByLabelText("Breadcrumb").textContent).toBe(
        "Settings/Company",
      ),
    );
  });

  it("does not expose Users & Access without its permission", async () => {
    const member = {
      ...MEMBERSHIP_A,
      permissions: ["organization.view", "invoices.view"],
    };
    const { user } = mount("#/", member);
    await screen.findByRole("navigation", { name: "Primary" });
    await user.click(screen.getByRole("button", { name: /Account menu/ }));
    const menu = screen.getByRole("menu", { name: "Company and account menu" });
    expect(
      within(menu).getByRole("menuitem", { name: "Company" }),
    ).toBeTruthy();
    expect(within(menu).queryByText("Users & Access")).toBeNull();
  });

  it("retains navigation across organization switches while permissions are refreshed", async () => {
    const other = { ...MEMBERSHIP_B, permissions: EVERYTHING };
    const { identity } = mount("#/customers", FULL, [FULL, other]);
    await screen.findByRole("navigation", { name: "Primary" });
    const before = within(nav())
      .getAllByRole("button")
      .map((item) => item.textContent);
    await act(async () =>
      identity.push(
        authenticatedSnapshot({
          version: 9,
          memberships: [FULL, other],
          activeOrganizationId: other.id,
        }),
      ),
    );
    expect(
      within(nav())
        .getAllByRole("button")
        .map((item) => item.textContent),
    ).toEqual(before);
    expect(trigger("Sales").className).toContain(
      "primary-nav__trigger--active",
    );
  });
});
