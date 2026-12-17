import { describe, expect, it, vi } from "vitest";
import { masterDataApi } from "../src/api/master-data.api";
import type { ApiClient } from "../src/api/client";
import {
  parseAccountCreate,
  parseAccountUpdate,
  parseAccountListQuery,
  parseBankAccountCreate,
  parseBankAccountListQuery,
  parseCustomerCreate,
  parseCustomerUpdate,
  parseId,
  parseListQuery,
  parsePeriodCreate,
  parsePeriodListQuery,
  parseSupplierCreate,
  parseSupplierUpdate,
} from "../src/main/master-data-input";

const ORG = "11111111-1111-4111-8111-111111111111";
const ID = "33333333-3333-4333-8333-333333333333";

const CUSTOMER = {
  id: ID,
  customerCode: "C-001",
  name: "Fictional Customer",
  email: null,
  phone: null,
  billingAddress: null,
  taxIdentificationNumber: null,
  currencyCode: "XTS",
  isActive: true,
};

/** A client stub that records the request and answers with `payload`. */
function stubClient(payload: unknown) {
  const request = vi.fn(
    (
      path: string,
      parse: (v: unknown) => unknown,
      options?: Record<string, unknown>,
    ) => {
      void path;
      void options;
      return Promise.resolve().then(() => parse(payload));
    },
  );
  return { client: { request } as unknown as ApiClient, request };
}

describe("master-data API module", () => {
  it("injects the active organization into reads (query) and writes (body)", async () => {
    const { client, request } = stubClient({ data: CUSTOMER });
    const api = masterDataApi(client, () => ORG);
    await api.customers.get(ID);
    expect(request.mock.calls[0]![0]).toBe(`/customers/${ID}`);
    expect(request.mock.calls[0]![2]).toEqual({
      query: { organizationId: ORG },
    });

    await api.customers.create({
      customerCode: "C-001",
      name: "Fictional Customer",
    });
    expect(request.mock.calls[1]![2]).toEqual({
      method: "POST",
      body: {
        organizationId: ORG,
        customerCode: "C-001",
        name: "Fictional Customer",
      },
    });

    await api.customers.update(ID, { name: "Renamed", isActive: false });
    expect(request.mock.calls[2]![0]).toBe(`/customers/${ID}`);
    expect(request.mock.calls[2]![2]).toEqual({
      method: "PATCH",
      body: { organizationId: ORG, name: "Renamed", isActive: false },
    });

    const accountRow = {
      id: ID,
      code: "AUTO-x",
      name: "Cash",
      accountType: "asset",
      accountSubtype: "cash",
      normalBalance: "debit",
      parentAccountId: null,
      description: null,
      isSystemAccount: false,
      isActive: true,
      isProtected: false,
    };
    const accountClient = stubClient({ data: accountRow });
    await masterDataApi(accountClient.client, () => ORG).accounts.update(ID, {
      name: "Petty cash",
    });
    expect(accountClient.request.mock.calls[0]![2]).toEqual({
      method: "PATCH",
      body: { organizationId: ORG, name: "Petty cash" },
    });
  });

  it("serialises only defined filters and keeps the organization first", async () => {
    const { client, request } = stubClient({
      data: { customers: [CUSTOMER], limit: 100, offset: 0, hasMore: false },
    });
    const api = masterDataApi(client, () => ORG);
    const page = await api.customers.list({
      search: "fic",
      isActive: true,
      limit: 100,
    });
    expect(request.mock.calls[0]![2]).toEqual({
      query: {
        organizationId: ORG,
        search: "fic",
        isActive: "true",
        limit: "100",
      },
    });
    expect(page).toEqual({
      items: [CUSTOMER],
      limit: 100,
      offset: 0,
      hasMore: false,
    });
  });

  it("uses the API's own paths and page keys for every namespace", async () => {
    const paths: string[] = [];
    const request = vi.fn(
      (path: string, _parse: unknown, options?: unknown) => {
        paths.push(path);
        void options;
        return Promise.resolve(null);
      },
    );
    const api = masterDataApi({ request } as unknown as ApiClient, () => ORG);
    await api.suppliers.list({});
    await api.accounts.list({ accountType: "asset" });
    await api.bankAccounts.list({});
    await api.periods.list({ status: "open" });
    await api.periods.get(ID);
    expect(paths).toEqual([
      "/suppliers",
      "/accounts",
      "/bank-accounts",
      "/accounting-periods",
      `/accounting-periods/${ID}`,
    ]);
    expect(request.mock.calls[1]![2]).toEqual({
      query: { organizationId: ORG, accountType: "asset" },
    });
  });

  it("refuses to call the API when no organization is active", () => {
    const { client, request } = stubClient({ data: CUSTOMER });
    const api = masterDataApi(client, () => null);
    expect(() => api.customers.get(ID)).toThrow(
      expect.objectContaining({
        error: expect.objectContaining({ code: "ORGANIZATION_REQUIRED" }),
      }),
    );
    expect(request).not.toHaveBeenCalled();
  });

  it("rejects responses that do not match the contract", async () => {
    const { client } = stubClient({ data: { ...CUSTOMER, isActive: "yes" } });
    const api = masterDataApi(client, () => ORG);
    await expect(api.customers.get(ID)).rejects.toThrow("Invalid customer");
    const bad = stubClient({
      data: {
        accounts: [
          {
            id: ID,
            code: "1000",
            name: "Cash",
            accountType: "cash",
            normalBalance: "debit",
            accountSubtype: null,
            parentAccountId: null,
            description: null,
            isSystemAccount: false,
            isActive: true,
          },
        ],
        limit: 500,
        offset: 0,
        hasMore: false,
      },
    });
    await expect(
      masterDataApi(bad.client, () => ORG).accounts.list({}),
    ).rejects.toThrow("Invalid account");
  });

  it("keeps the joined ledger labels on bank accounts only when the API sends them", async () => {
    const row = {
      id: ID,
      accountName: "Operating",
      bankName: null,
      accountNumberMasked: "****1234",
      currencyCode: "XTS",
      ledgerAccountId: ORG,
      isActive: true,
      ledgerAccountCode: "1010",
      ledgerAccountName: "Bank",
    };
    const { client } = stubClient({
      data: { bankAccounts: [row], limit: 100, offset: 0, hasMore: false },
    });
    const page = await masterDataApi(client, () => ORG).bankAccounts.list({});
    expect(page.items[0]).toEqual(row);
    const { client: plain } = stubClient({
      data: {
        ...row,
        ledgerAccountCode: undefined,
        ledgerAccountName: undefined,
      },
    });
    expect(
      await masterDataApi(plain, () => ORG).bankAccounts.get(ID),
    ).not.toHaveProperty("ledgerAccountCode");
  });
});

