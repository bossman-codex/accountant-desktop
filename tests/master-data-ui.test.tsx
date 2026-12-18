import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "../src/renderer/app/App";
import type { Membership } from "../src/shared/identity.types";
import type { DesktopBridge, Result } from "../src/shared/ipc.types";
import type { BalanceRow } from "../src/shared/ledger.types";
import type {
  Account,
  AccountingPeriod,
  AccountingSettings,
  BankAccount,
  Customer,
  Page,
  Supplier,
} from "../src/shared/master-data.types";
import {
  MEMBERSHIP_A,
  MEMBERSHIP_B,
  authenticatedSnapshot,
  failure,
  fakeIdentity,
  fakeLedger,
  installBridge,
} from "./helpers";

// ---- Fixtures (clearly fictional) -----------------------------------------
const ALL_MASTER_DATA = [
  "customers.view",
  "customers.manage",
  "suppliers.view",
  "suppliers.manage",
  "accounts.view",
  "accounts.manage",
  "bank_accounts.view",
  "bank_accounts.manage",
  "periods.view",
  "periods.manage",
];
const OWNER: Membership = {
  ...MEMBERSHIP_A,
  permissions: [...MEMBERSHIP_A.permissions, ...ALL_MASTER_DATA],
};
const VIEWER: Membership = {
  ...MEMBERSHIP_B,
  permissions: ["organization.view", "customers.view", "accounts.view"],
};
const ids = (n: number) =>
  `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;

const customer = (n: number, over: Partial<Customer> = {}): Customer => ({
  id: ids(n),
  customerCode: `C-00${n}`,
  name: `Fictional Customer ${n}`,
  email: `c${n}@example.test`,
  phone: null,
  billingAddress: null,
  taxIdentificationNumber: null,
  currencyCode: "XTS",
  isActive: true,
  ...over,
});
const supplier = (n: number): Supplier => ({
  id: ids(n),
  supplierCode: `S-00${n}`,
  name: `Fictional Supplier ${n}`,
  email: null,
  phone: null,
  address: `${n} Test Street`,
  taxIdentificationNumber: null,
  currencyCode: "XTS",
  isActive: true,
});
const account = (n: number, over: Partial<Account> = {}): Account => ({
  id: ids(n),
  code: `${n}000`,
  name: `Ledger ${n}`,
  accountType: "asset",
  accountSubtype: null,
  normalBalance: "debit",
  parentAccountId: null,
  description: null,
  isSystemAccount: false,
  isActive: true,
  isProtected: false,
  ...over,
});
const bank = (n: number): BankAccount => ({
  id: ids(n),
  accountName: `Operating ${n}`,
  bankName: "Fictional Bank",
  accountNumberMasked: `****${n}${n}${n}${n}`,
  currencyCode: "XTS",
  ledgerAccountId: ids(1),
  isActive: true,
  ledgerAccountCode: "1000",
  ledgerAccountName: "Ledger 1",
});
const period = (
  n: number,
  status: AccountingPeriod["status"] = "open",
): AccountingPeriod => ({
  id: ids(n),
  name: `Period ${n}`,
  startDate: `2026-0${n}-01`,
  endDate: `2026-0${n}-28`,
  status,
});

const page = <T,>(items: T[], hasMore = false): Result<Page<T>> => ({
  ok: true,
  data: { items, limit: 100, offset: 0, hasMore },
});
const ok = <T,>(data: T): Result<T> => ({ ok: true, data });

type MasterData = Pick<
  DesktopBridge,
  | "customers"
  | "suppliers"
  | "accounts"
  | "bankAccounts"
  | "periods"
  | "accountingSettings"
>;

const UNSET: AccountingSettings = {
  configured: false,
  accountsReceivableAccountId: null,
  accountsPayableAccountId: null,
  receivableCode: null,
  receivableName: null,
  payableCode: null,
  payableName: null,
  defaultSalesRevenueAccountId: null,
  salesRevenueCode: null,
  salesRevenueName: null,
};

/** Master-data namespaces backed by spies; each answers with the fixtures given. */
function fakeMasterData(
  over: { [K in keyof MasterData]?: Partial<MasterData[K]> } = {},
) {
  const ns = <K extends keyof MasterData>(
    key: K,
    base: Record<string, unknown>,
  ) =>
    Object.fromEntries(
      Object.entries({ ...base, ...(over[key] ?? {}) }).map(([k, fn]) => [
        k,
        vi.fn(fn as never),
      ]),
    );
  return {
    customers: ns("customers", {
      list: () => Promise.resolve(page<Customer>([])),
      get: () =>
        Promise.resolve(failure("http", "x", "CUSTOMER_NOT_FOUND", 404)),
      create: () => Promise.resolve(ok(customer(9))),
      update: () => Promise.resolve(ok(customer(1))),
    }),
    suppliers: ns("suppliers", {
      list: () => Promise.resolve(page<Supplier>([])),
      get: () =>
        Promise.resolve(failure("http", "x", "SUPPLIER_NOT_FOUND", 404)),
      create: () => Promise.resolve(ok(supplier(9))),
      update: () => Promise.resolve(ok(supplier(1))),
    }),
    accounts: ns("accounts", {
      list: () => Promise.resolve(page<Account>([])),
      get: () =>
        Promise.resolve(failure("http", "x", "ACCOUNT_NOT_FOUND", 404)),
      create: () => Promise.resolve(ok(account(9))),
      update: () => Promise.resolve(ok(account(9))),
    }),
    bankAccounts: ns("bankAccounts", {
      list: () => Promise.resolve(page<BankAccount>([])),
      get: () =>
        Promise.resolve(failure("http", "x", "BANK_ACCOUNT_NOT_FOUND", 404)),
      create: () => Promise.resolve(ok(bank(9))),
    }),
    periods: ns("periods", {
      list: () => Promise.resolve(page<AccountingPeriod>([])),
      get: () =>
        Promise.resolve(
          failure("http", "x", "ACCOUNTING_PERIOD_NOT_FOUND", 404),
        ),
      create: () => Promise.resolve(ok(period(9))),
    }),
    accountingSettings: ns("accountingSettings", {
      get: () => Promise.resolve(ok(UNSET)),
      save: () => Promise.resolve(ok({ ...UNSET, configured: true })),
    }),
  } as unknown as {
    [K in keyof MasterData]: {
      [M in keyof MasterData[K]]: ReturnType<typeof vi.fn>;
    };
  };
}

let mounted = 0;
/** Each mount gets its own company id so remembered list context never leaks between tests. */
function mount(
  hash: string,
  data = fakeMasterData(),
  base: Membership = OWNER,
  others: Membership[] = [],
  extra: Partial<Omit<DesktopBridge, "identity">> = {},
) {
  mounted += 1;
  const membership: Membership = {
    ...base,
    id: `${String(mounted).padStart(8, "0")}-0000-4000-8000-000000000000`,
  };
  const memberships = [membership, ...others];
  window.location.hash = hash;
  const identity = fakeIdentity(
    authenticatedSnapshot({ memberships, activeOrganizationId: membership.id }),
  );
  installBridge(
    { ...(data as unknown as Record<string, unknown>), ...extra } as never,
    identity,
  );
  render(<App />);
  return { data, identity, user: userEvent.setup() };
}

const rows = (label: string) =>
  within(screen.getByRole("grid", { name: label }))
    .getAllByRole("row")
    .slice(1);
const dataRows = (label: string) =>
  Array.from(
    screen
      .getByRole("grid", { name: label })
      .querySelectorAll<HTMLTableRowElement>("tr[data-row]"),
  );
const NOT_A_UUID =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

// ---- Customers ------------------------------------------------------------
describe("customers workspace", () => {
  it("lists active customers from the API with no raw ids and remembers nothing typed by the user for the organization", async () => {
    const data = fakeMasterData({
      customers: {
        list: () => Promise.resolve(page([customer(1), customer(2)])),
      },
    });
    mount("#/customers", data);
    expect(
      await screen.findByRole("heading", { name: "Customers" }),
    ).toBeTruthy();
    await waitFor(() =>
      expect(rows("Customers")[0]?.textContent).toContain(
        "Fictional Customer 1",
      ),
    );
    expect(data.customers.list).toHaveBeenLastCalledWith({
      isActive: true,
      limit: 100,
      offset: 0,
    });
    expect(rows("Customers")[0]?.textContent).toContain("C-001");
    expect(document.body.textContent).not.toMatch(NOT_A_UUID);
    expect(screen.getAllByText("2 customers").length).toBeGreaterThan(0);
  });

  it("shows the empty state with a create action, and a retry on failure", async () => {
    const { user, data } = mount("#/customers");
    expect(await screen.findByText("No customers yet")).toBeTruthy();
    expect(
      screen.getAllByRole("button", { name: "New customer" }).length,
    ).toBeGreaterThan(0);
    data.customers.list.mockImplementation(() =>
      Promise.resolve(failure("network", "raw", "NETWORK_ERROR")),
    );
    await user.click(
      screen.getAllByRole("button", { name: "New customer" })[0]!,
    );
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    // A later failure surfaces a retry, never the raw transport text.
    window.location.hash = "#/suppliers";
    await screen.findByRole("heading", { name: "Suppliers" });
    window.location.hash = "#/customers";
    await screen.findByRole("heading", { name: "Customers" });
    expect(await screen.findByRole("button", { name: "Retry" })).toBeTruthy();
    expect(screen.getByText("Customers could not be loaded")).toBeTruthy();
    expect(document.body.textContent).not.toContain("raw");
  });

  it("searches on the server (debounced), filters by status and sorts locally", async () => {
    const data = fakeMasterData({
      customers: {
        list: () => Promise.resolve(page([customer(2), customer(1)])),
      },
    });
    const { user } = mount("#/customers", data);
    await waitFor(() => expect(rows("Customers")).toHaveLength(2));
    await user.type(
      screen.getByRole("searchbox", { name: "Search customers" }),
      "fic",
    );
    await waitFor(() =>
      expect(data.customers.list).toHaveBeenLastCalledWith({
        search: "fic",
        isActive: true,
        limit: 100,
        offset: 0,
      }),
    );
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Status" }),
      "all",
    );
    await waitFor(() =>
      expect(data.customers.list).toHaveBeenLastCalledWith({
        search: "fic",
        limit: 100,
        offset: 0,
      }),
    );
    await user.click(
      within(screen.getByRole("columnheader", { name: /Name/ })).getByRole(
        "button",
      ),
    );
    expect(rows("Customers").map((r) => r.textContent?.slice(0, 20))).toEqual([
      "Fictional Customer 1",
      "Fictional Customer 2",
    ]);
  });

  it("opens a record with a single click on the row, and returns to the list", async () => {
    const data = fakeMasterData({
      customers: {
        list: () => Promise.resolve(page([customer(1)])),
        get: () =>
          Promise.resolve(ok(customer(1, { billingAddress: "1 Test Street" }))),
      },
    });
    const { user } = mount("#/customers", data);
    await waitFor(() => expect(dataRows("Customers")).toHaveLength(1));
    // One click is enough: double-click is an accelerator, never a requirement.
    await user.click(dataRows("Customers")[0]!);
    expect(
      await screen.findByRole("heading", { name: "Fictional Customer 1" }),
    ).toBeTruthy();
    expect(window.location.hash).toBe(`#/customers/${ids(1)}`);
    expect(data.customers.get).toHaveBeenCalledWith(ids(1));
    expect(screen.getByText("Customer code C-001")).toBeTruthy();
    expect(screen.getByText("1 Test Street")).toBeTruthy();
    expect(screen.getByRole("main").textContent).not.toMatch(NOT_A_UUID);
    await user.click(screen.getByRole("button", { name: /Customers/ }));
    expect(
      await screen.findByRole("heading", { name: "Customers" }),
    ).toBeTruthy();
    expect(window.location.hash).toBe("#/customers");
  });

  it("creates a customer with validation, maps a code conflict to the field and opens the new record", async () => {
    const data = fakeMasterData({
      customers: { get: () => Promise.resolve(ok(customer(9))) },
    });
    const { user } = mount("#/customers", data);
    await screen.findByText("No customers yet");
    await user.click(
      screen.getAllByRole("button", { name: "New customer" })[0]!,
    );
    const dialog = await screen.findByRole("dialog", { name: "New customer" });
    // A name is the only thing asked for: the code is assigned by the service.
    await user.click(
      within(dialog).getByRole("button", { name: "Create customer" }),
    );
    expect(within(dialog).getByText("Enter a name.")).toBeTruthy();
    expect(data.customers.create).not.toHaveBeenCalled();
    await user.type(
      within(dialog).getByLabelText(/^Name/),
      "Fictional Customer 9",
    );
    await user.type(within(dialog).getByLabelText(/Email/), "not-an-email");
    await user.click(
      within(dialog).getByRole("button", { name: "Create customer" }),
    );
    expect(
      within(dialog).getByText(/Enter a valid email address/),
    ).toBeTruthy();
    await user.clear(within(dialog).getByLabelText(/Email/));
    await user.type(within(dialog).getByLabelText(/Customer code/), "C-009");
    data.customers.create.mockImplementationOnce(() =>
      Promise.resolve(failure("http", "x", "CUSTOMER_CODE_EXISTS", 409)),
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Create customer" }),
    );
    expect(
      await within(dialog).findByText(
        "A customer with this code already exists.",
      ),
    ).toBeTruthy();
    await user.click(
      within(dialog).getByRole("button", { name: "Create customer" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Fictional Customer 9" }),
    ).toBeTruthy();
    expect(data.customers.create).toHaveBeenLastCalledWith({
      customerCode: "C-009",
      name: "Fictional Customer 9",
      email: null,
      phone: null,
      billingAddress: null,
      taxIdentificationNumber: null,
    });
    expect(JSON.stringify(data.customers.create.mock.calls)).not.toContain(
      "organizationId",
    );
  });

  it("creates a customer with no code at all, leaving the code to the service", async () => {
    const data = fakeMasterData({
      customers: { get: () => Promise.resolve(ok(customer(9))) },
    });
    const { user } = mount("#/customers", data);
    await screen.findByText("No customers yet");
    await user.click(
      screen.getAllByRole("button", { name: "New customer" })[0]!,
    );
    const dialog = await screen.findByRole("dialog", { name: "New customer" });
    await user.type(
      within(dialog).getByLabelText(/^Name/),
      "Fictional Unnumbered Customer",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Create customer" }),
    );
    await waitFor(() => expect(data.customers.create).toHaveBeenCalled());
    // The code is absent from the request, not sent as an empty string.
    const sent = data.customers.create.mock.calls[0]![0] as Record<
      string,
      unknown
    >;
    expect("customerCode" in sent).toBe(false);
    expect(sent.name).toBe("Fictional Unnumbered Customer");
    expect(JSON.stringify(data.customers.create.mock.calls)).not.toContain(
      "organizationId",
    );
  });

  it("edits and deactivates a customer from the record, with confirmation", async () => {
    let current = customer(1);
    const data = fakeMasterData({
      customers: {
        get: () => Promise.resolve(ok(current)),
        update: (input: { id: string; changes: Partial<Customer> }) => {
          current = { ...current, ...input.changes };
          return Promise.resolve(ok(current));
        },
      },
    });
    const { user } = mount(`#/customers/${ids(1)}`, data);
    await screen.findByRole("heading", { name: "Fictional Customer 1" });
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit customer" });
    expect(
      (within(dialog).getByLabelText(/Customer code/) as HTMLInputElement)
        .disabled,
    ).toBe(true);
    await user.clear(within(dialog).getByLabelText(/Phone/));
    await user.type(within(dialog).getByLabelText(/Phone/), "0100 000 000");
    await user.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(data.customers.update).toHaveBeenLastCalledWith({
      id: ids(1),
      changes: expect.objectContaining({ phone: "0100 000 000" }),
    });
    expect(await screen.findByText("0100 000 000")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Deactivate" }));
    const confirm = await screen.findByRole("dialog", {
      name: "Deactivate Fictional Customer 1?",
    });
    expect(within(confirm).getByText(/Nothing is deleted/)).toBeTruthy();
    await user.click(
      within(confirm).getByRole("button", { name: "Deactivate" }),
    );
    expect(data.customers.update).toHaveBeenLastCalledWith({
      id: ids(1),
      changes: { isActive: false },
    });
    expect(
      await screen.findByRole("button", { name: "Reactivate" }),
    ).toBeTruthy();
  });

  it("is read-only without the manage permission and hidden without the view permission", async () => {
    const data = fakeMasterData({
      customers: { get: () => Promise.resolve(ok(customer(1))) },
    });
    const { user } = mount(`#/customers/${ids(1)}`, data, VIEWER);
    await screen.findByRole("heading", { name: "Fictional Customer 1" });
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Deactivate" })).toBeNull();
    expect(screen.getByText("Read-only")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /Customers/ }));
    await screen.findByRole("heading", { name: "Customers" });
    expect(screen.queryByRole("button", { name: "New customer" })).toBeNull();
    // Suppliers are not viewable for this role: no link, and the route is denied.
    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(within(nav).queryByText("Suppliers")).toBeNull();
    expect(within(nav).getByRole("button", { name: "Sales" })).toBeTruthy();
    window.location.hash = "#/suppliers";
    expect(await screen.findByText("Not available for your role")).toBeTruthy();
  });

  it("keeps the session on a 403 and shows a permission message instead", async () => {
    const data = fakeMasterData({
      customers: {
        list: () =>
          Promise.resolve(failure("http", "x", "AUTH_FORBIDDEN", 403)),
      },
    });
    mount("#/customers", data);
    expect(await screen.findByText(/permission/)).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Primary" })).toBeTruthy();
    expect(screen.queryByLabelText(/Email/)).toBeNull();
  });

  it("shows a not-found state for a record that no longer exists", async () => {
    mount(`#/customers/${ids(5)}`);
    expect(
      await screen.findByText("This customer could not be found"),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back to list" })).toBeTruthy();
    expect(screen.getByRole("main").textContent).not.toMatch(NOT_A_UUID);
  });

  it("loads a further page on demand", async () => {
    const data = fakeMasterData({
      customers: {
        list: (q: { offset: number }) =>
          Promise.resolve(
            q.offset === 0 ? page([customer(1)], true) : page([customer(2)]),
          ),
      },
    });
    const { user } = mount("#/customers", data);
    await waitFor(() =>
      expect(rows("Customers")[0]?.textContent).toContain(
        "Fictional Customer 1",
      ),
    );
    await user.click(await screen.findByRole("button", { name: "Load more" }));
    await waitFor(() => expect(rows("Customers")).toHaveLength(2));
    expect(data.customers.list).toHaveBeenLastCalledWith({
      isActive: true,
      limit: 100,
      offset: 1,
    });
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });
});

