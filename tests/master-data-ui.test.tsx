import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "../src/renderer/app/App";
import type { Membership } from "../src/shared/identity.types";
import type { DesktopBridge, Result } from "../src/shared/ipc.types";
import type { Account, AccountingPeriod, BankAccount, Customer, Page, Supplier } from "../src/shared/master-data.types";
import { MEMBERSHIP_A, MEMBERSHIP_B, authenticatedSnapshot, failure, fakeIdentity, installBridge } from "./helpers";

// ---- Fixtures (clearly fictional) -----------------------------------------
const ALL_MASTER_DATA = [
  "customers.view", "customers.manage", "suppliers.view", "suppliers.manage", "accounts.view", "accounts.manage",
  "bank_accounts.view", "bank_accounts.manage", "periods.view", "periods.manage",
];
const OWNER: Membership = { ...MEMBERSHIP_A, permissions: [...MEMBERSHIP_A.permissions, ...ALL_MASTER_DATA] };
const VIEWER: Membership = { ...MEMBERSHIP_B, permissions: ["organization.view", "customers.view", "accounts.view"] };
const ids = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;

const customer = (n: number, over: Partial<Customer> = {}): Customer => ({
  id: ids(n), customerCode: `C-00${n}`, name: `Fictional Customer ${n}`, email: `c${n}@example.test`, phone: null,
  billingAddress: null, taxIdentificationNumber: null, currencyCode: "XTS", isActive: true, ...over,
});
const supplier = (n: number): Supplier => ({
  id: ids(n), supplierCode: `S-00${n}`, name: `Fictional Supplier ${n}`, email: null, phone: null, address: `${n} Test Street`,
  taxIdentificationNumber: null, currencyCode: "XTS", isActive: true,
});
const account = (n: number, over: Partial<Account> = {}): Account => ({
  id: ids(n), code: `${n}000`, name: `Ledger ${n}`, accountType: "asset", accountSubtype: null, normalBalance: "debit",
  parentAccountId: null, description: null, isSystemAccount: false, isActive: true, ...over,
});
const bank = (n: number): BankAccount => ({
  id: ids(n), accountName: `Operating ${n}`, bankName: "Fictional Bank", accountNumberMasked: `****${n}${n}${n}${n}`, currencyCode: "XTS",
  ledgerAccountId: ids(1), isActive: true, ledgerAccountCode: "1000", ledgerAccountName: "Ledger 1",
});
const period = (n: number, status: AccountingPeriod["status"] = "open"): AccountingPeriod => ({
  id: ids(n), name: `Period ${n}`, startDate: `2026-0${n}-01`, endDate: `2026-0${n}-28`, status,
});

const page = <T,>(items: T[], hasMore = false): Result<Page<T>> => ({ ok: true, data: { items, limit: 100, offset: 0, hasMore } });
const ok = <T,>(data: T): Result<T> => ({ ok: true, data });

type MasterData = Pick<DesktopBridge, "customers" | "suppliers" | "accounts" | "bankAccounts" | "periods">;

/** Master-data namespaces backed by spies; each answers with the fixtures given. */
function fakeMasterData(over: { [K in keyof MasterData]?: Partial<MasterData[K]> } = {}) {
  const ns = <K extends keyof MasterData>(key: K, base: Record<string, unknown>) =>
    Object.fromEntries(Object.entries({ ...base, ...(over[key] ?? {}) }).map(([k, fn]) => [k, vi.fn(fn as never)]));
  return {
    customers: ns("customers", { list: () => Promise.resolve(page<Customer>([])), get: () => Promise.resolve(failure("http", "x", "CUSTOMER_NOT_FOUND", 404)), create: () => Promise.resolve(ok(customer(9))), update: () => Promise.resolve(ok(customer(1))) }),
    suppliers: ns("suppliers", { list: () => Promise.resolve(page<Supplier>([])), get: () => Promise.resolve(failure("http", "x", "SUPPLIER_NOT_FOUND", 404)), create: () => Promise.resolve(ok(supplier(9))), update: () => Promise.resolve(ok(supplier(1))) }),
    accounts: ns("accounts", { list: () => Promise.resolve(page<Account>([])), get: () => Promise.resolve(failure("http", "x", "ACCOUNT_NOT_FOUND", 404)), create: () => Promise.resolve(ok(account(9))) }),
    bankAccounts: ns("bankAccounts", { list: () => Promise.resolve(page<BankAccount>([])), get: () => Promise.resolve(failure("http", "x", "BANK_ACCOUNT_NOT_FOUND", 404)), create: () => Promise.resolve(ok(bank(9))) }),
    periods: ns("periods", { list: () => Promise.resolve(page<AccountingPeriod>([])), get: () => Promise.resolve(failure("http", "x", "ACCOUNTING_PERIOD_NOT_FOUND", 404)), create: () => Promise.resolve(ok(period(9))) }),
  } as unknown as { [K in keyof MasterData]: { [M in keyof MasterData[K]]: ReturnType<typeof vi.fn> } };
}

