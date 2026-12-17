# MVP desktop ↔ API contract

Every production operation the current desktop performs, the API contract it
depends on, and the state of that contract. Built by inspecting the current
source of both repositories and by running each operation end to end in real
Electron against the real API on PostgreSQL (`.artifacts/contract-probe.json`).

**This document records contract compatibility only.** A row marked MATCH means
the desktop and the API agree about routes, shapes, scope and permissions — not
that the accounting behind it is proven correct. Financial correctness is
proven separately, per vertical.

## Request path

```text
React renderer  (no fetch, no ipcRenderer, no organizationId)
  → typed preload bridge (window.accountant, frozen, fixed channels)
  → one fixed IPC channel per operation
  → Electron main: shape check (src/main/*-input.ts), active organization and
    request ids injected, session token held in main only
  → central HTTP client (Bearer + X-Organization-Id, 401 invalidates, 403 does
    not sign out)
  → Express API route → zod schema → service → repository → PostgreSQL
  → envelope checked in main before anything reaches the renderer
```

No break was found in this path; it was exercised for all 58 operations below.

## Status counts

| Status                               | Count                          |
| ------------------------------------ | ------------------------------ |
| MATCH                                | 56                             |
| REPAIRED                             | 2                              |
| BLOCKED                              | 0                              |
| DEFERRED BUSINESS-LOGIC VERIFICATION | 6 areas (see the last section) |

## Matrix

Organization scope is identical for every row: the renderer never supplies it;
main injects the active organization (query for reads, body for writes) and the
API authorises it against the caller's membership.

### Customers (Sales → Customers, and every customer picker)

| User action                 | Desktop operation  | HTTP  | Route                                     | Permission         | Status |
| --------------------------- | ------------------ | ----- | ----------------------------------------- | ------------------ | ------ |
| Browse / search / load more | `customers.list`   | GET   | `/customers` (search = name, email, code) | `customers.view`   | MATCH  |
| Open a customer             | `customers.get`    | GET   | `/customers/:id`                          | `customers.view`   | MATCH  |
| New customer                | `customers.create` | POST  | `/customers`                              | `customers.manage` | MATCH  |
| Edit a customer             | `customers.update` | PATCH | `/customers/:id`                          | `customers.manage` | MATCH  |

Responses carry `customerCode`, `name`, contact fields, `currencyCode`,
`isActive` — business-readable throughout; ids are keys only.

### Suppliers (Purchases → Suppliers)

`suppliers.list` / `get` / `create` / `update` → `/suppliers[...]`,
permissions `suppliers.view` / `suppliers.manage`. Search covers name, email and
supplier code. All MATCH.

### Sales → Invoices and Purchases → Bills

| User action                                              | Desktop operation       | HTTP | Route                                                       | Permission                     | Status |
| -------------------------------------------------------- | ----------------------- | ---- | ----------------------------------------------------------- | ------------------------------ | ------ |
| Register (status filter, search, working period, paging) | `documents.list`        | GET  | `/invoices`, `/bills`                                       | `invoices.view` / `bills.view` | MATCH  |
| Open a document                                          | `documents.get`         | GET  | `/invoices/:id`                                             | `invoices.view`                | MATCH  |
| Save draft (one or many)                                 | `documents.createBatch` | POST | `/invoices/batch`                                           | `invoices.create`              | MATCH  |
| Issue / post drafts                                      | `documents.postBatch`   | POST | `/invoices/post-batch`                                      | `invoices.post`                | MATCH  |
| Void a draft                                             | `documents.voidDraft`   | POST | `/invoices/:id/void`                                        | `invoices.create`              | MATCH  |
| Open items for a payment                                 | `documents.open`        | GET  | `/customers/:id/open-invoices`, `/suppliers/:id/open-bills` | `invoices.view` / `bills.view` | MATCH  |
| Tax choices for a line                                   | `documents.taxOptions`  | GET  | `/tax-options?documentType&onDate`                          | `tax.view`                     | MATCH  |

- **Business-readable list:** `number` (INV-00001), `partyName`, dates, status,
  `total`, `amountPaid`, `balanceDue`. No id is displayed.
- **Totals are the backend's.** The desktop sends only description, quantity,
  unit price, account and an optional verified tax option; `subtotal`,
  `taxTotal`, `total`, `amountPaid` and `balanceDue` are computed and persisted
  by the API. The form's running total is a preview and is replaced by the
  saved document's figures.
- **Status contract:** `draft | approved | posted | partially_paid | paid |
voided` — the same strings in the database CHECK constraint, the API and the
  desktop. No lifecycle state (such as "overdue") is invented in the UI.
