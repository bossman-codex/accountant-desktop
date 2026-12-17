import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "../src/renderer/app/App";
import {
  amount,
  money,
  paymentMethodLabel,
  sides,
  taxRateLabel,
} from "../src/renderer/books/format";
import {
  parseReportRequest,
  parseTradeBatch,
  parseVoucherBatch,
  parseIdList,
  parsePaymentList,
  parsePaymentInput,
  parseExpenseInput,
} from "../src/main/ledger-input";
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

describe("accounting presentation", () => {
  it("formats money with brackets for negatives and blanks zero debit/credit cells", () => {
    expect(money("1234567.5")).toBe("1,234,567.50");
    expect(money("-45.1")).toBe("(45.10)");
    expect(amount("0.0000")).toBe("");
    expect(amount("12")).toBe("12.00");
    expect(sides("-30")).toEqual({ debit: "0", credit: "30" });
  });
});

describe("tax presentation", () => {
  it("reads a service ratio as the percentage a person expects", () => {
    // The accounting service keeps ratios; the screen shows per cent.
    expect(taxRateLabel("0.07500000")).toBe("7.5%");
    expect(taxRateLabel("0.075")).toBe("7.5%");
    expect(taxRateLabel("0.10000000")).toBe("10%");
    expect(taxRateLabel("0.00250000")).toBe("0.25%");
    expect(taxRateLabel("1.00000000")).toBe("100%");
    expect(taxRateLabel(null)).toBe("");
    expect(taxRateLabel("")).toBe("");
  });
});

describe("main-process ledger input checks", () => {
  it("accepts well-formed vouchers and refuses bad money, dates and extra organization data", () => {
    const voucher = {
      transactionDate: "2026-05-01",
      postingDate: "2026-05-01",
      description: "Rent",
      lines: [
        { accountId: id(1), debit: "10.00", credit: "0" },
        { accountId: id(2), debit: "0", credit: "10.00" },
      ],
    };
    const ok = parseVoucherBatch([voucher]);
    expect(ok.ok && ok.data[0]).toEqual(voucher);
    expect(
      parseVoucherBatch([{ ...voucher, lines: [voucher.lines[0]] }]).ok,
    ).toBe(false);
    expect(
      parseVoucherBatch([{ ...voucher, transactionDate: "01/05/2026" }]).ok,
    ).toBe(false);
    expect(
      parseVoucherBatch([
        {
          ...voucher,
          lines: [{ ...voucher.lines[0], debit: "1e3" }, voucher.lines[1]],
        },
      ]).ok,
    ).toBe(false);
    const withOrg = parseVoucherBatch([{ ...voucher, organizationId: id(9) }]);
    expect(withOrg.ok && "organizationId" in withOrg.data[0]!).toBe(false);
  });

  it("checks trade batches, id lists and report requests", () => {
    const doc = {
      partyId: id(1),
      documentDate: "2026-05-02",
      dueDate: "2026-05-01",
      lines: [
        { description: "x", quantity: "1", unitPrice: "5", accountId: id(2) },
      ],
    };
    expect(parseTradeBatch({ kind: "invoice", documents: [doc] }).ok).toBe(
      false,
    );
    expect(
      parseTradeBatch({
        kind: "invoice",
        documents: [{ ...doc, dueDate: "2026-05-30" }],
      }).ok,
    ).toBe(true);
    expect(
      parseTradeBatch({
        kind: "credit_note",
        documents: [{ ...doc, dueDate: "2026-05-30" }],
      }).ok,
    ).toBe(false);
    expect(parseIdList([id(1), id(1)]).ok).toBe(false);
    expect(
      parseReportRequest({
        report: "profit-loss",
        fromDate: "2026-02-01",
        toDate: "2026-01-01",
      }).ok,
    ).toBe(false);
    expect(
      parseReportRequest({
        report: "general-ledger",
        fromDate: "2026-01-01",
        toDate: "2026-01-31",
        accountId: id(3),
      }).ok,
    ).toBe(true);
    expect(
      parseReportRequest({ report: "sql", asOfDate: "2026-01-01" }).ok,
    ).toBe(false);
  });
});

const PERMISSIONS = [
  "journals.view",
  "journals.create",
  "journals.post",
  "accounts.view",
  "reports.view",
  "invoices.view",
  "invoices.create",
  "invoices.post",
  "customers.view",
  "customers.manage",
  "payments.view",
  "payments.create",
  "expenses.view",
  "expenses.create",
  "bank_accounts.view",
];
const BOOKKEEPER = { ...MEMBERSHIP_A, permissions: PERMISSIONS };

const ACCOUNTS = [
  {
    id: id(1),
    code: "6000",
    name: "Rent",
    accountType: "expense",
    accountSubtype: null,
    normalBalance: "debit",
    parentAccountId: null,
    description: null,
    isSystemAccount: false,
    isActive: true,
  },
  {
    id: id(2),
    code: "1000",
    name: "Cash",
    accountType: "asset",
    accountSubtype: null,
    normalBalance: "debit",
    parentAccountId: null,
    description: null,
    isSystemAccount: false,
    isActive: true,
  },
];
const CUSTOMERS = [
  {
    id: id(3),
    customerCode: "C-001",
    name: "Fictional Customer",
    email: "billing@example.test",
    phone: null,
    billingAddress: "1 Test Street",
    taxIdentificationNumber: null,
    currencyCode: "XTS",
    isActive: true,
  },
];
const BANKS = [
  {
    id: id(4),
    accountName: "Main account",
    bankName: "Fictional Bank",
    accountNumberMasked: "****1234",
    currencyCode: "XTS",
    ledgerAccountId: id(2),
    isActive: true,
  },
];

const page =
  <T,>(items: T[]) =>
  () =>
    Promise.resolve({
      ok: true as const,
      data: { items, limit: 500, offset: 0, hasMore: false },
    });