// ---- Suppliers ------------------------------------------------------------
describe("suppliers workspace", () => {
  it("uses the supplier contract (supplierCode, address) end to end", async () => {
    const data = fakeMasterData({
      suppliers: {
        list: () => Promise.resolve(page([supplier(1)])),
        get: () => Promise.resolve(ok(supplier(1))),
      },
    });
    const { user } = mount("#/suppliers", data);
    await waitFor(() =>
      expect(rows("Suppliers")[0]?.textContent).toContain("S-001"),
    );
    await user.dblClick(rows("Suppliers")[0]!);
    await screen.findByRole("heading", { name: "Fictional Supplier 1" });
    expect(screen.getByText("Supplier code S-001")).toBeTruthy();
    expect(screen.getByText("1 Test Street")).toBeTruthy();
    expect(screen.getByText("Address")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit supplier" });
    await user.type(within(dialog).getByLabelText(/Address/), " Extra");
    await user.click(
      within(dialog).getByRole("button", { name: "Save changes" }),
    );
    await waitFor(() =>
      expect(data.suppliers.update).toHaveBeenCalledWith({
        id: ids(1),
        changes: expect.objectContaining({ address: "1 Test Street Extra" }),
      }),
    );
  });
});

// ---- Posting accounts ------------------------------------------------------
describe("control accounts", () => {
  const CHART = [
    account(1, {
      code: "1100",
      name: "Trade receivables",
      accountSubtype: "accounts_receivable",
    }),
    account(2, {
      code: "2000",
      name: "Trade payables",
      accountType: "liability",
      accountSubtype: "accounts_payable",
      normalBalance: "credit",
    }),
    account(3, {
      code: "4000",
      name: "Sales revenue",
      accountType: "revenue",
      accountSubtype: "sales_revenue",
      normalBalance: "credit",
    }),
  ];

  it("explains incomplete posting setup and saves receivable, payable and sales revenue accounts", async () => {
    const data = fakeMasterData({
      accounts: { list: () => Promise.resolve(page(CHART)) },
    });
    const { user } = mount("#/accounts", data);
    expect(
      await screen.findByText(
        /Finish choosing the accounts used by invoices and bills/,
      ),
    ).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Choose accounts" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Posting accounts",
    });
    await user.type(
      within(dialog).getByRole("combobox", { name: "Accounts receivable" }),
      "Trade",
    );
    await user.click(
      await screen.findByRole("option", { name: /Trade receivables/ }),
    );
    await user.type(
      within(dialog).getByRole("combobox", { name: "Accounts payable" }),
      "Trade",
    );
    await user.click(
      await screen.findByRole("option", { name: /Trade payables/ }),
    );
    await user.type(
      within(dialog).getByRole("combobox", { name: "Default sales revenue" }),
      "Sales",
    );
    await user.click(
      await screen.findByRole("option", { name: /Sales revenue/ }),
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Save posting accounts" }),
    );

    await waitFor(() =>
      expect(data.accountingSettings.save).toHaveBeenCalledWith({
        accountsReceivableAccountId: ids(1),
        accountsPayableAccountId: ids(2),
        defaultSalesRevenueAccountId: ids(3),
      }),
    );
    const sent = data.accountingSettings.save.mock.calls[0]![0] as Record<
      string,
      unknown
    >;
    expect("organizationId" in sent).toBe(false);
  });

  it("only offers accounts from the compatible accounting class", async () => {
    const data = fakeMasterData({
      accounts: { list: () => Promise.resolve(page(CHART)) },
    });
    const { user } = mount("#/accounts", data);
    await user.click(
      await screen.findByRole("button", { name: "Choose accounts" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Posting accounts",
    });
    await user.click(
      within(dialog).getByRole("combobox", { name: "Accounts payable" }),
    );
    expect(
      await screen.findByRole("option", { name: /Trade payables/ }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("option", { name: /Trade receivables/ }),
    ).toBeNull();
  });

  it("says nothing when the company has already chosen them", async () => {
    const configured: AccountingSettings = {
      configured: true,
      accountsReceivableAccountId: ids(1),
      accountsPayableAccountId: ids(2),
      receivableCode: "1100",
      receivableName: "Trade receivables",
      payableCode: "2000",
      payableName: "Trade payables",
      defaultSalesRevenueAccountId: ids(3),
      salesRevenueCode: "4000",
      salesRevenueName: "Sales revenue",
    };
    const data = fakeMasterData({
      accounts: { list: () => Promise.resolve(page(CHART)) },
      accountingSettings: { get: () => Promise.resolve(ok(configured)) },
    });
    mount("#/accounts", data);
    await waitFor(() => expect(dataRows("Assets accounts")).toHaveLength(1));
    expect(
      screen.queryByText(
        /Finish choosing the accounts used by invoices and bills/,
      ),
    ).toBeNull();
  });

  it("does not offer the choice to a role that cannot manage accounts", async () => {
    const data = fakeMasterData({
      accounts: { list: () => Promise.resolve(page(CHART)) },
    });
    mount("#/accounts", data, VIEWER);
    await waitFor(() => expect(dataRows("Assets accounts")).toHaveLength(1));
    expect(
      screen.queryByRole("button", { name: "Choose accounts" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Posting accounts" }),
    ).toBeNull();
  });
});

// ---- Chart of accounts ----------------------------------------------------
describe("chart of accounts workspace", () => {
  const CHART = [
    account(1, {
      name: "Cash on hand",
      accountSubtype: "cash",
      isSystemAccount: true,
      isProtected: true,
    }),
    account(2, {
      code: "2000",
      name: "Trade payables",
      accountType: "liability",
      accountSubtype: "accounts_payable",
      normalBalance: "credit",
    }),
    account(3, {
      code: "4000",
      name: "Sales revenue",
      accountType: "revenue",
      accountSubtype: "sales_revenue",
      normalBalance: "credit",
    }),
  ];

  const reportBalance = (value: Account, amount: string): BalanceRow => ({
    id: value.id,
    code: value.code,
    name: value.name,
    accountType: value.accountType,
    normalBalance: value.normalBalance,
    parentAccountId: value.parentAccountId,
    debits: value.normalBalance === "debit" ? amount : "0",
    credits: value.normalBalance === "credit" ? amount : "0",
    debitBalance: value.normalBalance === "debit" ? amount : "0",
    creditBalance: value.normalBalance === "credit" ? amount : "0",
    normalBalanceAmount: amount,
  });

  it("shows one class at a time, switches classes, and never displays internal account codes", async () => {
    const data = fakeMasterData({
      accounts: { list: () => Promise.resolve(page(CHART)) },
    });
    const { user } = mount("#/accounts", data);
    await waitFor(() => expect(dataRows("Assets accounts")).toHaveLength(1));
    expect(dataRows("Assets accounts")[0]?.textContent).toContain(
      "Cash on hand",
    );
    expect(dataRows("Assets accounts")[0]?.textContent).not.toContain("1000");
    expect(data.accounts.list).toHaveBeenLastCalledWith({ limit: 500 });
    await user.click(screen.getByRole("tab", { name: /Liabilities/ }));
    await waitFor(() =>
      expect(dataRows("Liabilities accounts")).toHaveLength(1),
    );
    expect(dataRows("Liabilities accounts")[0]?.textContent).toContain(
      "Trade payables",
    );
    expect(dataRows("Liabilities accounts")[0]?.textContent).not.toContain(
      "2000",
    );
    await user.type(
      screen.getByRole("searchbox", { name: "Search Liabilities" }),
      "2000",
    );
    expect(await screen.findByText("No accounts match")).toBeTruthy();
    expect(dataRows("Liabilities accounts")).toHaveLength(0);
    expect(data.accounts.list).toHaveBeenCalledTimes(1);
  });

  it("shows authoritative whole-class totals for every class regardless of search, status or visible rows", async () => {
    const chart = [
      account(1, { name: "Cash on hand", accountSubtype: "cash" }),
      account(2, {
        name: "Trade payables",
        accountType: "liability",
        normalBalance: "credit",
      }),
      account(3, {
        name: "Owner capital",
        accountType: "equity",
        normalBalance: "credit",
      }),
      account(4, {
        name: "Sales revenue",
        accountType: "revenue",
        normalBalance: "credit",
      }),
      account(5, { name: "Office expense", accountType: "expense" }),
      account(6, {
        name: "Inactive contra asset",
        normalBalance: "credit",
        isActive: false,
      }),
    ];
    const trialRows = [
      reportBalance(chart[0]!, "100"),
      reportBalance(chart[1]!, "40"),
      reportBalance(chart[2]!, "30"),
      reportBalance(chart[3]!, "800"),
      reportBalance(chart[4]!, "200"),
      reportBalance(chart[5]!, "25"),
    ];
    const periodRows = [
      reportBalance(chart[3]!, "80"),
      reportBalance(chart[4]!, "20"),
    ];
    const ledger = fakeLedger();
    ledger.report = vi.fn((request) => {
      const base = {
        currencyCode: "XTS",
        generatedAt: "2026-10-05T00:00:00Z",
        reviewReasons: [],
      };
      if (request.report === "trial-balance")
        return Promise.resolve(
          ok({
            ...base,
            name: "trial-balance",
            data: {
              accounts: trialRows,
              totals: {
                totalDebit: "325",
                totalCredit: "870",
                difference: "-545",
                isBalanced: false,
              },
            },
          }),
        );
      if (request.report === "balance-sheet")
        return Promise.resolve(
          ok({
            ...base,
            name: "balance-sheet",
            data: {
              accounts: trialRows.filter((row) =>
                ["asset", "liability", "equity"].includes(row.accountType),
              ),
              totals: {
                totalAssets: "75",
                totalLiabilities: "40",
                totalEquity: "30",
                liabilitiesAndEquity: "70",
                difference: "5",
                isBalanced: false,
              },
              unclosedRevenueExpenseBalance: "600",
              currentEarningsAddedToEquity: false,
            },
          }),
        );
      return Promise.resolve(
        ok({
          ...base,
          name: "profit-loss",
          data: {
            accounts: periodRows,
            totals: { revenue: "80", expense: "20", netProfit: "60" },
          },
        }),
      );
    }) as never;
    const data = fakeMasterData({
      accounts: { list: () => Promise.resolve(page(chart)) },
    });
    const { user } = mount("#/accounts", data, OWNER, [], { ledger });

    await waitFor(() =>
      expect(
        screen.getByRole("row", { name: /Total Assets 75\.00/ }),
      ).toBeTruthy(),
    );
    expect(dataRows("Assets accounts")).toHaveLength(1);
    expect(
      screen
        .getByRole("row", { name: /Total Assets/ })
        .hasAttribute("data-row"),
    ).toBe(false);
    await user.type(
      screen.getByRole("searchbox", { name: "Search Assets" }),
      "does not exist",
    );
    await screen.findByText("No accounts match");
    expect(
      screen.getByRole("row", { name: /Total Assets 75\.00/ }),
    ).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: /Liabilities/ }));
    expect(
      await screen.findByRole("row", { name: /Total Liabilities 40\.00/ }),
    ).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: /Equity/ }));
    expect(
      await screen.findByRole("row", { name: /Total Equity 30\.00/ }),
    ).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: /Revenue/ }));
    expect(
      await screen.findByRole("row", { name: /Total Revenue 80\.00/ }),
    ).toBeTruthy();
    expect(dataRows("Revenue accounts")[0]?.textContent).toContain("80.00");
    expect(dataRows("Revenue accounts")[0]?.textContent).not.toContain(
      "800.00",
    );
    await user.click(screen.getByRole("tab", { name: /Expenses/ }));
    expect(
      await screen.findByRole("row", { name: /Total Expenses 20\.00/ }),
    ).toBeTruthy();
    expect(ledger.report).toHaveBeenCalledWith(
      expect.objectContaining({ report: "balance-sheet" }),
    );
    expect(ledger.report).toHaveBeenCalledWith(
      expect.objectContaining({ report: "profit-loss" }),
    );
  });

  it("opens a protected account directly into its authoritative ledger activity", async () => {
    const data = fakeMasterData({
      accounts: {
        list: () => Promise.resolve(page(CHART)),
        get: (id: string) =>
          Promise.resolve(ok(CHART.find((a) => a.id === id)!)),
      },
    });
    mount(`#/accounts/${ids(1)}`, data);
    await screen.findByRole("heading", { name: "Cash on hand" });
    expect(
      screen.getByRole("heading", { name: "Current ledger balance" }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Transactions" })).toBeTruthy();
    expect(
      screen.getByText(/Protected account used by the accounting system/),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.getByRole("main").textContent).not.toMatch(NOT_A_UUID);
  });

  it("requests and renders only the selected account's ledger lines with journal links", async () => {
    const ledger = fakeLedger();
    ledger.report = vi.fn((request) => {
      if (request.report === "trial-balance")
        return Promise.resolve(
          ok({
            name: "trial-balance",
            currencyCode: "XTS",
            generatedAt: "2026-10-04T00:00:00Z",
            reviewReasons: [],
            data: {
              accounts: [
                {
                  id: ids(2),
                  code: "2000",
                  name: "Trade payables",
                  accountType: "liability" as const,
                  normalBalance: "credit" as const,
                  parentAccountId: null,
                  debits: "0",
                  credits: "250",
                  debitBalance: "0",
                  creditBalance: "250",
                  normalBalanceAmount: "250",
                },
              ],
              totals: {
                totalDebit: "250",
                totalCredit: "250",
                difference: "0",
                isBalanced: true,
              },
            },
          }),
        );
      return Promise.resolve(
        ok({
          name: "general-ledger",
          currencyCode: "XTS",
          generatedAt: "2026-10-04T00:00:00Z",
          reviewReasons: [],
          data: {
            rows: [
              {
                id: ids(7),
                journalId: ids(8),
                accountId: ids(2),
                accountCode: "2000",
                accountName: "Trade payables",
                reportDate: "2026-10-03",
                entryNumber: "JV-17",
                reference: "BILL-17",
                description: "Supplier bill",
                sourceType: "bill",
                sourceId: ids(9),
                debit: "0",
                credit: "250",
                runningBalance: "250",
              },
            ],
            summaries: [
              {
                accountId: ids(2),
                openingBalance: "0",
                closingBalance: "250",
                debits: "0",
                credits: "250",
                totalRows: 1,
              },
            ],
            totalRows: 1,
          },
        }),
      );
    }) as never;
    const data = fakeMasterData({
      accounts: {
        list: () => Promise.resolve(page(CHART)),
        get: () => Promise.resolve(ok(CHART[1]!)),
      },
    });
    mount(`#/accounts/${ids(2)}`, data, OWNER, [], { ledger });
    await screen.findByRole("heading", { name: "Trade payables" });
    const line = await screen.findByRole("link", { name: "BILL-17" });
    expect(line.getAttribute("href")).toBe(`#/journal/${ids(8)}`);
    expect(rows("Transactions for Trade payables")).toHaveLength(1);
    expect(ledger.report).toHaveBeenCalledWith(
      expect.objectContaining({
        report: "general-ledger",
        accountId: ids(2),
        limit: 100,
        offset: 0,
      }),
    );
  });

  it("creates a custom account without asking for a code or normal balance", async () => {
    const data = fakeMasterData({
      accounts: {
        list: () => Promise.resolve(page(CHART)),
        get: () => Promise.resolve(ok(account(9))),
      },
    });
    const { user } = mount("#/accounts", data);
    await waitFor(() => expect(dataRows("Assets accounts")).toHaveLength(1));
    await user.click(screen.getByRole("button", { name: "New account" }));
    const dialog = await screen.findByRole("dialog", { name: "New account" });
    expect(within(dialog).queryByLabelText(/Account code/)).toBeNull();
    expect(within(dialog).queryByLabelText(/Normal balance/)).toBeNull();
    await user.type(
      within(dialog).getByLabelText(/Account name/),
      "Consulting income",
    );
    await user.selectOptions(
      within(dialog).getByRole("combobox", { name: "Category" }),
      "revenue",
    );
    await user.selectOptions(
      within(dialog).getByRole("combobox", { name: "Type" }),
      "service_revenue",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Create account" }),
    );
    await screen.findByRole("heading", { name: "Ledger 9" });
    expect(data.accounts.create).toHaveBeenLastCalledWith({
      name: "Consulting income",
      accountType: "revenue",
      accountSubtype: "service_revenue",
      parentAccountId: null,
      description: null,
    });
  });

  describe("grouped by type", () => {
    const ASSETS = [
      account(11, { name: "Delivery van", accountSubtype: "fixed_asset" }),
      account(12, { name: "Petty cash", accountSubtype: "cash" }),
      account(13, { name: "Main bank", accountSubtype: "bank" }),
      account(14, { name: "Second bank", accountSubtype: "bank" }),
      account(15, { name: "Unsorted asset", accountSubtype: null }),
    ];
    const balances: Record<string, string> = {
      "Delivery van": "500",
      "Petty cash": "10",
      "Main bank": "20.25",
      "Second bank": "0.75",
      "Unsorted asset": "5",
    };
    const ledgerWithBalances = () => {
      const ledger = fakeLedger();
      const rows = ASSETS.map((value) =>
        reportBalance(value, balances[value.name]!),
      );
      ledger.report = vi.fn((request) => {
        const base = {
          currencyCode: "XTS",
          generatedAt: "2026-10-05T00:00:00Z",
          reviewReasons: [],
        };
        if (request.report === "balance-sheet")
          return Promise.resolve(
            ok({
              ...base,
              name: "balance-sheet",
              data: {
                accounts: rows,
                totals: {
                  totalAssets: "536",
                  totalLiabilities: "0",
                  totalEquity: "0",
                  liabilitiesAndEquity: "0",
                  difference: "536",
                  isBalanced: false,
                },
                unclosedRevenueExpenseBalance: "0",
                currentEarningsAddedToEquity: false,
              },
            }),
          );
        if (request.report === "profit-loss")
          return Promise.resolve(
            ok({
              ...base,
              name: "profit-loss",
              data: {
                accounts: [],
                totals: { revenue: "0", expense: "0", netProfit: "0" },
              },
            }),
          );
        return Promise.resolve(
          ok({
            ...base,
            name: "trial-balance",
            data: {
              accounts: rows,
              totals: {
                totalDebit: "536",
                totalCredit: "0",
                difference: "536",
                isBalanced: false,
              },
            },
          }),
        );
      }) as never;
      return ledger;
    };
    const grid = () => screen.getByRole("grid", { name: "Assets accounts" });
    const groupNames = () =>
      Array.from(
        grid().querySelectorAll(".table__group-row .table__group-name"),
      ).map((cell) => cell.textContent);

    it("lists each type under Current / Non-current headings in balance sheet order, with subtotals of its rows", async () => {
      const data = fakeMasterData({
        accounts: { list: () => Promise.resolve(page(ASSETS)) },
      });
      const { user } = mount("#/accounts", data, OWNER, [], {
        ledger: ledgerWithBalances(),
      });
      await waitFor(() => expect(dataRows("Assets accounts")).toHaveLength(5));

      expect(groupNames()).toEqual([
        "Cash",
        "Bank",
        "Accounts receivable",
        "Inventory",
        "Other current asset",
        "Fixed asset",
        "No type set",
      ]);
      expect(
        Array.from(grid().querySelectorAll(".table__section-row")).map(
          (row) => row.textContent,
        ),
      ).toEqual(["Current assets", "Non-current assets", "Other"]);
      // Rows sit under their own type, name order within it.
      expect(
        dataRows("Assets accounts").map(
          (row) => row.querySelector("td")?.textContent,
        ),
      ).toEqual([
        "Petty cash",
        "Main bank",
        "Second bank",
        "Delivery van",
        "Unsorted asset",
      ]);
      // The type is the heading; the table no longer repeats it per row.
      expect(
        within(grid())
          .getAllByRole("columnheader")
          .map((cell) => cell.textContent),
      ).toEqual(["Account", "Balance"]);
      // Subtotals add the listed rows exactly; empty types show none.
      await waitFor(() =>
        expect(
          grid().querySelector("[data-group=bank] .table__group-summary")
            ?.textContent,
        ).toBe("21.00"),
      );
      expect(
        grid().querySelector("[data-group=fixed_asset] .table__group-summary")
          ?.textContent,
      ).toBe("500.00");
      expect(
        grid().querySelector("[data-group=inventory] .table__group-summary"),
      ).toBeNull();
      expect(
        screen.getByRole("row", { name: /Total Assets 536\.00/ }),
      ).toBeTruthy();

      // Arrow keys move through the accounts in the order shown.
      dataRows("Assets accounts")[0]!.focus();
      await user.keyboard("{ArrowDown}");
      expect(document.activeElement?.textContent).toContain("Main bank");
      await user.keyboard("{ArrowDown}{ArrowDown}");
      expect(document.activeElement?.textContent).toContain("Delivery van");
    });

    it("adds an account from its type's heading with that type already chosen", async () => {
      const data = fakeMasterData({
        accounts: {
          list: () => Promise.resolve(page(ASSETS)),
          get: () => Promise.resolve(ok(account(19))),
        },
      });
      const { user } = mount("#/accounts", data, OWNER, [], {
        ledger: ledgerWithBalances(),
      });
      await waitFor(() => expect(dataRows("Assets accounts")).toHaveLength(5));
      // Empty types keep their heading so an account can be added there.
      await user.click(
        screen.getByRole("button", { name: "Add inventory account" }),
      );
      const dialog = await screen.findByRole("dialog", { name: "New account" });
      expect(
        (
          within(dialog).getByRole("combobox", {
            name: "Category",
          }) as HTMLSelectElement
        ).value,
      ).toBe("asset");
      expect(
        (within(dialog).getByRole("combobox", { name: "Type" }) as HTMLSelectElement)
          .value,
      ).toBe("inventory");
      await user.type(within(dialog).getByLabelText(/Account name/), "Stock");
      await user.click(
        within(dialog).getByRole("button", { name: "Create account" }),
      );
      await screen.findByRole("heading", { name: "Ledger 19" });
      expect(data.accounts.create).toHaveBeenLastCalledWith({
        name: "Stock",
        accountType: "asset",
        accountSubtype: "inventory",
        parentAccountId: null,
        description: null,
      });
    });

    it("shows only matching types while searching, and no Add buttons", async () => {
      const data = fakeMasterData({
        accounts: { list: () => Promise.resolve(page(ASSETS)) },
      });
      const { user } = mount("#/accounts", data, OWNER, [], {
        ledger: ledgerWithBalances(),
      });
      await waitFor(() => expect(dataRows("Assets accounts")).toHaveLength(5));
      expect(
        within(grid()).getAllByRole("button", { name: /^Add .* account$/ }),
      ).toHaveLength(6);
      await user.type(
        screen.getByRole("searchbox", { name: "Search Assets" }),
        "bank",
      );
      await waitFor(() => expect(dataRows("Assets accounts")).toHaveLength(2));
      expect(groupNames()).toEqual(["Bank"]);
      expect(
        within(grid()).queryAllByRole("button", { name: /^Add .* account$/ }),
      ).toHaveLength(0);
    });

    it("offers no Add buttons to a role that cannot manage accounts", async () => {
      const data = fakeMasterData({
        accounts: { list: () => Promise.resolve(page(ASSETS)) },
      });
      mount("#/accounts", data, VIEWER, [], { ledger: ledgerWithBalances() });
      await waitFor(() => expect(dataRows("Assets accounts")).toHaveLength(5));
      expect(groupNames()).toContain("Inventory");
      expect(
        within(grid()).queryAllByRole("button", { name: /^Add .* account$/ }),
      ).toHaveLength(0);
    });
  });
});