describe("main-process input validation", () => {
  it("accepts ids only as UUIDs", () => {
    expect(parseId(ID.toUpperCase())).toEqual({ ok: true, data: ID });
    expect(parseId("1")).toMatchObject({ ok: false });
    expect(parseId({ id: ID })).toMatchObject({ ok: false });
  });

  it("validates list queries and drops unknown keys, including organizationId", () => {
    expect(
      parseListQuery({
        search: " fic ",
        isActive: false,
        limit: 200,
        organizationId: ORG,
      }),
    ).toEqual({
      ok: true,
      data: { search: "fic", isActive: false, limit: 200 },
    });
    expect(parseListQuery({ limit: 201 })).toMatchObject({ ok: false });
    expect(parseListQuery({ isActive: "true" })).toMatchObject({ ok: false });
    expect(parseListQuery("x")).toMatchObject({ ok: false });
    expect(parseAccountListQuery({ accountType: "asset", limit: 500 })).toEqual(
      { ok: true, data: { accountType: "asset", limit: 500 } },
    );
    expect(parseAccountListQuery({ accountType: "cash" })).toMatchObject({
      ok: false,
    });
    expect(
      parseBankAccountListQuery({ search: "ignored", isActive: true }),
    ).toEqual({ ok: true, data: { isActive: true } });
    expect(
      parsePeriodListQuery({ status: "open", containsDate: "2026-01-31" }),
    ).toEqual({
      ok: true,
      data: { status: "open", containsDate: "2026-01-31" },
    });
    expect(parsePeriodListQuery({ containsDate: "31/01/2026" })).toMatchObject({
      ok: false,
    });
  });

  it("validates party create and update, allowing optional fields to be absent or cleared", () => {
    expect(
      parseCustomerCreate({
        customerCode: " C-1 ",
        name: "Fictional",
        email: "",
        phone: null,
      }),
    ).toEqual({
      ok: true,
      data: {
        customerCode: "C-1",
        name: "Fictional",
        email: null,
        phone: null,
        billingAddress: undefined,
        taxIdentificationNumber: undefined,
      },
    });
    expect(
      parseCustomerCreate({
        customerCode: "C-1",
        name: "Fictional",
        email: "not-an-email",
      }),
    ).toMatchObject({ ok: false });
    // The code is a system identifier: absent means "assign one".
    expect(parseCustomerCreate({ name: "Fictional" })).toEqual({
      ok: true,
      data: {
        name: "Fictional",
        email: undefined,
        phone: undefined,
        billingAddress: undefined,
        taxIdentificationNumber: undefined,
      },
    });
    expect(parseSupplierCreate({ name: "Fictional Supplier" })).toMatchObject({
      ok: true,
    });
    // A supplied code must still be a real value.
    expect(
      parseCustomerCreate({ customerCode: "  ", name: "Fictional" }),
    ).toMatchObject({ ok: false });
    expect(
      parseCustomerCreate({ customerCode: "x".repeat(51), name: "Fictional" }),
    ).toMatchObject({ ok: false });
    expect(
      parseCustomerUpdate({ id: ID, changes: { isActive: false } }),
    ).toEqual({ ok: true, data: { id: ID, changes: { isActive: false } } });
    expect(
      parseCustomerUpdate({ id: ID, changes: { name: "" } }),
    ).toMatchObject({ ok: false });
    expect(parseCustomerUpdate({ id: "nope", changes: {} })).toMatchObject({
      ok: false,
    });
    expect(
      parseSupplierCreate({
        supplierCode: "S-1",
        name: "Fictional Supplier",
        address: "1 Test Street",
      }),
    ).toMatchObject({ ok: true, data: { address: "1 Test Street" } });
    expect(
      parseSupplierUpdate({
        id: ID,
        changes: { email: "a@b.test", isActive: "no" },
      }),
    ).toMatchObject({ ok: false });
  });

  it("validates account, bank account and period creation", () => {
    expect(
      parseAccountCreate({
        name: "Cash",
        accountType: "asset",
        accountSubtype: "cash",
      }),
    ).toEqual({
      ok: true,
      data: { name: "Cash", accountType: "asset", accountSubtype: "cash" },
    });
    expect(
      parseAccountCreate({
        code: "1000",
        name: "Cash",
        accountType: "asset",
        normalBalance: "debit",
        parentAccountId: null,
        description: null,
        accountSubtype: null,
      }),
    ).toEqual({
      ok: true,
      data: {
        code: "1000",
        name: "Cash",
        accountType: "asset",
        normalBalance: "debit",
        accountSubtype: null,
        parentAccountId: null,
        description: null,
      },
    });
    expect(
      parseAccountCreate({
        code: "1000",
        name: "Cash",
        accountType: "asset",
        normalBalance: "sideways",
      }),
    ).toMatchObject({ ok: false });
    expect(
      parseAccountCreate({
        code: "1000",
        name: "Cash",
        accountType: "asset",
        normalBalance: "debit",
        parentAccountId: "1000",
      }),
    ).toMatchObject({ ok: false });
    expect(
      parseAccountUpdate({
        id: ID,
        changes: { name: "Petty cash", isActive: false },
      }),
    ).toEqual({
      ok: true,
      data: { id: ID, changes: { name: "Petty cash", isActive: false } },
    });
    expect(parseAccountUpdate({ id: ID, changes: {} })).toMatchObject({
      ok: false,
    });
    expect(parseAccountUpdate({ id: ID, changes: { name: "" } })).toMatchObject(
      { ok: false },
    );
    expect(
      parseBankAccountCreate({
        accountName: "Operating",
        ledgerAccountId: ID,
        accountNumber: "12345678",
      }),
    ).toEqual({
      ok: true,
      data: {
        accountName: "Operating",
        ledgerAccountId: ID,
        accountNumber: "12345678",
      },
    });
    expect(parseBankAccountCreate({ accountName: "Operating" })).toMatchObject({
      ok: false,
    });
    expect(
      parsePeriodCreate({
        name: "January 2026",
        startDate: "2026-01-01",
        endDate: "2026-01-31",
      }),
    ).toEqual({
      ok: true,
      data: {
        name: "January 2026",
        startDate: "2026-01-01",
        endDate: "2026-01-31",
      },
    });
    expect(
      parsePeriodCreate({
        name: "Backwards",
        startDate: "2026-02-01",
        endDate: "2026-01-31",
      }),
    ).toMatchObject({ ok: false });
    expect(
      parsePeriodCreate({
        name: "Bad date",
        startDate: "2026-1-1",
        endDate: "2026-01-31",
      }),
    ).toMatchObject({ ok: false });
  });
});