let mounted = 0;
/** Each mount gets its own company id so remembered list context never leaks between tests. */
function mount(hash: string, data = fakeMasterData(), base: Membership = OWNER, others: Membership[] = []) {
  mounted += 1;
  const membership: Membership = { ...base, id: `${String(mounted).padStart(8, "0")}-0000-4000-8000-000000000000` };
  const memberships = [membership, ...others];
  window.location.hash = hash;
  const identity = fakeIdentity(authenticatedSnapshot({ memberships, activeOrganizationId: membership.id }));
  installBridge(data as never, identity);
  render(<App />);
  return { data, identity, user: userEvent.setup() };
}

const rows = (label: string) => within(screen.getByRole("grid", { name: label })).getAllByRole("row").slice(1);
const NOT_A_UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

// ---- Customers ------------------------------------------------------------
describe("customers workspace", () => {
  it("lists active customers from the API with no raw ids and remembers nothing typed by the user for the organization", async () => {
    const data = fakeMasterData({ customers: { list: () => Promise.resolve(page([customer(1), customer(2)])) } });
    mount("#/customers", data);
    expect(await screen.findByRole("heading", { name: "Customers" })).toBeTruthy();
    await waitFor(() => expect(rows("Customers")).toHaveLength(2));
    expect(data.customers.list).toHaveBeenLastCalledWith({ isActive: true, limit: 100, offset: 0 });
    expect(rows("Customers")[0]?.textContent).toContain("Fictional Customer 1");
    expect(rows("Customers")[0]?.textContent).toContain("C-001");
    expect(document.body.textContent).not.toMatch(NOT_A_UUID);
    expect(screen.getAllByText("2 customers").length).toBeGreaterThan(0);
  });

  it("shows the empty state with a create action, and a retry on failure", async () => {
    const { user, data } = mount("#/customers");
    expect(await screen.findByText("No customers yet")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "New customer" }).length).toBeGreaterThan(0);
    data.customers.list.mockImplementation(() => Promise.resolve(failure("network", "raw", "NETWORK_ERROR")));
    await user.click(screen.getAllByRole("button", { name: "New customer" })[0]!);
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
    const data = fakeMasterData({ customers: { list: () => Promise.resolve(page([customer(2), customer(1)])) } });
    const { user } = mount("#/customers", data);
    await waitFor(() => expect(rows("Customers")).toHaveLength(2));
    await user.type(screen.getByRole("searchbox", { name: "Search customers" }), "fic");
    await waitFor(() => expect(data.customers.list).toHaveBeenLastCalledWith({ search: "fic", isActive: true, limit: 100, offset: 0 }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Status" }), "all");
    await waitFor(() => expect(data.customers.list).toHaveBeenLastCalledWith({ search: "fic", limit: 100, offset: 0 }));
    await user.click(within(screen.getByRole("columnheader", { name: /Name/ })).getByRole("button"));
    expect(rows("Customers").map((r) => r.textContent?.slice(0, 20))).toEqual(["Fictional Customer 1", "Fictional Customer 2"]);
  });

  it("opens a record from the list (Enter or Open) and returns to the list", async () => {
    const data = fakeMasterData({
      customers: { list: () => Promise.resolve(page([customer(1)])), get: () => Promise.resolve(ok(customer(1, { billingAddress: "1 Test Street" }))) },
    });
    const { user } = mount("#/customers", data);
    await waitFor(() => expect(rows("Customers")).toHaveLength(1));
    await user.click(rows("Customers")[0]!);
    await waitFor(() => expect(rows("Customers")[0]?.getAttribute("aria-selected")).toBe("true"));
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("heading", { name: "Fictional Customer 1" })).toBeTruthy();
    expect(window.location.hash).toBe(`#/customers/${ids(1)}`);
    expect(data.customers.get).toHaveBeenCalledWith(ids(1));
    expect(screen.getByText("Customer code C-001")).toBeTruthy();
    expect(screen.getByText("1 Test Street")).toBeTruthy();
    expect(screen.getByRole("main").textContent).not.toMatch(NOT_A_UUID);
    await user.click(screen.getByRole("button", { name: /Customers/ }));
    expect(await screen.findByRole("heading", { name: "Customers" })).toBeTruthy();
    expect(window.location.hash).toBe("#/customers");
  });

  it("creates a customer with validation, maps a code conflict to the field and opens the new record", async () => {
    const data = fakeMasterData({ customers: { get: () => Promise.resolve(ok(customer(9))) } });
    const { user } = mount("#/customers", data);
    await screen.findByText("No customers yet");
    await user.click(screen.getAllByRole("button", { name: "New customer" })[0]!);
    const dialog = await screen.findByRole("dialog", { name: "New customer" });
    await user.click(within(dialog).getByRole("button", { name: "Create customer" }));
    expect(within(dialog).getByText("Enter a customer code.")).toBeTruthy();
    expect(data.customers.create).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText(/Customer code/), "C-009");
    await user.type(within(dialog).getByLabelText(/^Name/), "Fictional Customer 9");
    await user.type(within(dialog).getByLabelText(/Email/), "not-an-email");
    await user.click(within(dialog).getByRole("button", { name: "Create customer" }));
    expect(within(dialog).getByText(/Enter a valid email address/)).toBeTruthy();
    await user.clear(within(dialog).getByLabelText(/Email/));
    data.customers.create.mockImplementationOnce(() => Promise.resolve(failure("http", "x", "CUSTOMER_CODE_EXISTS", 409)));
    await user.click(within(dialog).getByRole("button", { name: "Create customer" }));
    expect(await within(dialog).findByText("A customer with this code already exists.")).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Create customer" }));
    expect(await screen.findByRole("heading", { name: "Fictional Customer 9" })).toBeTruthy();
    expect(data.customers.create).toHaveBeenLastCalledWith({ customerCode: "C-009", name: "Fictional Customer 9", email: null, phone: null, billingAddress: null, taxIdentificationNumber: null });
    expect(JSON.stringify(data.customers.create.mock.calls)).not.toContain("organizationId");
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
    expect((within(dialog).getByLabelText(/Customer code/) as HTMLInputElement).disabled).toBe(true);
    await user.clear(within(dialog).getByLabelText(/Phone/));
    await user.type(within(dialog).getByLabelText(/Phone/), "0100 000 000");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(data.customers.update).toHaveBeenLastCalledWith({ id: ids(1), changes: expect.objectContaining({ phone: "0100 000 000" }) });
    expect(await screen.findByText("0100 000 000")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Deactivate" }));
    const confirm = await screen.findByRole("dialog", { name: "Deactivate Fictional Customer 1?" });
    expect(within(confirm).getByText(/Nothing is deleted/)).toBeTruthy();
    await user.click(within(confirm).getByRole("button", { name: "Deactivate" }));
    expect(data.customers.update).toHaveBeenLastCalledWith({ id: ids(1), changes: { isActive: false } });
    expect(await screen.findByRole("button", { name: "Reactivate" })).toBeTruthy();
  });

  it("is read-only without the manage permission and hidden without the view permission", async () => {
    const data = fakeMasterData({ customers: { get: () => Promise.resolve(ok(customer(1))) } });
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
    expect(within(nav).queryByRole("link", { name: "Suppliers" })).toBeNull();
    expect(within(nav).getByRole("link", { name: "Customers" })).toBeTruthy();
    window.location.hash = "#/suppliers";
    expect(await screen.findByText("Not available for your role")).toBeTruthy();
  });

  it("keeps the session on a 403 and shows a permission message instead", async () => {
    const data = fakeMasterData({ customers: { list: () => Promise.resolve(failure("http", "x", "AUTH_FORBIDDEN", 403)) } });
    mount("#/customers", data);
    expect(await screen.findByText(/permission/)).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Primary" })).toBeTruthy();
    expect(screen.queryByLabelText(/Email/)).toBeNull();
  });

  it("shows a not-found state for a record that no longer exists", async () => {
    mount(`#/customers/${ids(5)}`);
    expect(await screen.findByText("This customer could not be found")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back to list" })).toBeTruthy();
    expect(screen.getByRole("main").textContent).not.toMatch(NOT_A_UUID);
  });

  it("loads a further page on demand", async () => {
    const data = fakeMasterData({
      customers: {
        list: (q: { offset: number }) => Promise.resolve(q.offset === 0 ? page([customer(1)], true) : page([customer(2)])),
      },
    });
    const { user } = mount("#/customers", data);
    await waitFor(() => expect(rows("Customers")).toHaveLength(1));
    await user.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() => expect(rows("Customers")).toHaveLength(2));
    expect(data.customers.list).toHaveBeenLastCalledWith({ isActive: true, limit: 100, offset: 1 });
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });
});