// ---- Bank accounts --------------------------------------------------------
describe("bank accounts workspace", () => {
  it("lists bank accounts with masked numbers and ledger labels and opens a record", async () => {
    const data = fakeMasterData({
      bankAccounts: {
        list: () => Promise.resolve(page([bank(1)])),
        get: () => Promise.resolve(ok(bank(1))),
      },
      accounts: { get: () => Promise.resolve(ok(account(1))) },
    });
    const { user } = mount("#/bank-accounts", data);
    // The table shows a loading row first; wait for the real one.
    await waitFor(() =>
      expect(rows("Bank accounts")[0]?.textContent).toContain("****1111"),
    );
    expect(rows("Bank accounts")[0]?.textContent).toContain("1000");
    await user.dblClick(rows("Bank accounts")[0]!);
    await screen.findByRole("heading", { name: "Operating 1" });
    expect(
      await screen.findByRole("link", { name: /1000.*Ledger 1.*Asset/ }),
    ).toBeTruthy();
    expect(screen.getByRole("main").textContent).not.toMatch(NOT_A_UUID);
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });

  it("requires a ledger account and points to the chart when none exist", async () => {
    const { user } = mount("#/bank-accounts");
    await screen.findByText("No bank accounts yet");
    await user.click(
      screen.getAllByRole("button", { name: "New bank account" })[0]!,
    );
    const dialog = await screen.findByRole("dialog", {
      name: "New bank account",
    });
    expect(
      await within(dialog).findByText("No ledger accounts are available"),
    ).toBeTruthy();
    await user.click(
      within(dialog).getByRole("button", { name: "Go to Chart of accounts" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Chart of accounts" }),
    ).toBeTruthy();
  });

  it("creates a bank account linked to a chosen ledger account", async () => {
    const data = fakeMasterData({
      accounts: { list: () => Promise.resolve(page([account(1)])) },
      bankAccounts: { get: () => Promise.resolve(ok(bank(9))) },
    });
    const { user } = mount("#/bank-accounts", data);
    await screen.findByText("No bank accounts yet");
    await user.click(
      screen.getAllByRole("button", { name: "New bank account" })[0]!,
    );
    const dialog = await screen.findByRole("dialog", {
      name: "New bank account",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Create bank account" }),
    );
    expect(within(dialog).getByText("Enter the account name.")).toBeTruthy();
    await user.type(
      within(dialog).getByLabelText(/Account name/),
      "Operating 9",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Create bank account" }),
    );
    expect(within(dialog).getByText(/Choose the ledger account/)).toBeTruthy();
    await user.type(
      within(dialog).getByRole("combobox", { name: "Ledger account" }),
      "1000",
    );
    await user.click(await screen.findByRole("option", { name: /1000/ }));
    await user.type(
      within(dialog).getByLabelText(/Account number/),
      "12345678",
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Create bank account" }),
    );
    await screen.findByRole("heading", { name: "Operating 9" });
    expect(data.bankAccounts.create).toHaveBeenLastCalledWith({
      accountName: "Operating 9",
      bankName: null,
      accountNumber: "12345678",
      ledgerAccountId: ids(1),
    });
  });
});

// ---- Accounting periods ---------------------------------------------------
describe("accounting periods workspace", () => {
  it("lists periods newest first as the API orders them, with status filter and record view", async () => {
    const data = fakeMasterData({
      periods: {
        list: () =>
          Promise.resolve(page([period(3, "open"), period(2, "closed")])),
        get: () => Promise.resolve(ok(period(3))),
      },
    });
    const { user } = mount("#/periods", data);
    await waitFor(() => expect(rows("Accounting periods")).toHaveLength(2));
    expect(rows("Accounting periods")[0]?.textContent).toContain("Period 3");
    expect(rows("Accounting periods")[1]?.textContent).toContain("Closed");
    expect(screen.getByText(/newest first/)).toBeTruthy();
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Status" }),
      "open",
    );
    await waitFor(() =>
      expect(data.periods.list).toHaveBeenLastCalledWith({
        limit: 200,
        status: "open",
      }),
    );
    await user.dblClick(rows("Accounting periods")[0]!);
    await screen.findByRole("heading", { name: "Period 3" });
    expect(screen.getByText(/period-close process/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Close/ })).toBeNull();
  });

  it("creates a period with date validation and reports duplicate names", async () => {
    const data = fakeMasterData({
      periods: { get: () => Promise.resolve(ok(period(9))) },
    });
    const { user } = mount("#/periods", data);
    await screen.findByText("No accounting periods yet");
    await user.click(screen.getAllByRole("button", { name: "New period" })[0]!);
    const dialog = await screen.findByRole("dialog", {
      name: "New accounting period",
    });
    await user.type(within(dialog).getByLabelText(/Period name/), "Period 9");
    await user.type(within(dialog).getByLabelText(/Start date/), "2026-02-01");
    await user.type(within(dialog).getByLabelText(/End date/), "2026-01-31");
    await user.click(
      within(dialog).getByRole("button", { name: "Create period" }),
    );
    expect(
      within(dialog).getByText("End date must be on or after the start date."),
    ).toBeTruthy();
    expect(data.periods.create).not.toHaveBeenCalled();
    await user.clear(within(dialog).getByLabelText(/End date/));
    await user.type(within(dialog).getByLabelText(/End date/), "2026-02-28");
    data.periods.create.mockImplementationOnce(() =>
      Promise.resolve(
        failure("http", "x", "ACCOUNTING_PERIOD_NAME_EXISTS", 409),
      ),
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Create period" }),
    );
    expect(await within(dialog).findByText(/already/)).toBeTruthy();
    await user.click(
      within(dialog).getByRole("button", { name: "Create period" }),
    );
    await screen.findByRole("heading", { name: "Period 9" });
    expect(data.periods.create).toHaveBeenLastCalledWith({
      name: "Period 9",
      startDate: "2026-02-01",
      endDate: "2026-02-28",
    });
  });
});

// ---- Organization scoping -------------------------------------------------
describe("organization scoping", () => {
  it("remounts the workspace and reloads with no carried-over rows when the company changes", async () => {
    const OTHER: Membership = {
      ...MEMBERSHIP_B,
      permissions: OWNER.permissions,
    };
    let active: string | null = null;
    const data = fakeMasterData({
      customers: {
        list: () =>
          Promise.resolve(
            page(active !== OTHER.id ? [customer(1)] : [customer(2)]),
          ),
      },
    });
    const { user, identity } = mount("#/customers", data, OWNER, [OTHER]);
    const own = identity.getState.mock.results[0]!;
    void own;
    const OWN = (await identity.getState()).memberships[0]!;
    await waitFor(() => expect(rows("Customers")).toHaveLength(1));
    await user.type(
      screen.getByRole("searchbox", { name: "Search customers" }),
      "fic",
    );
    identity.selectOrganization.mockImplementation((organizationId: string) => {
      active = organizationId;
      return Promise.resolve(
        ok(
          authenticatedSnapshot({
            version: 9,
            memberships: [OWN, OTHER],
            activeOrganizationId: organizationId,
          }),
        ),
      );
    });
    await act(async () => {
      identity.push(
        authenticatedSnapshot({
          version: 9,
          memberships: [OWN, OTHER],
          activeOrganizationId: OTHER.id,
        }),
      );
      active = OTHER.id;
    });
    await waitFor(() =>
      expect(rows("Customers")[0]?.textContent).toContain(
        "Fictional Customer 2",
      ),
    );
    expect(screen.queryByText("Fictional Customer 1")).toBeNull();
    // The search box was remounted with the new company's (empty) context.
    expect(
      (
        screen.getByRole("searchbox", {
          name: "Search customers",
        }) as HTMLInputElement
      ).value,
    ).toBe("");
    expect(JSON.stringify(data.customers.list.mock.calls)).not.toContain(
      "organizationId",
    );
  });
});
