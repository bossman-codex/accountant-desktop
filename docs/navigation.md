# Approved MVP navigation

This is the product owner's navigation contract. It is defined once, in
`src/renderer/app/navigation.ts`, and rendered by `layout/Sidebar.tsx`.

**The sidebar may only change when explicitly requested by the project owner.**
A page redesign, a new route or a new backend capability does not authorise a
navigation change (see [CLAUDE.md](../CLAUDE.md), rules 1–4).

## Structure

```text
Home

Sales
  Invoices
  Customers
  Payments

Purchases
  Bills
  Suppliers
  Expenses
  Payments

Banking
  Bank Accounts

Accounting
  Chart of Accounts
  Accounting Periods

Reports
  Profit & Loss
  Balance Sheet
  Trial Balance
  General Ledger

Tax
  Tax Overview
  Tax Transactions
  Tax Review

AI Accountant

Settings
  Company
  Users & Access
```

Development builds add one entry, **UI Lab**, which is developer tooling rather
than product navigation.

## Destinations

| Navigation | Route | Notes |
|---|---|---|
| Home | `#/` | The financial overview. |
| Sales → Invoices | `#/sales` | Register; `#/sales/<id>` opens a document. |
| Sales → Customers | `#/customers` | |
| Sales → Payments | `#/receipts` | Customer receipts. |
| Purchases → Bills | `#/purchases` | |
| Purchases → Suppliers | `#/suppliers` | |
| Purchases → Expenses | `#/expenses` | |
| Purchases → Payments | `#/payments` | Supplier payments. |
| Banking → Bank Accounts | `#/bank-accounts` | |
| Accounting → Chart of Accounts | `#/accounts` | |
| Accounting → Accounting Periods | `#/periods` | |
| Reports → Profit & Loss | `#/profit-loss` | |
| Reports → Balance Sheet | `#/balance-sheet` | |
| Reports → Trial Balance | `#/trial-balance` | |
| Reports → General Ledger | `#/ledger` | `#/ledger/<accountId>` drills into one account. |
| Tax → Overview / Transactions / Review | — | Screens do not exist yet: shown, quiet, not links. |
| AI Accountant | — | Same: reserved in the structure, no screen invented. |
| Settings → Company / Users & Access | — | Same. |

## Routes that exist but are not navigation

`#/journal` (and journal records), `#/payroll`, `#/receivables`, `#/payables`,
`#/tax-liabilities` and `#/banking` still resolve and are still reachable from
the pages that link to them. They are deliberately **not** in the MVP sidebar:
journal concepts are out of the MVP navigation by the owner's decision, and the
rest are not part of the approved structure. Nothing about them was removed
from the backend or the application.

## Behaviour

- **Sections expand.** Top-level areas with children are buttons with
  `aria-expanded`; their children are links. **One section is open at a time.**
- **Route-aware.** The section holding the current page opens automatically,
  including on a deep link and on record routes (`#/sales/<id>` keeps Sales
  open and Invoices current). A section the user closes by hand stays closed
  until they navigate into another section.
- **One current destination.** The child page carries `aria-current="page"` and
  the green fill; its parent section is only marked as holding the current
  page, so nothing else competes.
- **Permissions.** A real destination the membership cannot view disappears,
  and a section left with nothing disappears with it. Destinations that do not
  exist yet always stay, so the approved shape remains visible.
- **Persistent.** The rail lives outside the organization scope: switching
  company remounts the workspace, never the navigation. Pages cannot change its
  structure, order, labels or width, and it scrolls on its own.