function mount(
  hash: string,
  ledger = fakeLedger(),
  permissions: string[] = PERMISSIONS,
  extra: Partial<DesktopBridge> = {},
) {
  installBridge(
    {
      ledger,
      accounts: { list: vi.fn(page(ACCOUNTS)), get: vi.fn(), create: vi.fn() },
      customers: {
        list: vi.fn(page(CUSTOMERS)),
        get: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      suppliers: {
        list: vi.fn(page([])),
        get: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      bankAccounts: { list: vi.fn(page(BANKS)), get: vi.fn(), create: vi.fn() },
      ...extra,
    } as never,
    fakeIdentity(
      authenticatedSnapshot({ memberships: [{ ...BOOKKEEPER, permissions }] }),
    ),
  );
  window.location.hash = hash;
  render(<App />);
  return userEvent.setup();
}

/** Body rows of a line-items table (header and totals row excluded). */
const lineRows = (label: string) =>
  [
    ...screen.getByRole("table", { name: label }).querySelectorAll("tbody tr"),
  ] as HTMLElement[];

describe("journal entry form", () => {
  it("opens from the register, builds a balanced voucher line by line and saves one draft", async () => {
    const ledger = fakeLedger();
    vi.mocked(ledger.journals.createBatch).mockResolvedValue({
      ok: true,
      data: {
        results: [{ index: 0, ok: true, data: { id: id(7) } }],
        succeeded: 1,
        failed: 0,
      },
    });
    const user = mount("#/journal", ledger);
    expect(await screen.findByRole("grid", { name: "Journals" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "New journal" }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "New journal" }),
    ).toBeTruthy();
    await user.type(screen.getByLabelText(/Narration/), "May rent");
    await user.type(screen.getByLabelText(/Voucher \/ reference/), "JV-1");

    // First line: a debit.
    await user.type(screen.getByLabelText(/^Account/), "Rent");
    await user.click(await screen.findByRole("option", { name: /Rent/ }));
    await user.type(screen.getByLabelText(/^Debit/), "250");
    await user.click(screen.getByRole("button", { name: "Add line" }));
    expect(lineRows("Journal lines")).toHaveLength(1);
    expect(screen.getByText("Out by")).toBeTruthy();

    // Second line: the matching credit.
    await user.type(screen.getByLabelText(/^Account/), "Cash");
    await user.click(await screen.findByRole("option", { name: /Cash/ }));
    await user.type(screen.getByLabelText(/^Credit/), "250");
    await user.click(screen.getByRole("button", { name: "Add line" }));
    expect(lineRows("Journal lines")).toHaveLength(2);
    expect(screen.getByText("Balanced")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() =>
      expect(ledger.journals.createBatch).toHaveBeenCalledTimes(1),
    );
    const [vouchers] = vi.mocked(ledger.journals.createBatch).mock.calls[0]!;
    expect(vouchers).toEqual([
      {
        transactionDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        postingDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        description: "May rent",
        reference: "JV-1",
        lines: [
          { accountId: id(1), debit: "250.00", credit: "0" },
          { accountId: id(2), debit: "0", credit: "250.00" },
        ],
      },
    ]);
    expect(window.location.hash).toBe(`#/journal/${id(7)}`);
    expect(JSON.stringify(vouchers)).not.toContain("organizationId");
  });

  it("refuses a line that is both a debit and a credit, and an entry that does not balance", async () => {
    const ledger = fakeLedger();
    const user = mount("#/journal", ledger);
    await user.click(
      await screen.findByRole("button", { name: "New journal" }),
    );
    await user.type(screen.getByLabelText(/^Account/), "Rent");
    await user.click(await screen.findByRole("option", { name: /Rent/ }));
    await user.type(screen.getByLabelText(/^Debit/), "10");
    await user.type(screen.getByLabelText(/^Credit/), "10");
    await user.click(screen.getByRole("button", { name: "Add line" }));
    expect(
      screen.getByText("A line is either a debit or a credit, not both."),
    ).toBeTruthy();
    await user.clear(screen.getByLabelText(/^Credit/));
    await user.click(screen.getByRole("button", { name: "Add line" }));
    await user.type(screen.getByLabelText(/Narration/), "Unbalanced");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(screen.getByText(/at least one debit and one credit/)).toBeTruthy();
    expect(ledger.journals.createBatch).not.toHaveBeenCalled();
  });

  it("edits and removes a line without editing table cells", async () => {
    const user = mount("#/journal");
    await user.click(
      await screen.findByRole("button", { name: "New journal" }),
    );
    await user.type(screen.getByLabelText(/^Account/), "Rent");
    await user.click(await screen.findByRole("option", { name: /Rent/ }));
    await user.type(screen.getByLabelText(/^Line description/), "Rent");
    await user.type(screen.getByLabelText(/^Debit/), "100");
    await user.click(screen.getByRole("button", { name: "Add line" }));

    await user.click(
      within(lineRows("Journal lines")[0]!).getByRole("button", {
        name: "Edit",
      }),
    );
    expect(
      (screen.getByLabelText(/^Line description/) as HTMLInputElement).value,
    ).toBe("Rent");
    await user.clear(screen.getByLabelText(/^Debit/));
    await user.type(screen.getByLabelText(/^Debit/), "150");
    await user.click(screen.getByRole("button", { name: "Update line" }));
    expect(lineRows("Journal lines")[0]?.textContent).toContain("150.00");
    // No cell in the review table is editable.
    expect(
      within(
        screen.getByRole("table", { name: "Journal lines" }),
      ).queryAllByRole("textbox"),
    ).toHaveLength(0);

    await user.click(
      within(lineRows("Journal lines")[0]!).getByRole("button", {
        name: "Remove",
      }),
    );
    expect(screen.getByText(/No lines yet/)).toBeTruthy();
  });

  it("asks before leaving a part-typed journal", async () => {
    const user = mount("#/journal");
    await user.click(
      await screen.findByRole("button", { name: "New journal" }),
    );
    await user.type(screen.getByLabelText(/Narration/), "Half typed");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Discard this journal?",
    });
    await user.click(within(dialog).getByRole("button", { name: "Discard" }));
    expect(await screen.findByRole("grid", { name: "Journals" })).toBeTruthy();
  });
});

