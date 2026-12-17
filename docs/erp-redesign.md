# ERP redesign: ledger-first desktop

Status: **Phase 5 — replaces the Phase 1–4 "admin panel" direction.** This document
is the screen specification the desktop is built against. It supersedes the
product rules in `accounting-ui-toolkit.md` where they conflict ("lists lead to
records" is no longer the organising idea; the ledger is).

## 1. Why the direction changed

Phases 1–4 were built in database-dependency order (shell → identity → customers,
accounts, periods) and mirrored the API's resources one screen per table. The
result was a set of setup screens with no money on them: no balances, no
transactions, no ledgers, no reports. An accounting ERP is organised the other
way round:

1. **Books first.** Day-to-day work happens in registers (journal, sales,
   purchases, bank). Setup records are created from inside those registers when
   they are needed.
2. **Tables to review, forms to enter.** Every register is a table of what has
   been recorded. A transaction is entered in a structured form opened from
   that table, and multi-line documents use a line-item form with a review
   table (see [ui-architecture.md](ui-architecture.md)). Spreadsheet-style cell
   entry is no longer part of this product.
3. **Every number drills down.** Balance → ledger → journal → source document.
4. **Drafts, then batch posting.** Rows save as drafts; an accountant reviews and
   posts the selection. Posted entries are never edited; they are reversed.

## 2. Principles that bind every screen

| Rule             | Detail                                                                                                                                                                         |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Money            | Right-aligned, tabular figures, two decimals on screen (API keeps four), thousands separators, negative as `(1,234.00)`, currency code in the column header not in every cell. |
| Dates            | ISO in data, locale short date on screen (`15 Sep 2026`).                                                                                                                      |
| Period           | One working period in the top bar (from–to dates, with shortcuts to the company's accounting periods). Registers and reports default to it.                                    |
| Density          | 28–30px rows, compact headers, no cards around tables, no empty decorative space.                                                                                              |
| Status           | Draft (grey), Posted (green), Part paid (blue), Paid (green), Voided (grey, struck).                                                                                           |
| Keyboard         | Tab moves through form controls; Enter inside a line-item form adds the line; Arrow/Home/End move the selection in a table and Enter opens the selected row.                   |
| Drill-down       | Double-click / Enter on any row opens the next level. Every balance links to the ledger rows that make it up.                                                                  |
| Errors           | Per row, under the row, in the API's authored words. A failed row never blocks the rows that succeeded.                                                                        |
| Nothing invented | No tax rate, account, or statutory rule is created by the UI. Tax on a line is only ever a verified tax option from the API.                                                   |

## 3. Navigation

```
Dashboard
BOOKS
  Journal              (manual journal vouchers)
  Sales                (invoice register)
  Purchases            (bill register)
  Receipts & payments  (bank register)
  Expenses             (paid-out register)
LEDGERS
  Chart of accounts    (with balances)
  General ledger
  Customers
  Suppliers
  Bank & cash
REPORTS
  Trial balance
  Profit & loss
  Balance sheet
  Receivables ageing
  Payables ageing
  Tax liabilities
SETUP
  Accounting periods
```

Tax administration, payroll, period close, bank reconciliation and documents are
not shown until their desktop screens exist. The sidebar never shows greyed
"coming soon" items. The UI Lab stays development-only.

Top bar: product name · company switcher · **working period (from/to + period
shortcuts)** · user menu. Connection status only appears when the API is not
reachable. Version/environment move to the user menu.

## 4. Dashboard

One screen, all live, all drillable. Data comes from existing reports for the
working period.

| Tile / panel                                                          | Source                                                                                  | Drills to                       |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------- |
| Cash & bank (sum of bank/cash ledger balances as at period end)       | `GET /reports/trial-balance` filtered to bank ledger accounts from `GET /bank-accounts` | General ledger for that account |
| Receivables outstanding · overdue                                     | `GET /reports/accounts-receivable-ageing`                                               | Receivables ageing              |
| Payables outstanding · overdue                                        | `GET /reports/accounts-payable-ageing`                                                  | Payables ageing                 |
| Revenue · expenses · net profit for the period                        | `GET /reports/profit-loss`                                                              | Profit & loss                   |
| Needs attention: draft invoices, draft bills, draft journals (counts) | `GET /invoices?status=draft`, `/bills?status=draft`, `/journals?status=draft`           | The register filtered to drafts |
| Trial balance check (balanced / out by X)                             | trial balance totals                                                                    | Trial balance                   |
| Recent posted journals (last 10)                                      | `GET /journals?status=posted`                                                           | Journal detail                  |

## 5. Registers (entry)

Every register has the same layout:

```
┌ Page header: title · [New <document>]                                          ┐
├ Filter bar: Drafts | Posted | All · search · (period from top bar)             ┤
├ REGISTER TABLE (saved records; draft tick column; open on Enter/double-click)  ┤
├ Status line: count · working period · selected drafts                          ┤
└──────────────────────────────────────────────────────────────────────────────────┘
```

"New …" opens the structured entry form for that document. Saving sends the one
document; the register reloads and the new record opens. Ticking drafts in the
table enables "Post selected", which posts them in one batch request and reports
per-row results, and "Void drafts", which removes drafts from the working list
without deleting their audit history.

### 5.1 Journal

Entry form: transaction date · posting date · voucher/reference · narration,
then a line-item form (Account · Line description · Debit · Credit) and the
lines table.

- A line is a debit or a credit, never both; the form says so before the line
  is added.
- The lines table totals debits and credits, and the totals panel says whether
  the entry is balanced or by how much it is out. An entry that does not
  balance cannot be saved.
- The narration belongs to the journal, not to a line.
- Creates: one manual journal draft per voucher (`POST /journals/batch`).
- Register columns: Date · Entry · Reference · Narration · Debit · Credit · Status.
- Posting: `POST /journals/post-batch`.

### 5.2 Sales (invoices)

Entry form: customer · invoice number/reference · document date · due date ·
notes, then a line-item form (Description · Income account · Qty · Unit price ·
Tax) and the lines table with a net total.

- Each line is added explicitly; Edit loads a line back into the form and
  Remove takes it out.
- A customer that does not exist can be created from the picker without leaving
  the form (name and code; the rest is completed later under Ledgers).
- Tax column lists only verified tax options for invoices on that date
  (`GET /tax-options?documentType=invoice`). Empty means untaxed.
- Net is quantity × unit price, shown for checking; the API computes and
  stores the authoritative totals (and the tax, through the tax engine).
- Creates: invoice drafts (`POST /invoices/batch`). Posts: `POST /invoices/post-batch`.
- Register columns: Date · Number · Reference · Customer · Due · Total · Balance due · Status.

### 5.3 Purchases (bills)

Identical to Sales with Supplier, supplier reference and Expense/asset account.
`POST /bills/batch`, `POST /bills/post-batch`.

### 5.4 Receipts & payments

Toggle: **Customer receipts** | **Supplier payments**.

Entry form: party · bank account · date · reference, then an allocation form
(open invoice/bill · amount applied) and the allocations table.

- Choosing a document offers its balance due as the amount applied; a smaller
  amount is a part payment. The API refuses over-allocation.
- The API has no payment draft state: a payment is created and posted in one
  transaction, so the form confirms before recording.
- Register columns: Date · Party · Reference · Bank account · Amount · Status.

### 5.5 Expenses

Entry form: date · amount · reference · description, then where it posts
(expense account · paid from · optional payee). Recorded and posted in one step
(`POST /expenses`) after the same confirmation as 5.4.

## 6. Ledgers

### 6.1 Chart of accounts

Grouped by type (Assets, Liabilities, Equity, Revenue, Expenses) with a subtotal
per group. Columns: Code · Account · Debit balance · Credit balance · Normal
balance side. Balances are as at the working period end
(`GET /reports/trial-balance?includeZeroBalances=true`). Double-click opens the
account's general ledger. "New account" is a compact inline row at the top of
the table, not a separate page.

### 6.2 General ledger

Account picker + working period. Opening balance row, then Date · Entry ·
Reference · Description · Source · Debit · Credit · Running balance, then a
closing balance row (`GET /reports/general-ledger`). Double-click a row opens the
journal; from the journal, the source document.

### 6.3 Customers / suppliers

The list gains **Balance** (from ageing `byParty`). The record gains tabs:
Overview (details + outstanding + overdue) · **Open invoices/bills** ·
**Statement** (`GET /reports/customers/:id/statement` for the working period).

### 6.4 Bank & cash

List gains **Book balance** (ledger account balance as at period end). Record
opens straight into that account's ledger.

## 7. Reports

All reports use the working period, have a compact parameter bar, standard
formatting, drill-down, and `Print` (browser print stylesheet). Excel/PDF export
is listed in §9 as an API/desktop follow-up.

| Report                        | Layout                                                                                                           | Drill           |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------- |
| Trial balance                 | Code · Account · Debit · Credit, totals, balanced indicator                                                      | Account ledger  |
| Profit & loss                 | Revenue section, Expense section, net profit                                                                     | Account ledger  |
| Balance sheet                 | Assets / Liabilities / Equity sections, current earnings line shown separately until closing policy is confirmed | Account ledger  |
| Receivables / payables ageing | Party rows with Current · 1–30 · 31–60 · 61–90 · 90+ · Total; reconciliation to the control account              | Party statement |
| Tax liabilities               | Tax account rows with attributed amount, ledger balance, difference                                              | Account ledger  |

The API's `reviewReasons` are shown as a quiet notice under the report title,
never as a modal.

## 8. Documents and journals (detail views)

- **Journal detail**: header (entry, dates, reference, source, status) and lines
  table with totals; links to the source document and to/from its reversal;
  actions: Post (draft), Void (draft), Reverse (posted).
- **Invoice / bill detail**: header, lines with tax, totals, allocations
  (payments), link to the posted journal; actions: Post, Void (draft).

These are views reached by drill-down. They are not the place where
transactions are entered.

## 9. API changes

Added in this phase (accountant-api):

| Endpoint                                                                           | Purpose                                                                         |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `POST /journals/batch`                                                             | Create many manual journal drafts; per-row results.                             |
| `POST /invoices/batch`, `POST /bills/batch`                                        | Create many invoice/bill drafts; per-row results.                               |
| `POST /journals/post-batch`, `POST /invoices/post-batch`, `POST /bills/post-batch` | Post many drafts; each in its own transaction; per-row results.                 |
| `POST /journals/:id/void`, `POST /invoices/:id/void`, `POST /bills/:id/void`       | Void a draft (status `voided`, audited). Posted entries still require reversal. |

Still required (not built in this phase):

- Sequential, human voucher numbers for journals (today `J-<uuid>`).
- Draft state for payments and expenses (today they post immediately).
- Credit notes and debit notes.
- Account and bank-account update endpoints.
- Company settings update (name, TIN, fiscal year).
- Employees endpoints; payroll run listing.
- Tax code/rule administration over HTTP.
- Report export (CSV/XLSX/PDF).
- A single "account balances" endpoint (the trial balance is used meanwhile).

## 10. Implementation status (this phase)

Built: navigation and shell (§3), dashboard (§4), all five registers (§5) with
draft saving, batch posting, voiding and inline customer/supplier creation in
Sales and Purchases, chart of accounts balances and ledger drill-down (§6.1,
§6.2), customer/supplier open documents and statements (§6.3), bank ledger links
(§6.4), all reports in §7 with print styles, journal and invoice/bill detail
views (§8), and the API batch endpoints in §9.

Not yet built: Excel/PDF export, account/bank-account editing, credit notes,
payment and expense drafts, sequential journal numbers (the desktop shows a
shortened `J-XXXXXXXX` label meanwhile), period close, bank reconciliation,
tax administration, payroll and document intake screens.

## 11. What was removed from the desktop

- The connection-debug Home page (replaced by the dashboard).
- Greyed "later phase" sidebar items and the "Greyed modules arrive in later
  phases" note.
- Development/version metadata in the top bar.
- Form-first create pages for transactional work (setup records keep a compact
  create dialog because they are reference data).
