import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "../src/renderer/app/App";
import { ApiClient } from "../src/api/client";
import { reconciliationApi } from "../src/api/reconciliation.api";
import { DEVELOPMENT_API_BASE_URL } from "../src/config/api";
import {
  parseMatch,
  parseStatementImport,
  parseUnmatch,
} from "../src/main/reconciliation-input";
import type { Membership } from "../src/shared/identity.types";
import type { Result } from "../src/shared/ipc.types";
import type { BankAccount } from "../src/shared/master-data.types";
import type {
  BankStatement,
  BankStatementDetail,
  LedgerLine,
  ReconciliationListItem,
  ReconciliationSummary,
  StatementLine,
} from "../src/shared/reconciliation.types";
import {
  MEMBERSHIP_A,
  authenticatedSnapshot,
  fakeIdentity,
  installBridge,
} from "./helpers";

// ---- Fixtures (clearly fictional) -----------------------------------------
const ids = (n: number) =>
  `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const BANK_ID = ids(1);
const STATEMENT_ID = ids(2);
const SESSION_ID = ids(3);
const ok = <T,>(data: T): Result<T> => ({ ok: true, data });
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const RECONCILER: Membership = {
  ...MEMBERSHIP_A,
  permissions: [
    ...MEMBERSHIP_A.permissions,
    "bank_accounts.view",
    "accounts.view",
    "bank.view",
    "bank.reconcile",
  ],
};
const VIEWER: Membership = {
  ...MEMBERSHIP_A,
  permissions: [...MEMBERSHIP_A.permissions, "bank_accounts.view", "bank.view"],
};

const bank: BankAccount = {
  id: BANK_ID,
  accountName: "Operating Account",
  bankName: "Fictional Bank",
  accountNumberMasked: "****1111",
  currencyCode: "XTS",
  ledgerAccountId: ids(9),
  isActive: true,
  ledgerAccountCode: "1000",
  ledgerAccountName: "Bank",
};
const statement: BankStatement = {
  id: STATEMENT_ID,
  bankAccountId: BANK_ID,
  statementReference: "March 2026",
  periodStart: "2026-03-01",
  periodEnd: "2026-03-31",
  openingBalance: "1000.0000",
  closingBalance: "1450.0000",
  currencyCode: "XTS",
};
const bankLine = (n: number, over: Partial<StatementLine> = {}): StatementLine => ({
  id: ids(4 + n),
  transactionDate: "2026-03-10",
  valueDate: null,
  description: `Fictional line ${n}`,
  reference: `REF-${n}`,
  amount: "500.0000",
  direction: "inflow",
  reviewReasons: [],
  matchId: null,
  matchSessionId: null,
  ...over,
});
const ledgerLine = (n: number, over: Partial<LedgerLine> = {}): LedgerLine => ({
  id: ids(6 + n),
  reportDate: "2026-03-12",
  amount: "500.0000",
  direction: "inflow",
  reference: `RCT-0000${n}`,
  description: "Customer receipt",
  sourceType: "payment",
  isReversal: false,
  matchId: null,
  matchSessionId: null,
  ...over,
});
const summary = (over: Partial<ReconciliationSummary> = {}): ReconciliationSummary => ({
  id: SESSION_ID,
  bankStatementId: STATEMENT_ID,
  bankAccountId: BANK_ID,
  currencyCode: "XTS",
  periodStart: "2026-03-01",
  periodEnd: "2026-03-31",
  dateBasis: "posting_date",
  status: "in_progress",
  statementOpeningBalance: "1000.0000",
  statementClosingBalance: "1450.0000",
  ledgerOpeningBalance: "1000.0000",
  ledgerClosingBalance: "1500.0000",
  openingDifference: "0.0000",
  difference: "-50.0000",
  statementActivityDifference: "0.0000",
  matchedItems: [],
  matchHistory: [],
  unmatchedBankItems: [
    bankLine(1, { reviewReasons: ["BANK_TRANSACTION_IDENTITY_UNCONFIRMED"] }),
    bankLine(2, { description: "Bank charge", amount: "50.0000", direction: "outflow" }),
  ],
  unmatchedLedgerItems: [ledgerLine(1)],
  reviewRequiredItems: [
    { bankTransactionId: ids(5), reasons: ["BANK_TRANSACTION_IDENTITY_UNCONFIRMED"] },
    { bankTransactionId: ids(6), reasons: ["NO_EXACT_LEDGER_MATCH"] },
  ],
  satisfiesStrictCriteria: false,
  completionPolicy: null,
  canComplete: false,
  isReconciled: false,
  changedSinceCompletion: false,
  completedAt: null,
  reviewReasons: ["RECONCILIATION_COMPLETION_REQUIRES_ACCOUNTANT_CONFIRMATION"],
  ...over,
});
const detail: BankStatementDetail = {
  ...statement,
  transactions: [bankLine(1), bankLine(2, { description: "Bank charge", amount: "50.0000", direction: "outflow" })],
};

function fakeReconciliation(over: Record<string, unknown> = {}) {
  return {
    statements: vi.fn(() => Promise.resolve(ok([statement]))),
    statement: vi.fn(() => Promise.resolve(ok(detail))),
    importStatement: vi.fn(() =>
      Promise.resolve(
        ok({ accepted: true, statementId: ids(8), totalRows: 1, errors: [], reviewRows: [1] }),
      ),
    ),
    list: vi.fn(() => Promise.resolve(ok([] as ReconciliationListItem[]))),
    start: vi.fn(() => Promise.resolve(ok({ id: SESSION_ID }))),
    get: vi.fn(() => Promise.resolve(ok(summary()))),
    candidates: vi.fn(() =>
      Promise.resolve(
        ok({
          bankTransactionId: ids(5),
          status: "requires_review",
          reviewReasons: ["BANK_TRANSACTION_IDENTITY_UNCONFIRMED"],
          candidates: [{ ...ledgerLine(1), automaticEligible: false }],
        }),
      ),
    ),
    match: vi.fn(() => Promise.resolve(ok({ id: ids(8) }))),
    unmatch: vi.fn(() => Promise.resolve(ok({ id: ids(8) }))),
    autoMatch: vi.fn(() => Promise.resolve(ok({ created: 0, needsReview: 2 }))),
    complete: vi.fn(() => Promise.resolve(ok(summary({ status: "completed" })))),
    ...over,
  };
}

let mounted = 0;
function mount(hash: string, reconciliation = fakeReconciliation(), base = RECONCILER) {
  mounted += 1;
  const membership = { ...base, id: `${String(mounted).padStart(8, "0")}-0000-4000-8000-00000000000a` };
  window.location.hash = hash;
  installBridge(
    {
      bankAccounts: {
        list: vi.fn(() => Promise.resolve(ok({ items: [bank], limit: 200, offset: 0, hasMore: false }))),
        get: vi.fn(() => Promise.resolve(ok(bank))),
        create: vi.fn(),
      },
      accounts: {
        list: vi.fn(),
        get: vi.fn(() => Promise.resolve({ ok: false, error: { code: "ACCOUNT_NOT_FOUND", message: "x", status: 404, kind: "http", isNetworkError: false } })),
        create: vi.fn(),
        update: vi.fn(),
      },
      reconciliation,
    } as never,
    fakeIdentity(authenticatedSnapshot({ memberships: [membership], activeOrganizationId: membership.id })),
  );
  render(<App />);
  return { reconciliation, user: userEvent.setup() };
}
/** First paint of a page can be slow while the whole suite runs in parallel. */
const LOAD = { timeout: 5000 };
/** The statement import form page, once it has replaced the bank account record. */
async function importPage() {
  const heading = await screen.findByRole("heading", { name: "Import bank statement" });
  return within(heading.closest(".form-page") as HTMLElement);
}
const grid = (name: string) => screen.getByRole("grid", { name });
const dataRows = (name: string) =>
  Array.from(grid(name).querySelectorAll<HTMLTableRowElement>("tr[data-row]"));

// ---- Bank account page ----------------------------------------------------
describe("statements on the bank account page", () => {
  it("lists statements with their reconciliation status and starts one with an explicit date basis", async () => {
    const { reconciliation, user } = mount(`#/bank-accounts/${BANK_ID}`);
    await waitFor(() => expect(dataRows("Bank statements")[0]?.textContent).toContain("March 2026"), LOAD);
    const row = dataRows("Bank statements")[0]!;
    expect(row.textContent).toContain("1,000.00");
    expect(row.textContent).toContain("1,450.00");
    expect(row.textContent).toContain("Not started");
    expect(reconciliation.statements).toHaveBeenCalledWith(BANK_ID);

    await user.dblClick(row);
    const dialog = await screen.findByRole("dialog", { name: "Start reconciliation" });
    await user.click(within(dialog).getByRole("button", { name: "Start reconciliation" }));
    expect(await within(dialog).findByText("Choose which ledger date to compare.")).toBeTruthy();
    expect(reconciliation.start).not.toHaveBeenCalled();
    await user.selectOptions(within(dialog).getByLabelText(/Compare ledger entries by/), "Posting date");
    await user.click(within(dialog).getByRole("button", { name: "Start reconciliation" }));
    await waitFor(() =>
      expect(reconciliation.start).toHaveBeenCalledWith({ bankStatementId: STATEMENT_ID, dateBasis: "posting_date" }),
    );
    await waitFor(() => expect(window.location.hash).toBe(`#/reconciliations/${SESSION_ID}`));
  });

  it("hides import and start for a member who can only view", async () => {
    mount(`#/bank-accounts/${BANK_ID}`, fakeReconciliation(), VIEWER);
    await waitFor(() => expect(dataRows("Bank statements")[0]?.textContent).toContain("March 2026"), LOAD);
    expect(screen.queryByRole("button", { name: /Import statement/ })).toBeNull();
  });

  it("imports a statement line by line and warns when the lines don't add up", async () => {
    const { reconciliation, user } = mount(`#/bank-accounts/${BANK_ID}`);
    await user.click(await screen.findByRole("button", { name: /Import statement/ }, LOAD));
    const d = await importPage();
    await user.type(d.getByLabelText(/^Statement name/), "April 2026");
    await user.type(d.getByLabelText(/^From/), "2026-04-01");
    await user.type(d.getByLabelText(/^To/), "2026-04-30");
    await user.type(d.getByLabelText(/^Opening balance/), "1450");
    await user.type(d.getByLabelText(/^Closing balance/), "1900");
    await user.type(d.getByLabelText(/^Date/), "2026-04-03");
    await user.selectOptions(d.getByLabelText(/^Money in or out/), "Money in");
    await user.type(d.getByLabelText(/^Amount/), "400");
    await user.type(d.getByLabelText(/^Description/), "Transfer from customer");
    await user.click(d.getByRole("button", { name: "Add line" }));
    expect(d.getByRole("table", { name: "Statement lines" }).textContent).toContain("Transfer from customer");
    expect(await d.findByText(/50\.00 is unaccounted for/)).toBeTruthy();

    await user.click(d.getByRole("button", { name: /Import statement \(1 line\)/ }));
    await waitFor(() => expect(reconciliation.importStatement).toHaveBeenCalledTimes(1));
    const sent = (reconciliation.importStatement.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(sent).toMatchObject({
      bankAccountId: BANK_ID,
      statementReference: "April 2026",
      periodStart: "2026-04-01",
      periodEnd: "2026-04-30",
      openingBalance: "1450.00",
      closingBalance: "1900.00",
      currencyCode: "XTS",
      lines: [
        {
          transactionDate: "2026-04-03",
          description: "Transfer from customer",
          amount: "400.00",
          direction: "inflow",
          reference: null,
          externalTransactionId: null,
          valueDate: null,
        },
      ],
    });
    expect(sent.requestId).toMatch(UUID);
    // Back on the bank account, with a confirmation.
    expect(await screen.findByRole("heading", { name: "Operating Account" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Import bank statement" })).toBeNull();
    expect(await screen.findByText("Statement imported")).toBeTruthy();
  });

  it("asks before discarding a statement that has been started", async () => {
    const { reconciliation, user } = mount(`#/bank-accounts/${BANK_ID}`);
    await user.click(await screen.findByRole("button", { name: /Import statement/ }, LOAD));
    const d = await importPage();
    await user.type(d.getByLabelText(/^Statement name/), "April 2026");
    await user.click(d.getByRole("button", { name: "Cancel" }));
    const ask = await screen.findByRole("dialog", { name: "Discard this statement?" });
    await user.click(within(ask).getByRole("button", { name: "Discard" }));
    expect(await screen.findByRole("heading", { name: "Operating Account" })).toBeTruthy();
    expect(reconciliation.importStatement).not.toHaveBeenCalled();
  });

  it("shows the service's row problems in words when an import is rejected", async () => {
    const reconciliation = fakeReconciliation({
      importStatement: vi.fn(() =>
        Promise.resolve(
          ok({ accepted: false, statementId: null, totalRows: 1, errors: [{ row: 1, code: "BANK_TRANSACTION_DUPLICATE", fields: [] }], reviewRows: [] }),
        ),
      ),
    });
    const { user } = mount(`#/bank-accounts/${BANK_ID}`, reconciliation);
    await user.click(await screen.findByRole("button", { name: /Import statement/ }, LOAD));
    const d = await importPage();
    await user.type(d.getByLabelText(/^Statement name/), "April 2026");
    await user.type(d.getByLabelText(/^From/), "2026-04-01");
    await user.type(d.getByLabelText(/^To/), "2026-04-30");
    await user.type(d.getByLabelText(/^Opening balance/), "0");
    await user.type(d.getByLabelText(/^Closing balance/), "0");
    await user.click(d.getByRole("button", { name: /^Import statement/ }));
    expect(await d.findByText("Line 1 is already on a statement imported for this account.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Import bank statement" })).toBeTruthy();
  });
});

// ---- Banking → Reconciliation ---------------------------------------------
describe("reconciliation landing page", () => {
  const second: BankAccount = { ...bank, id: ids(9), accountName: "Savings Account", accountNumberMasked: "****2222" };
  function mountLanding(accounts: BankAccount[], reconciliation = fakeReconciliation()) {
    const result = mount("#/reconciliations", reconciliation);
    (window.accountant!.bankAccounts.list as ReturnType<typeof vi.fn>).mockImplementation(() =>
      Promise.resolve(ok({ items: accounts, limit: 200, offset: 0, hasMore: false })),
    );
    return result;
  }

  it("shows the first active bank account's statements and switches account", async () => {
    const { reconciliation, user } = mountLanding([bank, second]);
    expect(await screen.findByRole("heading", { name: "Reconciliation" }, LOAD)).toBeTruthy();
    await waitFor(() => expect(dataRows("Bank statements")[0]?.textContent).toContain("March 2026"), LOAD);
    expect(reconciliation.statements).toHaveBeenLastCalledWith(BANK_ID);
    expect(window.accountant!.bankAccounts.list).toHaveBeenCalledWith({ limit: 200, isActive: true });
    await user.selectOptions(screen.getByLabelText(/^Bank account/), "Savings Account · ****2222");
    await waitFor(() => expect(reconciliation.statements).toHaveBeenLastCalledWith(ids(9)));
    expect(document.querySelector(".page, .worklist")!.textContent).not.toMatch(UUID);
  });

  it("opens the import page for the chosen account and returns to the landing page", async () => {
    const { user } = mountLanding([bank]);
    expect(screen.queryByLabelText(/^Bank account/)).toBeNull();
    await user.click(await screen.findByRole("button", { name: /Import statement/ }, LOAD));
    const d = await importPage();
    await user.click(d.getByRole("button", { name: "Cancel" }));
    expect(await screen.findByRole("heading", { name: "Reconciliation" })).toBeTruthy();
  });

  it("says to add a bank account when there is none", async () => {
    mountLanding([]);
    expect(await screen.findByText("No active bank accounts", undefined, LOAD)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Go to Bank Accounts" })).toBeTruthy();
  });
});

// ---- Reconciliation workspace ---------------------------------------------
describe("reconciliation workspace", () => {
  it("shows balances, plain-English reasons and that completion is switched off, with no internal ids", async () => {
    mount(`#/reconciliations/${SESSION_ID}`);
    expect(await screen.findByRole("heading", { name: "March 2026" }, LOAD)).toBeTruthy();
    expect(screen.getByText("Completing reconciliations is switched off for now.")).toBeTruthy();
    const balances = grid("Statement and ledger balances").textContent!;
    expect(balances).toContain("1,450.00");
    expect(balances).toContain("1,500.00");
    expect(balances).toContain("(50.00)");
    expect(balances).toContain("Agrees");
    const lines = grid("Statement lines to match").textContent!;
    expect(lines).toContain("No bank transaction ID, so it is matched by hand");
    expect(lines).toContain("No ledger entry with the same date and amount");
    expect(screen.getByRole("button", { name: "Complete reconciliation" })).toHaveProperty("disabled", true);
    expect(document.querySelector(".page")!.textContent).not.toMatch(UUID);
  });

  it("matches automatically and reports what is left", async () => {
    const { reconciliation, user } = mount(`#/reconciliations/${SESSION_ID}`);
    await user.click(await screen.findByRole("button", { name: "Match automatically" }));
    await waitFor(() => expect(reconciliation.autoMatch).toHaveBeenCalledWith(SESSION_ID));
    expect(await screen.findByText("No new exact matches")).toBeTruthy();
    expect(reconciliation.get).toHaveBeenCalledTimes(2);
  });

  it("matches a line by hand only with a chosen entry and a reason", async () => {
    const { reconciliation, user } = mount(`#/reconciliations/${SESSION_ID}`);
    await waitFor(() => expect(dataRows("Statement lines to match")).toHaveLength(2), LOAD);
    await user.dblClick(dataRows("Statement lines to match")[0]!);
    const dialog = await screen.findByRole("dialog", { name: "Match statement line" });
    const d = within(dialog);
    await waitFor(() => expect(d.getByRole("grid", { name: "Possible ledger entries" }).textContent).toContain("RCT-00001"));
    expect(d.getByText("Different date")).toBeTruthy();
    await user.click(d.getByRole("button", { name: "Match" }));
    expect(await d.findByText("Choose the ledger entry this line belongs to.")).toBeTruthy();
    expect(reconciliation.match).not.toHaveBeenCalled();
    await user.click(dialog.querySelector("tr[data-row]")!);
    await user.type(d.getByLabelText(/^Reason/), "Same receipt; the bank cleared it two days later.");
    await user.click(d.getByRole("button", { name: "Match" }));
    await waitFor(() =>
      expect(reconciliation.match).toHaveBeenCalledWith({
        reconciliationId: SESSION_ID,
        bankTransactionId: ids(5),
        journalLineId: ids(7),
        reason: "Same receipt; the bank cleared it two days later.",
      }),
    );
  });

  it("removes a match only with a reason", async () => {
    const matched = summary({
      unmatchedBankItems: [],
      matchedItems: [
        { id: ids(8), bankTransactionId: ids(5), journalLineId: ids(7), matchType: "manual", matchedAmount: "500.0000", status: "active", matchedAt: "2026-04-02T10:00:00Z", reason: "Same receipt", removedAt: null, removalReason: null },
      ],
    });
    const reconciliation = fakeReconciliation({ get: vi.fn(() => Promise.resolve(ok(matched))) });
    const { user } = mount(`#/reconciliations/${SESSION_ID}`, reconciliation);
    await user.click(await screen.findByRole("tab", { name: /Matched/ }));
    await waitFor(() => expect(dataRows("Matched lines")[0]?.textContent).toContain("Manual"), LOAD);
    await user.click(dataRows("Matched lines")[0]!);
    await user.click(screen.getByRole("button", { name: "Remove match…" }));
    const d = within(await screen.findByRole("dialog", { name: "Remove match" }));
    await user.click(d.getByRole("button", { name: "Remove match" }));
    expect(await d.findByText("Say why this match is being removed.")).toBeTruthy();
    await user.type(d.getByLabelText(/^Reason/), "Wrong receipt");
    await user.click(d.getByRole("button", { name: "Remove match" }));
    await waitFor(() =>
      expect(reconciliation.unmatch).toHaveBeenCalledWith({ reconciliationId: SESSION_ID, matchId: ids(8), reason: "Wrong receipt" }),
    );
  });

  it("offers no changes to a member who can only view", async () => {
    mount(`#/reconciliations/${SESSION_ID}`, fakeReconciliation(), VIEWER);
    expect(await screen.findByRole("heading", { name: "March 2026" }, LOAD)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Match automatically" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Match…" })).toBeNull();
  });
});