- **Draft round-trip:** party, both dates, reference, notes and every line
  (description, quantity, unit price, account code + name, tax label) come back
  from `GET /invoices/:id`; verified in Electron by saving a draft and reopening
  it.
- **Issuing** is create-then-post over two calls. The draft is committed first,
  so a refusal by the posting engine leaves a saved draft and the service's own
  reason is shown on that draft. Nothing is shown as issued before the API
  confirms it.

### Payments (Sales → Payments, Purchases → Payments)

| User action                     | Desktop operation | HTTP | Route                                      | Permission        | Status       |
| ------------------------------- | ----------------- | ---- | ------------------------------------------ | ----------------- | ------------ |
| Register for the working period | `payments.list`   | GET  | `/payments`                                | `payments.view`   | **REPAIRED** |
| Record a receipt / payment      | `payments.record` | POST | `/customer-receipts`, `/supplier-payments` | `payments.create` | MATCH        |

**REPAIR — the payment register's working period**

BEFORE
Desktop expected: the payments of the working period.
Backend provided: `/payments` filtered only by payment type and party. The
register asked for the newest 200 payments and filtered them by date in the
renderer, so a payment inside the period but older than the 200th newest was
silently missing.

REPAIR
`listPaymentSchema` and the list query in
`api/src/modules/payments/payment.operations.ts` gained inclusive `fromDate` and
`toDate` filters on `payment_date`. The desktop contract
(`shared/ledger.types.ts`), the main-process shape check
(`main/ledger-input.ts`) and the register (`books/CashWorkspaces.tsx`) pass the
working period; the client-side filter is gone and the register discloses when
more than 200 payments match.

AFTER
Desktop receives: the period's payments from the service, with `hasMore` telling
the truth about the rest.

### Expenses (Purchases → Expenses)

`expenses.list` → `GET /expenses` (working period `fromDate`/`toDate`, search
over description, reference and supplier name — exactly what the search box
promises) and `expenses.record` → `POST /expenses`, permissions
`expenses.view` / `expenses.create`. Both MATCH. Expenses stay expenses: payee,
expense account, paid-from bank account, amount, reference, description.

### Banking → Bank Accounts

`bankAccounts.list` / `get` / `create` → `/bank-accounts[...]`, permissions
`bank_accounts.view` / `bank_accounts.manage`. MATCH. The API never returns a
full account number, only `accountNumberMasked`; list responses join the ledger
account's code and name.

### Accounting → Chart of Accounts, Accounting Periods

`accounts.list` / `get` / `create` → `/accounts[...]` (`accounts.view` /
`accounts.manage`); `periods.list` / `get` / `create` → `/accounting-periods`
(`periods.view` / `periods.manage`). MATCH. Account options are shown as
`code — name`; period options as their label.

### Reports

| Report                        | Desktop request                                    | Route                                                | Permission     | Status |
| ----------------------------- | -------------------------------------------------- | ---------------------------------------------------- | -------------- | ------ |
| Trial Balance                 | `report({report:"trial-balance", asOfDate})`       | `/reports/trial-balance`                             | `reports.view` | MATCH  |
| Balance Sheet                 | `report({report:"balance-sheet", asOfDate})`       | `/reports/balance-sheet`                             | `reports.view` | MATCH  |
| Profit & Loss                 | `report({report:"profit-loss", fromDate, toDate})` | `/reports/profit-loss`                               | `reports.view` | MATCH  |
| General Ledger                | `report({report:"general-ledger", …, accountId?})` | `/reports/general-ledger`                            | `reports.view` | MATCH  |
| Receivables / Payables ageing | `report({report:"receivables-ageing"…})`           | `/reports/accounts-receivable-ageing`, `…-payable-…` | `reports.view` | MATCH  |
| Customer / supplier statement | `report({report:"customer-statement"…})`           | `/reports/customers/:id/statement`                   | `reports.view` | MATCH  |
| Tax liabilities               | `report({report:"tax-liabilities", asOfDate})`     | `/reports/tax-liabilities`                           | `tax.view`     | MATCH  |

Every report is requested with `dateBasis=posting_date`, and the desktop renders
the envelope the service returns (accounts, totals, review reasons). **No report
figure is recomputed in the renderer** — there is no arithmetic over report rows
anywhere in `renderer/reports`.

### Home (Financial overview)

| Metric / section                          | Authoritative source                                                                                       |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Cash & bank                               | `trial-balance` rows for the ledger accounts the company's bank accounts post to                           |
| Receivables + overdue                     | `receivables-ageing` (`supportedOutstanding`, buckets)                                                     |
| Payables                                  | `payables-ageing`                                                                                          |
| Net profit / revenue                      | `profit-loss` totals                                                                                       |
| Bank account balances                     | `trial-balance` joined to `bank-accounts`                                                                  |
| Draft invoices / bills / journals to post | `documents.list` / `journals.list` with `status=draft`, shown as `n` or `n+` when the service reports more |
| Recently posted                           | `journals.list` with `status=posted`                                                                       |