// ---- Suppliers ------------------------------------------------------------
describe("suppliers workspace", () => {
  it("uses the supplier contract (supplierCode, address) end to end", async () => {
    const data = fakeMasterData({ suppliers: { list: () => Promise.resolve(page([supplier(1)])), get: () => Promise.resolve(ok(supplier(1))) } });
    const { user } = mount("#/suppliers", data);
    await waitFor(() => expect(rows("Suppliers")).toHaveLength(1));
    expect(rows("Suppliers")[0]?.textContent).toContain("S-001");
    await user.dblClick(rows("Suppliers")[0]!);
    await screen.findByRole("heading", { name: "Fictional Supplier 1" });
    expect(screen.getByText("Supplier code S-001")).toBeTruthy();
    expect(screen.getByText("1 Test Street")).toBeTruthy();
    expect(screen.getByText("Address")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit supplier" });
    await user.type(within(dialog).getByLabelText(/Address/), " Extra");
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(data.suppliers.update).toHaveBeenCalledWith({ id: ids(1), changes: expect.objectContaining({ address: "1 Test Street Extra" }) }));
  });
});

// ---- Chart of accounts ----------------------------------------------------
describe("chart of accounts workspace", () => {
  const CHART = [account(1, { isSystemAccount: true }), account(2, { code: "2000", accountType: "liability", normalBalance: "credit", parentAccountId: ids(1) }), account(3, { code: "4000", accountType: "revenue", normalBalance: "credit" })];

  it("lists accounts with type, normal balance and system badges, searches locally and filters by type on the server", async () => {
    const data = fakeMasterData({ accounts: { list: () => Promise.resolve(page(CHART)) } });
    const { user } = mount("#/accounts", data);
    await waitFor(() => expect(rows("Chart of accounts")).toHaveLength(3));
    expect(data.accounts.list).toHaveBeenLastCalledWith({ isActive: true, limit: 500 });
    expect(rows("Chart of accounts")[0]?.textContent).toContain("System");
    expect(rows("Chart of accounts")[1]?.textContent).toContain("Liability");
    expect(rows("Chart of accounts")[1]?.textContent).toContain("Credit");
    await user.type(screen.getByRole("searchbox", { name: "Search accounts" }), "4000");
    await waitFor(() => expect(rows("Chart of accounts")).toHaveLength(1));
    expect(data.accounts.list).toHaveBeenCalledTimes(1);
    await user.clear(screen.getByRole("searchbox", { name: "Search accounts" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Type" }), "revenue");
    await waitFor(() => expect(data.accounts.list).toHaveBeenLastCalledWith({ accountType: "revenue", isActive: true, limit: 500 }));
  });

  it("opens an account with its parent and sub-accounts, and never offers editing", async () => {
    const data = fakeMasterData({
      accounts: { list: () => Promise.resolve(page(CHART)), get: (id: string) => Promise.resolve(ok(CHART.find((a) => a.id === id)!)) },
    });
    const { user } = mount(`#/accounts/${ids(1)}`, data);
    await screen.findByRole("heading", { name: "Ledger 1" });
    expect(screen.getByText("Account 1000 · Asset")).toBeTruthy();
    expect(screen.getByText(/Account definitions are fixed once created\./)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open ledger" }).getAttribute("href")).toBe(`#/ledger/${ids(1)}`);
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    const children = within(screen.getByRole("grid", { name: "Sub-accounts" })).getAllByRole("row").slice(1);
    expect(children).toHaveLength(1);
    expect(children[0]?.textContent).toContain("2000");
    await user.dblClick(children[0]!);
    await screen.findByRole("heading", { name: "Ledger 2" });
    expect(screen.getByRole("link", { name: /1000/ })).toBeTruthy();
    expect(screen.getByRole("main").textContent).not.toMatch(NOT_A_UUID);
  });

  it("creates an account with the type-driven normal balance and reports a code conflict", async () => {
    const data = fakeMasterData({ accounts: { list: () => Promise.resolve(page(CHART)), get: () => Promise.resolve(ok(account(9))) } });
    const { user } = mount("#/accounts", data);
    await waitFor(() => expect(rows("Chart of accounts")).toHaveLength(3));
    await user.click(screen.getByRole("button", { name: "New account" }));
    const dialog = await screen.findByRole("dialog", { name: "New account" });
    await user.type(within(dialog).getByLabelText(/Account code/), "5000");
    await user.type(within(dialog).getByLabelText(/Account name/), "Ledger 9");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Type" }), "expense");
    expect((within(dialog).getByRole("combobox", { name: "Normal balance" }) as HTMLSelectElement).value).toBe("debit");
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "Type" }), "revenue");
    expect((within(dialog).getByRole("combobox", { name: "Normal balance" }) as HTMLSelectElement).value).toBe("credit");
    data.accounts.create.mockImplementationOnce(() => Promise.resolve(failure("http", "x", "ACCOUNT_CODE_EXISTS", 409)));
    await user.click(within(dialog).getByRole("button", { name: "Create account" }));
    expect(await within(dialog).findByText("An account with this code already exists.")).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Create account" }));
    await screen.findByRole("heading", { name: "Ledger 9" });
    expect(data.accounts.create).toHaveBeenLastCalledWith(expect.objectContaining({ code: "5000", name: "Ledger 9", accountType: "revenue", normalBalance: "credit" }));
  });
});

// ---- Bank accounts --------------------------------------------------------
describe("bank accounts workspace", () => {
  it("lists bank accounts with masked numbers and ledger labels and opens a record", async () => {
    const data = fakeMasterData({
      bankAccounts: { list: () => Promise.resolve(page([bank(1)])), get: () => Promise.resolve(ok(bank(1))) },
      accounts: { get: () => Promise.resolve(ok(account(1))) },
    });
    const { user } = mount("#/bank-accounts", data);
    await waitFor(() => expect(rows("Bank accounts")).toHaveLength(1));
    expect(rows("Bank accounts")[0]?.textContent).toContain("****1111");
    expect(rows("Bank accounts")[0]?.textContent).toContain("1000");
    await user.dblClick(rows("Bank accounts")[0]!);
    await screen.findByRole("heading", { name: "Operating 1" });
    expect(await screen.findByRole("link", { name: /1000.*Ledger 1.*Asset/ })).toBeTruthy();
    expect(screen.getByRole("main").textContent).not.toMatch(NOT_A_UUID);
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });

  it("requires a ledger account and points to the chart when none exist", async () => {
    const { user } = mount("#/bank-accounts");
    await screen.findByText("No bank accounts yet");
    await user.click(screen.getAllByRole("button", { name: "New bank account" })[0]!);
    const dialog = await screen.findByRole("dialog", { name: "New bank account" });
    expect(await within(dialog).findByText("No ledger accounts are available")).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Go to Chart of accounts" }));
    expect(await screen.findByRole("heading", { name: "Chart of accounts" })).toBeTruthy();
  });

  it("creates a bank account linked to a chosen ledger account", async () => {
    const data = fakeMasterData({ accounts: { list: () => Promise.resolve(page([account(1)])) }, bankAccounts: { get: () => Promise.resolve(ok(bank(9))) } });
    const { user } = mount("#/bank-accounts", data);
    await screen.findByText("No bank accounts yet");
    await user.click(screen.getAllByRole("button", { name: "New bank account" })[0]!);
    const dialog = await screen.findByRole("dialog", { name: "New bank account" });
    await user.click(within(dialog).getByRole("button", { name: "Create bank account" }));
    expect(within(dialog).getByText("Enter the account name.")).toBeTruthy();
    await user.type(within(dialog).getByLabelText(/Account name/), "Operating 9");
    await user.click(within(dialog).getByRole("button", { name: "Create bank account" }));
    expect(within(dialog).getByText(/Choose the ledger account/)).toBeTruthy();
    await user.type(within(dialog).getByRole("combobox", { name: "Ledger account" }), "1000");
    await user.click(await screen.findByRole("option", { name: /1000/ }));
    await user.type(within(dialog).getByLabelText(/Account number/), "12345678");
    await user.click(within(dialog).getByRole("button", { name: "Create bank account" }));
    await screen.findByRole("heading", { name: "Operating 9" });
    expect(data.bankAccounts.create).toHaveBeenLastCalledWith({ accountName: "Operating 9", bankName: null, accountNumber: "12345678", ledgerAccountId: ids(1) });
  });
});

// ---- Accounting periods ---------------------------------------------------
describe("accounting periods workspace", () => {
  it("lists periods newest first as the API orders them, with status filter and record view", async () => {
    const data = fakeMasterData({ periods: { list: () => Promise.resolve(page([period(3, "open"), period(2, "closed")])), get: () => Promise.resolve(ok(period(3))) } });
    const { user } = mount("#/periods", data);
    await waitFor(() => expect(rows("Accounting periods")).toHaveLength(2));
    expect(rows("Accounting periods")[0]?.textContent).toContain("Period 3");
    expect(rows("Accounting periods")[1]?.textContent).toContain("Closed");
    expect(screen.getByText(/newest first/)).toBeTruthy();
    await user.selectOptions(screen.getByRole("combobox", { name: "Status" }), "open");
    await waitFor(() => expect(data.periods.list).toHaveBeenLastCalledWith({ limit: 200, status: "open" }));
    await user.dblClick(rows("Accounting periods")[0]!);
    await screen.findByRole("heading", { name: "Period 3" });
    expect(screen.getByText(/period-close process/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Close/ })).toBeNull();
  });

  it("creates a period with date validation and reports duplicate names", async () => {
    const data = fakeMasterData({ periods: { get: () => Promise.resolve(ok(period(9))) } });
    const { user } = mount("#/periods", data);
    await screen.findByText("No accounting periods yet");
    await user.click(screen.getAllByRole("button", { name: "New period" })[0]!);
    const dialog = await screen.findByRole("dialog", { name: "New accounting period" });
    await user.type(within(dialog).getByLabelText(/Period name/), "Period 9");
    await user.type(within(dialog).getByLabelText(/Start date/), "2026-02-01");
    await user.type(within(dialog).getByLabelText(/End date/), "2026-01-31");
    await user.click(within(dialog).getByRole("button", { name: "Create period" }));
    expect(within(dialog).getByText("End date must be on or after the start date.")).toBeTruthy();
    expect(data.periods.create).not.toHaveBeenCalled();
    await user.clear(within(dialog).getByLabelText(/End date/));
    await user.type(within(dialog).getByLabelText(/End date/), "2026-02-28");
    data.periods.create.mockImplementationOnce(() => Promise.resolve(failure("http", "x", "ACCOUNTING_PERIOD_NAME_EXISTS", 409)));
    await user.click(within(dialog).getByRole("button", { name: "Create period" }));
    expect(await within(dialog).findByText(/already/)).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Create period" }));
    await screen.findByRole("heading", { name: "Period 9" });
    expect(data.periods.create).toHaveBeenLastCalledWith({ name: "Period 9", startDate: "2026-02-01", endDate: "2026-02-28" });
  });
});