// ---- Main-process boundary --------------------------------------------------
describe("reconciliation IPC input", () => {
  const good = {
    requestId: ids(1),
    bankAccountId: ids(2),
    statementReference: "March",
    periodStart: "2026-03-01",
    periodEnd: "2026-03-31",
    openingBalance: "-10.50",
    closingBalance: "0",
    currencyCode: "XTS",
    lines: [{ transactionDate: "2026-03-02", description: "Fee", amount: "10.50", direction: "inflow", reference: "", externalTransactionId: null, valueDate: null }],
  };
  it("accepts a well-formed statement and normalizes empty text to null", () => {
    const parsed = parseStatementImport(good);
    expect(parsed.ok && parsed.data.lines[0]!.reference).toBeNull();
  });
  it("refuses bad shapes before they reach the service", () => {
    for (const bad of [
      { ...good, periodStart: "2026-04-01" },
      { ...good, bankAccountId: "1" },
      { ...good, openingBalance: "1e3" },
      { ...good, lines: [{ ...good.lines[0], amount: "0" }] },
      { ...good, lines: [{ ...good.lines[0], amount: "-5" }] },
      { ...good, lines: [{ ...good.lines[0], direction: "sideways" }] },
      { ...good, lines: Array.from({ length: 101 }, () => good.lines[0]) },
      { ...good, organizationId: ids(3), currencyCode: "xts" },
    ])
      expect(parseStatementImport(bad).ok).toBe(false);
    expect(parseMatch({ reconciliationId: ids(1), bankTransactionId: ids(2), journalLineId: ids(3), reason: "  " }).ok).toBe(false);
    expect(parseUnmatch({ reconciliationId: ids(1), matchId: ids(2), reason: "ok" }).ok).toBe(true);
  });
});