describe("journal register", () => {
  const draft = {
    id: id(5),
    entryNumber: `J-${id(5)}`,
    transactionDate: "2026-05-01",
    postingDate: "2026-05-01",
    reference: "JV-9",
    description: "Accrual",
    sourceType: "manual_journal",
    sourceId: id(5),
    status: "draft",
    reversalOfId: null,
    totalDebit: "80.0000",
    totalCredit: "80.0000",
  };

  it("lists journals in a table and posts the ticked drafts", async () => {
    const ledger = fakeLedger();
    vi.mocked(ledger.journals.list).mockResolvedValue({
      ok: true,
      data: { items: [draft as never], hasMore: false },
    });
    vi.mocked(ledger.journals.postBatch).mockResolvedValue({
      ok: true,
      data: {
        results: [
          {
            index: 0,
            ok: true,
            data: { id: id(5), journalId: id(5), entryNumber: "J" },
          },
        ],
        succeeded: 1,
        failed: 0,
      },
    });
    const user = mount("#/journal", ledger);
    const table = await screen.findByRole("grid", { name: "Journals" });
    await within(table).findByText("Accrual");
    expect(within(table).getAllByText("80.00")).toHaveLength(2);
    await user.click(within(table).getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Post selected (1)" }));
    await waitFor(() =>
      expect(ledger.journals.postBatch).toHaveBeenCalledWith([id(5)]),
    );
    expect(await screen.findByText("1 posted.")).toBeTruthy();
  });

  it("opens a journal from the table and shows no create action without permission", async () => {
    const ledger = fakeLedger();
    vi.mocked(ledger.journals.list).mockResolvedValue({
      ok: true,
      data: { items: [draft as never], hasMore: false },
    });
    const user = mount("#/journal", ledger, ["journals.view", "accounts.view"]);
    const table = await screen.findByRole("grid", { name: "Journals" });
    expect(screen.queryByRole("button", { name: "New journal" })).toBeNull();
    expect(within(table).queryByRole("checkbox")).toBeNull();
    await user.dblClick(await within(table).findByText("Accrual"));
    expect(window.location.hash).toBe(`#/journal/${id(5)}`);
  });
});

describe("invoice entry form", () => {
  it("fills a row in the item table and saves one draft invoice, choosing no ledger account", async () => {
    const ledger = fakeLedger();
    vi.mocked(ledger.documents.taxOptions).mockResolvedValue({
      ok: true,
      data: [
        {
          id: id(8),
          name: "Standard VAT",
          jurisdiction: "NG",
          classification: "standard",
          taxCode: "VAT",
          rate: "7.5",
        },
      ],
    });
    vi.mocked(ledger.documents.createBatch).mockResolvedValue({
      ok: true,
      data: {
        results: [
          {
            index: 0,
            ok: true,
            data: {
              id: id(9),
              number: "INV-1",
              total: "1075.00",
              status: "draft",
            },
          },
        ],
        succeeded: 1,
        failed: 0,
      },
    });
    const user = mount("#/sales", ledger);
    await user.click(
      await screen.findByRole("button", { name: "New invoice" }),
    );
    expect(
      await screen.findByRole("heading", { level: 1, name: "New invoice" }),
    ).toBeTruthy();

    await user.type(
      screen.getByRole("combobox", { name: "Customer" }),
      "Fictional",
    );
    await user.click(
      await screen.findByRole("option", { name: /Fictional Customer/ }),
    );
    await user.type(screen.getByLabelText(/Reference \/ PO/), "INV-1");

    // A sales invoice never asks for a ledger account.
    expect(screen.queryByLabelText(/Income account/i)).toBeNull();
    expect(screen.queryByText(/Income account/i)).toBeNull();

    // The table starts with one row, ready to type into.
    await user.type(screen.getByLabelText("Description, item 1"), "Consulting");
    await user.clear(screen.getByLabelText("Quantity, item 1"));
    await user.type(screen.getByLabelText("Quantity, item 1"), "2");
    await user.type(screen.getByLabelText("Unit price, item 1"), "500");
    await user.selectOptions(screen.getByLabelText("Tax, item 1"), id(8));

    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() =>
      expect(ledger.documents.createBatch).toHaveBeenCalledTimes(1),
    );
    const sent = vi.mocked(ledger.documents.createBatch).mock.calls[0]![0] as {
      documents: Array<{ lines: Array<Record<string, unknown>> }>;
    };
    expect(sent.documents[0]!.lines).toEqual([
      {
        description: "Consulting",
        quantity: "2",
        unitPrice: "500.00",
        taxOptionId: id(8),
      },
    ]);
    // The account is absent from the request, not sent as a guess.
    expect("accountId" in sent.documents[0]!.lines[0]!).toBe(false);
    expect(window.location.hash).toBe(`#/sales/${id(9)}`);
  });

  it("stacks every item as its own row, added directly under the table", async () => {
    const ledger = fakeLedger();
    vi.mocked(ledger.documents.createBatch).mockResolvedValue({
      ok: true,
      data: {
        results: [
          {
            index: 0,
            ok: true,
            data: { id: id(9), number: "INV-1", total: "0", status: "draft" },
          },
        ],
        succeeded: 1,
        failed: 0,
      },
    });
    const user = mount("#/sales", ledger);
    await user.click(
      await screen.findByRole("button", { name: "New invoice" }),
    );
    await screen.findByRole("heading", { level: 1, name: "New invoice" });

    const itemRows = () =>
      within(screen.getByRole("table", { name: "Invoice items" }))
        .getAllByRole("row")
        .slice(1);
    expect(itemRows()).toHaveLength(1);

    // Five items means five rows, not five forms or five dialogs.
    for (let n = 2; n <= 5; n += 1) {
      await user.click(screen.getByRole("button", { name: /Add new item/ }));
      expect(itemRows()).toHaveLength(n);
      expect(screen.queryByRole("dialog")).toBeNull();
    }
    for (const [index, description] of [
      "Fictional website design",
      "Fictional cloud hosting",
      "Fictional monthly maintenance",
      "Fictional staff training",
      "Fictional technical support",
    ].entries())
      await user.type(
        screen.getByLabelText(`Description, item ${index + 1}`),
        description,
      );
    expect(screen.getByLabelText("Description, item 5")).toHaveProperty(
      "value",
      "Fictional technical support",
    );

    // A row can be removed from its own row.
    await user.click(screen.getByRole("button", { name: "Remove item 2" }));
    expect(itemRows()).toHaveLength(4);
    expect(screen.getByLabelText("Description, item 2")).toHaveProperty(
      "value",
      "Fictional monthly maintenance",
    );
  });

  it("keeps the last row, and names the row that needs attention", async () => {
    const ledger = fakeLedger();
    const user = mount("#/sales", ledger);
    await user.click(
      await screen.findByRole("button", { name: "New invoice" }),
    );
    await screen.findByRole("heading", { level: 1, name: "New invoice" });

    // An invoice always has at least one item, so the last row cannot go.
    expect(
      (
        screen.getByRole("button", {
          name: "Remove item 1",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);

    await user.click(screen.getByRole("button", { name: "Save draft" }));
    expect(screen.getByText("Choose the customer.")).toBeTruthy();
    expect(
      screen.getByText("Item 1: describe what is being charged."),
    ).toBeTruthy();
    expect(ledger.documents.createBatch).not.toHaveBeenCalled();
  });
});

describe("receiving payment from an invoice", () => {
  const INVOICE = (
    status: string,
    amountPaid: string,
    balanceDue: string,
    allocations: unknown[] = [],
  ) => ({
    ok: true,
    data: {
      id: id(9),
      number: "INV-1",
      reference: "PO-9",
      partyId: id(3),
      partyName: "Fictional Customer",
      documentDate: "2026-09-24",
      dueDate: "2026-10-24",
      status,
      total: "1000.00",
      amountPaid,
      balanceDue,
      journalId: id(5),
      currencyCode: "XTS",
      subtotal: "1000.00",
      taxTotal: "0.00",
      notes: null,
      lines: [],
      allocations,
    },
  });

  const openInvoice = async (
    status = "posted",
    paid = "0.00",
    due = "1000.00",
    allocations: unknown[] = [],
    permissions = PERMISSIONS,
  ) => {
    const ledger = fakeLedger();
    vi.mocked(ledger.documents.get).mockResolvedValue(
      INVOICE(status, paid, due, allocations) as never,
    );
    vi.mocked(ledger.documents.open).mockResolvedValue({
      ok: true,
      data: [
        {
          id: id(9),
          number: "INV-1",
          reference: "PO-9",
          documentDate: "2026-09-24",
          dueDate: "2026-10-24",
          total: "1000.00",
          amountPaid: paid,
          balanceDue: due,
        },
      ],
    } as never);
    vi.mocked(ledger.payments.record).mockResolvedValue({
      ok: true,
      data: { id: id(7), journalId: id(8) },
    });
    const user = mount(`#/sales/${id(9)}`, ledger, permissions);
    await screen.findByRole("heading", { level: 1, name: /INV-1/ });
    return { user, ledger };
  };

  it("offers the action only while the invoice is in the books and still owes something", async () => {
    await openInvoice();
    expect(
      screen.getByRole("button", { name: "Receive payment" }),
    ).toBeTruthy();
  });

  it("does not offer it on a settled invoice", async () => {
    await openInvoice("paid", "1000.00", "0.00");
    expect(
      screen.queryByRole("button", { name: "Receive payment" }),
    ).toBeNull();
  });

  it("does not offer it on a draft, which is not in the books yet", async () => {
    await openInvoice("draft", "0.00", "1000.00");
    expect(
      screen.queryByRole("button", { name: "Receive payment" }),
    ).toBeNull();
  });

  it("does not offer it to a role that cannot record payments", async () => {
    await openInvoice(
      "posted",
      "0.00",
      "1000.00",
      [],
      PERMISSIONS.filter((p) => p !== "payments.create"),
    );
    expect(
      screen.queryByRole("button", { name: "Receive payment" }),
    ).toBeNull();
  });

  it("records an external receipt with its method and returns to the invoice", async () => {
    const { user, ledger } = await openInvoice();
    await user.click(screen.getByRole("button", { name: "Receive payment" }));
    await screen.findByRole("heading", {
      level: 1,
      name: "New customer receipt",
    });

    // The customer and the invoice came with it; the amount is offered, not forced.
    expect(
      (screen.getByRole("combobox", { name: /^Customer/ }) as HTMLInputElement)
        .value,
    ).toContain("Fictional Customer");
    await waitFor(() =>
      expect(
        (screen.getByLabelText(/Amount applied/) as HTMLInputElement).value,
      ).toBe("1000.00"),
    );
    await user.clear(screen.getByLabelText(/Amount applied/));
    await user.type(screen.getByLabelText(/Amount applied/), "400.00");

    await user.type(screen.getByLabelText(/^Paid into/), "Main");
    await user.click(
      await screen.findByRole("option", { name: /Main account/ }),
    );
    await user.selectOptions(screen.getByLabelText("Payment method"), "cheque");
    await user.type(screen.getByLabelText("Reference"), "TEST-TRANSFER-400");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    await user.click(screen.getByRole("button", { name: "Record receipt" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Record and post",
      }),
    );

    await waitFor(() =>
      expect(ledger.payments.record).toHaveBeenCalledWith({
        kind: "customer_receipt",
        partyId: id(3),
        paymentDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        bankAccountId: id(4),
        reference: "TEST-TRANSFER-400",
        paymentMethod: "cheque",
        // Exact decimal text, at the scale the money field keeps.
        allocations: [{ documentId: id(9), amount: "400.0000" }],
      }),
    );
    // Back on the invoice, re-read from the service; never a journal.
    await screen.findByRole("heading", { level: 1, name: /INV-1/ });
    expect(window.location.hash).toBe(`#/sales/${id(9)}`);
    expect(vi.mocked(ledger.documents.get).mock.calls.length).toBeGreaterThan(
      1,
    );
  });

  it("shows the method and reference of the payments already applied", async () => {
    await openInvoice("partially_paid", "400.00", "600.00", [
      {
        paymentId: id(7),
        paymentDate: "2026-09-25",
        reference: "TEST-TRANSFER-400",
        paymentMethod: "bank_transfer",
        amount: "400.00",
      },
    ]);
    const table = screen.getByRole("table", { name: "Payments applied" });
    expect(within(table).getByText("Bank transfer")).toBeTruthy();
    expect(within(table).getByText("TEST-TRANSFER-400")).toBeTruthy();
    expect(within(table).getByText("400.00")).toBeTruthy();
    // No internal identifier reaches the screen.
    expect(table.textContent).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/i);
  });

  it("turns every supported method into a business label", () => {
    expect(paymentMethodLabel("bank_transfer")).toBe("Bank transfer");
    expect(paymentMethodLabel("cash")).toBe("Cash");
    expect(paymentMethodLabel("cheque")).toBe("Cheque");
    expect(paymentMethodLabel("other")).toBe("Other");
    expect(paymentMethodLabel(null)).toBe("");
    expect(paymentMethodLabel("something_new")).toBe("Other");
  });

  it("refuses a payment method the accounting service does not define", () => {
    const base = {
      kind: "customer_receipt",
      partyId: id(3),
      paymentDate: "2026-09-25",
      bankAccountId: id(4),
      allocations: [{ documentId: id(9), amount: "10.00" }],
    };
    expect(parsePaymentInput({ ...base, paymentMethod: "cheque" }).ok).toBe(
      true,
    );
    expect(parsePaymentInput({ ...base, paymentMethod: "bitcoin" }).ok).toBe(
      false,
    );
    const withOrg = parsePaymentInput({ ...base, organizationId: id(1) });
    expect(withOrg.ok && "organizationId" in withOrg.data).toBe(false);
  });
});

describe("direct expenses", () => {
  const recordExpense = async (method?: string) => {
    const ledger = fakeLedger();
    vi.mocked(ledger.expenses.record).mockResolvedValue({
      ok: true,
      data: { id: id(7), journalId: id(8) },
    });
    vi.mocked(ledger.expenses.list).mockResolvedValue({
      ok: true,
      data: { items: [], hasMore: false },
    } as never);
    const user = mount("#/expenses", ledger);
    await user.click(
      await screen.findByRole("button", { name: "New expense" }),
    );
    await user.type(screen.getByLabelText(/^Description/), "Internet Service");
    await user.type(screen.getByLabelText(/^Amount/), "50000");
    await user.type(screen.getByLabelText(/^Expense account/), "Rent");
    await user.click(await screen.findByRole("option", { name: /Rent/ }));
    await user.type(screen.getByLabelText(/^Paid from/), "Main");
    await user.click(
      await screen.findByRole("option", { name: /Main account/ }),
    );
    await user.type(screen.getByLabelText("Reference"), "TEST-EXPENSE-50000");
    if (method)
      await user.selectOptions(screen.getByLabelText("Payment method"), method);
    await user.click(screen.getByRole("button", { name: "Record expense" }));
    const confirm = await screen.findByRole("dialog");
    await user.click(
      within(confirm).getByRole("button", { name: "Record and post" }),
    );
    await waitFor(() => expect(ledger.expenses.record).toHaveBeenCalled());
    return { user, ledger };
  };

  it("records money already spent, with how it was paid and where it left from", async () => {
    const { ledger } = await recordExpense("cheque");
    expect(ledger.expenses.record).toHaveBeenCalledWith({
      expenseDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      expenseAccountId: id(1),
      bankAccountId: id(4),
      amount: "50000.00",
      description: "Internet Service",
      reference: "TEST-EXPENSE-50000",
      paymentMethod: "cheque",
    });
  });

  it("returns to the expenses register afterwards, not to a journal", async () => {
    const { ledger } = await recordExpense();
    await waitFor(() => expect(window.location.hash).toBe("#/expenses"));
    expect(
      await screen.findByRole("button", { name: "New expense" }),
    ).toBeTruthy();
    // The register is re-read from the service rather than patched locally.
    await waitFor(() =>
      expect(vi.mocked(ledger.expenses.list).mock.calls.length).toBeGreaterThan(
        1,
      ),
    );
  });

  it("shows how each expense was paid in the register", async () => {
    const ledger = fakeLedger();
    vi.mocked(ledger.expenses.list).mockResolvedValue({
      ok: true,
      data: {
        items: [
          {
            id: id(7),
            expenseDate: "2026-09-25",
            reference: "TEST-EXPENSE-50000",
            description: "Internet Service",
            total: "50000.00",
            journalId: id(8),
            payeeName: null,
            expenseAccountCode: "6100",
            expenseAccountName: "Internet",
            bankAccountName: "Main account",
            paymentMethod: "bank_transfer",
          },
        ],
        hasMore: false,
      },
    } as never);
    mount("#/expenses", ledger);
    const table = await screen.findByRole("grid", { name: /Expenses/i });
    expect(await within(table).findByText("Bank transfer")).toBeTruthy();
    expect(within(table).getByText("Main account")).toBeTruthy();
    expect(table.textContent).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/i);
  });

  it("refuses an expense payment method the accounting service does not define", () => {
    const base = {
      expenseDate: "2026-09-25",
      expenseAccountId: id(1),
      bankAccountId: id(4),
      amount: "50000.00",
      description: "Internet Service",
    };
    expect(parseExpenseInput({ ...base, paymentMethod: "cash" }).ok).toBe(true);
    expect(parseExpenseInput({ ...base, paymentMethod: "airtime" }).ok).toBe(
      false,
    );
    const withOrg = parseExpenseInput({ ...base, organizationId: id(2) });
    expect(withOrg.ok && "organizationId" in withOrg.data).toBe(false);
  });
});

describe("register contracts", () => {
  it("asks the accounting service for the working period's payments instead of filtering a page", async () => {
    const ledger = fakeLedger();
    vi.mocked(ledger.payments.list).mockResolvedValue({
      ok: true,
      data: { items: [], hasMore: false },
    } as never);
    mount("#/receipts", ledger);
    await waitFor(() => expect(ledger.payments.list).toHaveBeenCalled());
    const query = vi.mocked(ledger.payments.list).mock.calls[0]![0] as Record<
      string,
      unknown
    >;
    expect(query.paymentType).toBe("customer_receipt");
    expect(query.fromDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(query.toDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // The renderer never supplies the organization; the main process adds it.
    expect("organizationId" in query).toBe(false);
  });

  it("says so when more payments exist than the register holds", async () => {
    const ledger = fakeLedger();
    vi.mocked(ledger.payments.list).mockResolvedValue({
      ok: true,
      data: {
        items: [
          {
            id: id(6),
            paymentType: "customer_receipt",
            paymentDate: "2026-05-04",
            reference: "RCT-1",
            amount: "120.00",
            status: "posted",
            journalId: id(7),
            partyName: "Fictional Customer",
            partyId: id(3),
            bankAccountName: "Main account",
          },
        ],
        hasMore: true,
      },
    } as never);
    mount("#/receipts", ledger);
    expect(await screen.findByText(/Showing the first 200/)).toBeTruthy();
  });

  it("checks payment list dates in the main process and refuses anything else", () => {
    const ok = parsePaymentList({
      paymentType: "customer_receipt",
      fromDate: "2026-05-01",
      toDate: "2026-05-31",
      limit: 200,
    });
    expect(ok.ok && ok.data).toEqual({
      paymentType: "customer_receipt",
      fromDate: "2026-05-01",
      toDate: "2026-05-31",
      limit: 200,
    });
    expect(parsePaymentList({ fromDate: "01/05/2026" }).ok).toBe(false);
    const withOrg = parsePaymentList({ organizationId: id(9) });
    expect(withOrg.ok && "organizationId" in withOrg.data).toBe(false);
  });

  it("tells the user when a picker holds only part of the chart of accounts", async () => {
    const truncated = () =>
      Promise.resolve({
        ok: true as const,
        data: { items: ACCOUNTS, limit: 500, offset: 0, hasMore: true },
      });
    const user = mount("#/expenses", fakeLedger(), PERMISSIONS, {
      accounts: { list: vi.fn(truncated), get: vi.fn(), create: vi.fn() },
    } as never);
    await user.click(
      await screen.findByRole("button", { name: "New expense" }),
    );
    await user.type(screen.getByLabelText(/^Expense account/), "zzzz");
    expect(
      await screen.findByText(/No match among the accounts loaded here/),
    ).toBeTruthy();
  });
});

describe("receipts and expenses", () => {
  it("applies a receipt to an open invoice and confirms before posting", async () => {
    const ledger = fakeLedger();
    vi.mocked(ledger.documents.open).mockResolvedValue({
      ok: true,
      data: [
        {
          id: id(6),
          number: "INV-7",
          reference: null,
          documentDate: "2026-05-01",
          dueDate: "2026-05-31",
          total: "120.00",
          amountPaid: "0.00",
          balanceDue: "120.00",
        },
      ],
    });
    vi.mocked(ledger.payments.record).mockResolvedValue({
      ok: true,
      data: { id: id(7), journalId: id(8) },
    });
    const user = mount("#/banking", ledger);
    await user.click(
      await screen.findByRole("button", { name: "New receipt" }),
    );
    await user.type(screen.getByLabelText(/^Customer/), "Fictional");
    await user.click(
      await screen.findByRole("option", { name: /Fictional Customer/ }),
    );
    await user.type(screen.getByLabelText(/^Paid into/), "Main");
    await user.click(
      await screen.findByRole("option", { name: /Main account/ }),
    );
    await user.type(screen.getByLabelText(/^Invoice$|^Invoice\*/), "INV-7");
    await user.click(await screen.findByRole("option", { name: /INV-7/ }));
    // The balance due is offered as the amount applied.
    expect(
      (screen.getByLabelText(/Amount applied/) as HTMLInputElement).value,
    ).toBe("120.00");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(lineRows("receipt allocations")).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Record receipt" }));
    const confirm = await screen.findByRole("dialog", {
      name: /Record and post this receipt/,
    });
    await user.click(
      within(confirm).getByRole("button", { name: "Record and post" }),
    );
    await waitFor(() =>
      expect(ledger.payments.record).toHaveBeenCalledWith({
        kind: "customer_receipt",
        partyId: id(3),
        paymentDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        bankAccountId: id(4),
        // Recorded with the payment, and never used to choose an account.
        paymentMethod: "bank_transfer",
        allocations: [{ documentId: id(6), amount: "120.00" }],
      }),
    );
  });

  it("returns to the payments register after recording, not to a journal", async () => {
    const ledger = fakeLedger();
    vi.mocked(ledger.documents.open).mockResolvedValue({
      ok: true,
      data: [
        {
          id: id(6),
          number: "INV-7",
          reference: null,
          documentDate: "2026-05-01",
          dueDate: "2026-05-31",
          total: "120.00",
          amountPaid: "0.00",
          balanceDue: "120.00",
        },
      ],
    });
    vi.mocked(ledger.payments.record).mockResolvedValue({
      ok: true,
      data: { id: id(7), journalId: id(8) },
    });
    const user = mount("#/receipts", ledger);
    await user.click(
      await screen.findByRole("button", { name: "New receipt" }),
    );
    await user.type(screen.getByLabelText(/^Customer/), "Fictional");
    await user.click(
      await screen.findByRole("option", { name: /Fictional Customer/ }),
    );
    await user.type(screen.getByLabelText(/^Paid into/), "Main");
    await user.click(
      await screen.findByRole("option", { name: /Main account/ }),
    );
    await user.type(screen.getByLabelText(/^Invoice$|^Invoice\*/), "INV-7");
    await user.click(await screen.findByRole("option", { name: /INV-7/ }));
    await user.click(screen.getByRole("button", { name: "Apply" }));
    await user.click(screen.getByRole("button", { name: "Record receipt" }));
    const confirm = await screen.findByRole("dialog", {
      name: /Record and post this receipt/,
    });
    await user.click(
      within(confirm).getByRole("button", { name: "Record and post" }),
    );
    await waitFor(() => expect(ledger.payments.record).toHaveBeenCalled());
    // The accounting entry it produced stays internal.
    await waitFor(() => expect(window.location.hash).toBe("#/receipts"));
    expect(
      await screen.findByRole("button", { name: "New receipt" }),
    ).toBeTruthy();
  });

  it("records an expense only after validation and confirmation", async () => {
    const ledger = fakeLedger();
    vi.mocked(ledger.expenses.record).mockResolvedValue({
      ok: true,
      data: { id: id(7), journalId: id(8) },
    });
    const user = mount("#/expenses", ledger);
    await user.click(
      await screen.findByRole("button", { name: "New expense" }),
    );
    await user.click(screen.getByRole("button", { name: "Record expense" }));
    expect(screen.getByText("Describe what was bought.")).toBeTruthy();
    expect(screen.getByText("Enter an amount greater than zero.")).toBeTruthy();
    expect(ledger.expenses.record).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/^Description/), "Stationery");
    await user.type(screen.getByLabelText(/^Amount\*?$/), "40");
    await user.type(screen.getByLabelText(/^Expense account/), "Rent");
    await user.click(await screen.findByRole("option", { name: /Rent/ }));
    await user.type(screen.getByLabelText(/^Paid from/), "Main");
    await user.click(
      await screen.findByRole("option", { name: /Main account/ }),
    );
    await user.click(screen.getByRole("button", { name: "Record expense" }));
    const confirm = await screen.findByRole("dialog", {
      name: /Record and post this expense/,
    });
    await user.click(
      within(confirm).getByRole("button", { name: "Record and post" }),
    );
    await waitFor(() =>
      expect(ledger.expenses.record).toHaveBeenCalledWith({
        expenseDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        expenseAccountId: id(1),
        bankAccountId: id(4),
        paymentMethod: "bank_transfer",
        amount: "40.00",
        description: "Stationery",
      }),
    );
  });
});

describe("reports", () => {
  it("renders the trial balance as a statement grouped by account type, with drill-down", async () => {
    const ledger = fakeLedger();
    const row = (
      n: number,
      code: string,
      name: string,
      accountType: string,
      debitBalance: string,
      creditBalance: string,
    ) => ({
      id: id(n),
      code,
      name,
      accountType,
      normalBalance: "debit",
      parentAccountId: null,
      debits: debitBalance,
      credits: creditBalance,
      debitBalance,
      creditBalance,
      normalBalanceAmount: "0",
    });
    vi.mocked(ledger.report).mockResolvedValue({
      ok: true,
      data: {
        name: "trial-balance",
        currencyCode: "XTS",
        generatedAt: "",
        reviewReasons: [],
        data: {
          accounts: [
            row(2, "1000", "Cash", "asset", "300.0000", "0.0000"),
            row(3, "4000", "Sales", "revenue", "0.0000", "300.0000"),
          ],
          totals: {
            totalDebit: "300.0000",
            totalCredit: "300.0000",
            difference: "0.0000",
            isBalanced: true,
          },
        },
      } as never,
    });
    mount("#/trial-balance", ledger);
    const statement = await screen.findByRole("table", {
      name: "Trial balance",
    });
    expect(within(statement).getByText("Assets")).toBeTruthy();
    expect(within(statement).getByText("Revenue")).toBeTruthy();
    expect(within(statement).getByText("Total assets")).toBeTruthy();
    expect(
      within(statement).getAllByText("300.00").length,
    ).toBeGreaterThanOrEqual(4);
    expect(screen.getByText("Balanced")).toBeTruthy();
    // A statement is read-only: nothing in it is an input.
    expect(within(statement).queryAllByRole("textbox")).toHaveLength(0);
    fireEvent.doubleClick(within(statement).getByText("Cash"));
    expect(window.location.hash).toBe(`#/ledger/${id(2)}`);
  });
});

describe("new invoice screen", () => {
  const openForm = async () => {
    const ledger = fakeLedger();
    const user = mount("#/sales", ledger);
    await user.click(
      await screen.findByRole("button", { name: "New invoice" }),
    );
    await screen.findByRole("heading", { level: 1, name: "New invoice" });
    return { user, ledger };
  };

  /** Fills row `index` of the item table in place. */
  const fillItem = async (
    user: ReturnType<typeof mount>,
    index: number,
    description: string,
    quantity: string,
    price: string,
  ) => {
    if (index > 1)
      await user.click(screen.getByRole("button", { name: /Add new item/ }));
    await user.type(
      screen.getByLabelText(`Description, item ${index}`),
      description,
    );
    await user.clear(screen.getByLabelText(`Quantity, item ${index}`));
    await user.type(screen.getByLabelText(`Quantity, item ${index}`), quantity);
    await user.type(screen.getByLabelText(`Unit price, item ${index}`), price);
  };

  it("leads with the customer and shows their details once chosen", async () => {
    const { user } = await openForm();
    const summary = screen.getByRole("complementary", {
      name: "Invoice summary",
    });
    expect(within(summary).getByText("Not chosen yet")).toBeTruthy();

    await user.type(
      screen.getByRole("combobox", { name: "Customer" }),
      "Fictional",
    );
    await user.click(
      await screen.findByRole("option", { name: /Fictional Customer/ }),
    );
    // Small, useful context: what the service already knows about them.
    const context = screen.getByText(
      "billing@example.test · 1 Test Street · XTS",
    );
    expect(context).toBeTruthy();
    expect(within(summary).getByText("Fictional Customer")).toBeTruthy();
    expect(within(summary).getByText("Draft")).toBeTruthy();
  });

  it("totals the items it has been given, and nothing more", async () => {
    const { user } = await openForm();
    const summary = screen.getByRole("complementary", {
      name: "Invoice summary",
    });
    await fillItem(user, 1, "Consulting", "2", "500");
    await fillItem(user, 2, "Hosting", "1", "250.50");

    const table = screen.getByRole("table", { name: "Invoice items" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    // Each row previews its own amount; the service works out the real figures.
    expect(rows[0]?.textContent).toContain("1,000.00");
    expect(rows[1]?.textContent).toContain("250.50");
    expect(within(summary).getAllByText("1,250.50")).toHaveLength(2); // subtotal and total
    // Tax belongs to the accounting service; the screen does not guess at it.
    expect(within(summary).getByText("None")).toBeTruthy();
  });

  it("edits a row in place, and the amount follows", async () => {
    const { user } = await openForm();
    await fillItem(user, 1, "Consulting", "2", "500");
    const table = () => screen.getByRole("table", { name: "Invoice items" });
    expect(
      within(table()).getAllByRole("row").slice(1)[0]?.textContent,
    ).toContain("1,000.00");

    // No dialog, no separate form: the quantity is edited where it is shown.
    await user.clear(screen.getByLabelText("Quantity, item 1"));
    await user.type(screen.getByLabelText("Quantity, item 1"), "3");
    expect(
      within(table()).getAllByRole("row").slice(1)[0]?.textContent,
    ).toContain("1,500.00");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("has one action hierarchy: cancel, save draft, issue", async () => {
    await openForm();
    const header = screen
      .getByRole("heading", { level: 1, name: "New invoice" })
      .closest(".document__head") as HTMLElement;
    expect(
      within(header)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["← Sales", "Cancel", "Save draft", "Issue invoice"]);
    // The summary carries figures, not a second copy of the actions.
    const summary = screen.getByRole("complementary", {
      name: "Invoice summary",
    });
    expect(within(summary).queryAllByRole("button")).toHaveLength(0);
    // The number is the service's to assign; it is never typed.
    expect(screen.getByText("Assigned when saved")).toBeTruthy();
    expect(screen.queryByLabelText(/Invoice no/)).toBeNull();
  });

  it("issues an invoice only after confirming, and posts the one it created", async () => {
    const ledger = fakeLedger();
    vi.mocked(ledger.documents.createBatch).mockResolvedValue({
      ok: true,
      data: {
        results: [
          {
            index: 0,
            ok: true,
            data: {
              id: id(9),
              number: "INV-1",
              total: "1000.00",
              status: "draft",
            },
          },
        ],
        succeeded: 1,
        failed: 0,
      },
    });
    vi.mocked(ledger.documents.postBatch).mockResolvedValue({
      ok: true,
      data: {
        results: [
          {
            index: 0,
            ok: true,
            data: { id: id(9), journalId: id(8), entryNumber: "J-1" },
          },
        ],
        succeeded: 1,
        failed: 0,
      },
    });
    const user = mount("#/sales", ledger);
    await user.click(
      await screen.findByRole("button", { name: "New invoice" }),
    );
    await screen.findByRole("heading", { level: 1, name: "New invoice" });
    await user.type(
      screen.getByRole("combobox", { name: "Customer" }),
      "Fictional",
    );
    await user.click(
      await screen.findByRole("option", { name: /Fictional Customer/ }),
    );
    await fillItem(user, 1, "Consulting", "1", "1000");

    await user.click(screen.getByRole("button", { name: "Issue invoice" }));
    const confirm = await screen.findByRole("dialog", {
      name: "Issue this invoice?",
    });
    expect(within(confirm).getByText(/cannot be edited/)).toBeTruthy();
    await user.click(
      within(confirm).getByRole("button", { name: "Issue invoice" }),
    );

    await waitFor(() =>
      expect(ledger.documents.createBatch).toHaveBeenCalledTimes(1),
    );
    await waitFor(() =>
      expect(ledger.documents.postBatch).toHaveBeenCalledWith({
        kind: "invoice",
        ids: [id(9)],
      }),
    );
    expect(window.location.hash).toBe(`#/sales/${id(9)}`);
  });

  it("saving a draft never sends it to the books", async () => {
    const { user, ledger } = await openForm();
    vi.mocked(ledger.documents.createBatch).mockResolvedValue({
      ok: true,
      data: {
        results: [
          {
            index: 0,
            ok: true,
            data: {
              id: id(9),
              number: "INV-1",
              total: "1000.00",
              status: "draft",
            },
          },
        ],
        succeeded: 1,
        failed: 0,
      },
    });
    await user.type(
      screen.getByRole("combobox", { name: "Customer" }),
      "Fictional",
    );
    await user.click(
      await screen.findByRole("option", { name: /Fictional Customer/ }),
    );
    await fillItem(user, 1, "Consulting", "1", "1000");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() =>
      expect(ledger.documents.createBatch).toHaveBeenCalledTimes(1),
    );
    expect(ledger.documents.postBatch).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says why an invoice was saved but could not be issued, on the invoice", async () => {
    const ledger = fakeLedger();
    vi.mocked(ledger.documents.createBatch).mockResolvedValue({
      ok: true,
      data: {
        results: [
          {
            index: 0,
            ok: true,
            data: {
              id: id(9),
              number: "INV-1",
              total: "1000.00",
              status: "draft",
            },
          },
        ],
        succeeded: 1,
        failed: 0,
      },
    });
    vi.mocked(ledger.documents.postBatch).mockResolvedValue({
      ok: true,
      data: {
        results: [
          {
            index: 0,
            ok: false,
            error: {
              code: "PERIOD_CLOSED",
              message: "The accounting period is closed.",
            },
          },
        ],
        succeeded: 0,
        failed: 1,
      },
    });
    vi.mocked(ledger.documents.get).mockResolvedValue({
      ok: true,
      data: {
        id: id(9),
        number: "INV-1",
        reference: null,
        partyId: id(3),
        partyName: "Fictional Customer",
        documentDate: "2026-09-24",
        dueDate: "2026-10-24",
        status: "draft",
        total: "1000.00",
        amountPaid: "0.00",
        balanceDue: "1000.00",
        journalId: null,
        currencyCode: "XTS",
        subtotal: "1000.00",
        taxTotal: "0.00",
        notes: null,
        lines: [],
        allocations: [],
      },
    } as never);
    const user = mount("#/sales", ledger);
    await user.click(
      await screen.findByRole("button", { name: "New invoice" }),
    );
    await screen.findByRole("heading", { level: 1, name: "New invoice" });
    await user.type(
      screen.getByRole("combobox", { name: "Customer" }),
      "Fictional",
    );
    await user.click(
      await screen.findByRole("option", { name: /Fictional Customer/ }),
    );
    await fillItem(user, 1, "Consulting", "1", "1000");
    await user.click(screen.getByRole("button", { name: "Issue invoice" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Issue invoice",
      }),
    );

    expect(
      await screen.findByText("The accounting period is closed."),
    ).toBeTruthy();
    expect(window.location.hash).toBe(`#/sales/${id(9)}`);
  });

  it("refuses to issue an invoice that is not ready, without asking", async () => {
    const { user, ledger } = await openForm();
    await user.click(screen.getByRole("button", { name: "Issue invoice" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Choose the customer.")).toBeTruthy();
    expect(ledger.documents.createBatch).not.toHaveBeenCalled();
  });

  it("keeps the two discount fields telling the same story, in both directions", async () => {
    const { user } = await openForm();
    await fillItem(user, 1, "Fictional website design", "1", "100000");

    // A percentage drives the money off: 10% of 100,000.
    await user.type(screen.getByLabelText("Discount percent, item 1"), "10");
    await waitFor(() =>
      expect(screen.getByLabelText("Discount amount, item 1")).toHaveProperty(
        "value",
        "10000.00",
      ),
    );
    const amountCell = () =>
      within(screen.getByRole("table", { name: "Invoice items" })).getAllByRole(
        "row",
      )[1]!.textContent;
    expect(amountCell()).toContain("90,000.00");

    // Money off drives the percentage: 15,000 of 100,000 is 15%.
    await user.clear(screen.getByLabelText("Discount amount, item 1"));
    await user.type(screen.getByLabelText("Discount amount, item 1"), "15000");
    await waitFor(() =>
      expect(screen.getByLabelText("Discount percent, item 1")).toHaveProperty(
        "value",
        "15.00",
      ),
    );
    expect(amountCell()).toContain("85,000.00");

    // Changing the quantity keeps a percentage discount honest.
    await user.clear(screen.getByLabelText("Discount amount, item 1"));
    await user.type(screen.getByLabelText("Discount percent, item 1"), "10");
    await user.clear(screen.getByLabelText("Quantity, item 1"));
    await user.type(screen.getByLabelText("Quantity, item 1"), "2");
    await waitFor(() =>
      expect(screen.getByLabelText("Discount amount, item 1")).toHaveProperty(
        "value",
        "20000.00",
      ),
    );
  });

  it("asks what was sold, never which ledger account it belongs to", async () => {
    const { user } = await openForm();
    await fillItem(user, 1, "Consulting", "2", "500");
    const table = screen.getByRole("table", { name: "Invoice items" });
    // No account column, and no account control anywhere on the invoice: the
    // service resolves the company's configured sales revenue account.
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual([
      "Product / Service",
      "Description",
      "Qty",
      "Unit price",
      "Disc %",
      "Disc amount",
      "Tax",
      "Amount",
      "Actions",
    ]);
    const form = screen.getByRole("main");
    expect(
      within(form).queryByLabelText(/income account|revenue account/i),
    ).toBeNull();
    expect(form.textContent).not.toMatch(/income account|revenue account/i);
  });

  it("keeps the company currency as context, not as a field to fill in", async () => {
    await openForm();
    expect(screen.getByText("The company's currency")).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: /Currency/ })).toBeNull();
  });
});
