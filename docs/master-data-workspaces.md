# Master data workspaces (Phase 4)

Customers, Suppliers, Chart of accounts, Bank accounts and Accounting periods
are the first real accounting workspaces. Each follows one pattern — a work
list that opens a record — and reads and writes the existing API only. No
module is form-first, none renders financial data as a single giant card, and
no raw internal identifier is visible or typeable anywhere.

## Scope

| Module             | Route             | List → record | Create | Edit                                        | Permission (view / manage)                    |
| ------------------ | ----------------- | ------------- | ------ | ------------------------------------------- | --------------------------------------------- |
| Customers          | `#/customers`     | Yes           | Yes    | Yes (name, contact, tax id, status)         | `customers.view` / `customers.manage`         |
| Suppliers          | `#/suppliers`     | Yes           | Yes    | Yes (as customers)                          | `suppliers.view` / `suppliers.manage`         |
| Chart of accounts  | `#/accounts`      | Yes           | Yes    | No — the API has no account update          | `accounts.view` / `accounts.manage`           |
| Bank accounts      | `#/bank-accounts` | Yes           | Yes    | No — the API has no bank-account update     | `bank_accounts.view` / `bank_accounts.manage` |
| Accounting periods | `#/periods`       | Yes           | Yes    | No — status belongs to period close (later) | `periods.view` / `periods.manage`             |

Where the API offers no update route the record says so in its header meta
("… fixed once created") rather than offering a dead button. Customers and
suppliers are never deleted: the API's `isActive` flag is exposed as
Deactivate / Reactivate behind a confirmation dialog.

## API contract (inspected, unchanged)

Routes: `GET/POST /customers`, `GET/PATCH /customers/:id`; the same for
`/suppliers`; `GET/POST /accounts`, `GET /accounts/:id`; `GET/POST
/bank-accounts`, `GET /bank-accounts/:id`; `GET/POST /accounting-periods`,
`GET /accounting-periods/:id`. Every read takes `organizationId` in the query,
every write in the body; the desktop main process injects it from the active
membership and the renderer cannot supply it (`tests/security-boundary`).

Field names and enumerations are the API's own and are mirrored in
`src/shared/master-data.types.ts`: `customerCode` / `supplierCode`,
`billingAddress` (customers) vs `address` (suppliers), `accountType`
(`asset | liability | equity | revenue | expense`), `normalBalance`
(`debit | credit`), `isSystemAccount`, `accountNumberMasked` (the API stores
the number and only returns the last four digits), period `status`
(`open | closing | closed | locked`). Page limits are the API's (200; 500 for
accounts). Conflict codes surface as field errors: `CUSTOMER_CODE_EXISTS`,
`SUPPLIER_CODE_EXISTS`, `ACCOUNT_CODE_EXISTS`,
`ACCOUNTING_PERIOD_NAME_EXISTS`; `INVALID_ACCOUNTING_REFERENCE` and
`ACCOUNT_PARENT_NOT_FOUND` attach to the picker that caused them.

## Layers

```text
renderer  pages/parties.tsx (Customers, Suppliers configs) → master-data/PartyWorkspace + PartyEditor
          pages/AccountsWorkspace.tsx, BankAccountsWorkspace.tsx, PeriodsWorkspace.tsx
          master-data/hooks.ts   useDesktop, useQuery (stale-safe), useRememberedState, useDebounced
          master-data/errors.ts  code → product sentence; isNotFound / isForbidden
preload   customers / suppliers / accounts / bankAccounts / periods namespaces (frozen, fixed channels)
main      master-data-input.ts   shape validation mirroring the API's zod schemas; organizationId never accepted
          index.ts               one handler per channel; ApiClientError → Result
api       master-data.api.ts     typed routes; injects organizationId; strict response parsers
```

Renderer components receive plain `Result` values through the bridge and
never see the transport. The organization comes only from the main process's
identity state; switching companies remounts everything under
`OrganizationScope`, so no rows, filters or selections survive into another
company. Remembered list context (search, filters, sort, selection) is keyed
per company and module and lives in memory only.

## Work lists

`WorkList` + `DataTable` (Phase 2). Rows are selectable and open with Enter,
double-click or the toolbar Open button; Arrow/Home/End move the selection;
column headers sort locally. Search is server-side (`search`) for customers
and suppliers, debounced 250 ms; the bounded chart, bank list and period list
filter locally by code/name. Status filters use the API's `isActive` /
period `status`; the default view is active records. Paging is "Load more"
with the API's `hasMore`. Empty, filtered-empty, loading, error (Retry) and
permission-denied (no retry, session kept) states are distinct.

## Records

`RecordHeader` (title, subtitle, status badge, back link, meta) +
`RecordToolbar` (Edit; Deactivate/Reactivate as a secondary action) +
`DetailList` (two columns, dashes for empty values). Accounts show the parent
as a link and their sub-accounts in a table; bank accounts show the linked
ledger account as a link; periods state that status is managed by period
close. Without the manage permission the header says "Read-only" and no
actions render. Not-found records (404, e.g. a record of another company)
show a compact empty state with "Back to list".

## Editors

Dialogs, dismissible (×, Cancel, Escape) except while a save is pending.
Required fields, email format, end ≥ start date and length limits are
checked in the renderer for immediate feedback and re-checked in main; the
API remains authoritative and its errors are mapped to product wording. Party
codes are set once (disabled on edit). New account: the normal balance is
prefilled from the type (asset/expense → debit, otherwise credit) and can be
changed; parent account is an `EntityPicker` over active accounts. New bank
account requires a ledger account; with none available the dialog explains
and offers "Go to Chart of accounts". After a successful create the new
record opens.

## Not in this phase

Invoices, bills, payments, journals, reports, ledger/trial balance, bank
reconciliation, tax, payroll, AI, document intake, period close/reopen,
account or bank-account editing (no API), customer/supplier deletion (no API),
bulk import, admin/settings screens. Sidebar previews for Reports, Tax,
Payroll and Settings remain inert.