describe("reconciliation API client", () => {
  it("sends the organization, keeps only what the screens need, and counts auto-match results", async () => {
    const calls: { url: string; body: unknown }[] = [];
    const responses: unknown[] = [
      { data: { ...summary(), completedSnapshot: { secret: true }, fingerprint: "abc", completedBy: ids(9), unmatchedLedgerItems: [{ ...ledgerLine(1), journalId: ids(4), reversalOfId: ids(5), sourceId: ids(6) }] } },
      { data: { created: [{}, {}], review: [{}] } },
    ];
    const client = new ApiClient(
      { apiBaseUrl: DEVELOPMENT_API_BASE_URL, timeoutMs: 1000, environment: "test" },
      async (input, init) => {
        calls.push({ url: String(input), body: init?.body ? JSON.parse(String(init.body)) : null });
        return new Response(JSON.stringify(responses.shift()), { status: 200, headers: { "content-type": "application/json" } });
      },
    );
    const api = reconciliationApi(client, () => ids(1));
    const got = await api.get(SESSION_ID);
    expect(calls[0]!.url).toContain(`/reconciliations/${SESSION_ID}?organizationId=${ids(1)}`);
    expect(got).not.toHaveProperty("completedSnapshot");
    expect(got).not.toHaveProperty("fingerprint");
    expect(got.unmatchedLedgerItems[0]).not.toHaveProperty("journalId");
    expect(got.unmatchedLedgerItems[0]!.isReversal).toBe(true);
    expect(await api.autoMatch(SESSION_ID)).toEqual({ created: 2, needsReview: 1 });
    expect(calls[1]!.body).toEqual({ organizationId: ids(1) });
  });
});