// ---- Organization scoping -------------------------------------------------
describe("organization scoping", () => {
  it("remounts the workspace and reloads with no carried-over rows when the company changes", async () => {
    const OTHER: Membership = { ...MEMBERSHIP_B, permissions: OWNER.permissions };
    let active: string | null = null;
    const data = fakeMasterData({
      customers: { list: () => Promise.resolve(page(active !== OTHER.id ? [customer(1)] : [customer(2)])) },
    });
    const { user, identity } = mount("#/customers", data, OWNER, [OTHER]);
    const own = identity.getState.mock.results[0]!;
    void own;
    const OWN = (await identity.getState()).memberships[0]!;
    await waitFor(() => expect(rows("Customers")).toHaveLength(1));
    await user.type(screen.getByRole("searchbox", { name: "Search customers" }), "fic");
    identity.selectOrganization.mockImplementation((organizationId: string) => {
      active = organizationId;
      return Promise.resolve(ok(authenticatedSnapshot({ version: 9, memberships: [OWN, OTHER], activeOrganizationId: organizationId })));
    });
    await act(async () => {
      identity.push(authenticatedSnapshot({ version: 9, memberships: [OWN, OTHER], activeOrganizationId: OTHER.id }));
      active = OTHER.id;
    });
    await waitFor(() => expect(rows("Customers")[0]?.textContent).toContain("Fictional Customer 2"));
    expect(screen.queryByText("Fictional Customer 1")).toBeNull();
    // The search box was remounted with the new company's (empty) context.
    expect((screen.getByRole("searchbox", { name: "Search customers" }) as HTMLInputElement).value).toBe("");
    expect(JSON.stringify(data.customers.list.mock.calls)).not.toContain("organizationId");
  });
});