Nothing is fabricated: a report that fails shows "Unavailable" with a retry, a
report still loading reserves its space, and a role without `reports.view` is
told rather than shown zeros.

### Tax

`documents.taxOptions` returns only the organization's own **verified** rules in
effect on the document date for that document type
(`taxes/tax-option.service.ts`). A company with no verified rules gets an empty
list and the form says "No tax options"; no rate, jurisdiction or Nigerian tax
rule is hardcoded anywhere in the desktop. Applicability is decided by the
backend, not in React. The Tax workspaces (Overview, Transactions, Review) have
no desktop screens yet and are marked `available: false` in the navigation.

### AI Accountant

Present in the navigation as a reserved destination with no screen and **no
desktop integration at all**: there is no AI bridge operation, no IPC channel
and no renderer code that calls the API's `/ai-accountant/*` routes. The backend
capability exists and is untouched.

### Settings

Company and Users & Access have no desktop screens yet
(`available: false`). The API's organization, member and role routes exist and
are untouched.

### Identity and organizations

Sign in, session validation, sign out, memberships, organization switching,
first-run bootstrap and invitation acceptance all MATCH (`identity.*` channels →
`/auth/*`, `/organizations`). 401 invalidates the session centrally; **403 never
signs the user out** — it is reported as a permission outcome and the session
stays valid (`main/identity.ts`, `tests/identity-manager.test.ts`).

### Journals and payroll (routes that are not MVP navigation)

`#/journal` and `#/payroll` still resolve and their bridge operations
(`journals.*`, `payroll.*`) still match their API routes. They are deliberately
absent from the MVP sidebar and nothing was added to them in this phase.

## Second repair

**REPAIR — a picker that holds only part of the list**

BEFORE
Desktop expected: every customer, supplier, account or bank account to be
findable in a picker.
Backend provided: correct paged responses; the forms load the first 200 (500 for
accounts) and filter locally, so a record beyond that page produced a flat "No
matching customer" — indistinguishable from "does not exist".

REPAIR
`useReferenceData` now reports the API's `hasMore` per list, and the pickers in
the invoice/bill, payment, expense and journal forms say, only when the list was
truncated, that the match is not among the records loaded there.

AFTER
Desktop receives: the same data, and tells the truth about what it searched. No
layout or visual change.

## Money, dates and currency

- **Money** is exact decimal text end to end: PostgreSQL `numeric(20,4)` → `pg`
  strings → API responses → typed desktop strings → string arithmetic in the
  renderer (`ui/decimal.ts`). There is no `parseFloat`/`Number()` on any
  monetary value in either repository, and quantities keep their own precision
  (up to 6 decimals) rather than being treated as integers.
- **Dates** that are accounting values are `DATE` columns selected as
  `::text` and typed as `YYYY-MM-DD` strings; the desktop never constructs a
  `Date` for them, so there is no timezone drift. `generatedAt` and audit times
  remain timestamps.
- **Currency** is the organization's own `currencyCode`, shown as context and
  never editable on a document; no currency symbol or code is hardcoded in the
  renderer.

## Search, filters, sorting and pagination

- **Search**: every search box matches what the API actually searches —
  documents (number, party name, reference), journals (entry number,
  description, reference), expenses (description, reference, payee), customers
  and suppliers (name, email, code), employees (number, name, email). Accounts,
  bank accounts and periods filter within the loaded page and say so in the
  page summary.
- **Filters**: document status, payment type, working period, account type and
  active/inactive all reach the API (payment dates as of this phase).
- **Sorting** is client-side over the rows on screen, which the registers
  disclose ("Showing the first 200 …"); no organization-wide ordering is
  implied.
- **Pagination is truthful**: no screen states a total. Lists show what they
  hold plus the API's own `hasMore` ("more available", "showing the first 200",
  `n+`).

## Deferred to the vertical correctness phases

These are contract-compatible and were **not** proven correct here:

1. Sales: invoice → issue → partial receipt → final receipt → receivables →
   ledger → reports.
2. Purchases: bill → post → supplier payment → payables.
3. Expenses: ledger effect of a recorded expense.
4. Reports: agreement between ageing subledgers, control accounts and the
   trial balance beyond the API's own reconciliation fields.
5. Tax: behaviour once verified tax rules exist for an organization (no
   organization in this phase had any).
6. Issuing an invoice spans two requests (create draft, then post). The draft is
   durable and a failure is reported on it, but the pair is not one transaction;
   whether that should become a single API operation is a product decision.
