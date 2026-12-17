# Approved desktop navigation

The product owner approved a compact top navigation in place of the permanent
left sidebar. Its product map remains centralized in
`src/renderer/app/navigation.ts`; `layout/TopNavigation.tsx` renders the
permission-filtered destinations and `layout/UserMenu.tsx` owns settings.

## Visible product structure

```text
Home
  All shortcuts

Sales
  Invoices
  Customers
  Products & Services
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

Company / account menu
  Company
  Users & Access
  Accept invitation
  Sign out
```

Tax and AI Accountant remain recorded as unavailable product concepts. They are
not rendered because no desktop routes exist. Journal remains internal and is
reachable from reliable ledger links, never as normal primary navigation.

## Routes

Existing workspace and record hashes are unchanged. Home quick actions add
deep links such as `#/sales/new`, `#/expenses/new`, `#/customers/new` and
`#/products-services/new`; each opens the existing form for that workspace.
`#/shortcuts` presents all implemented destinations available to the active
membership in responsive grids. It includes Home and settings destinations,
while unavailable concepts and internal-only routes remain omitted.

## Behaviour

- The whole menu trigger, including its label, empty padding and chevron, opens
  or closes the dropdown.
- Only one dropdown stays open. Outside click and Escape close it.
- Arrow Down opens a menu and focuses its current or first item; Arrow keys,
  Home and End move focus.
- A route marks its parent top-level section active. A compact breadcrumb below
  the top bar names the section and destination, including record deep links.
- Unavailable routes and destinations missing the membership's API permission
  are omitted. Empty sections disappear.
- Company switching stays outside the organization-scoped workspace, while the
  workspace remounts and permissions refresh for the selected membership.
- Dropdowns use the shared fixed-position popover, which flips and clamps to the
  Electron viewport.

Development builds also expose UI Lab as developer tooling.
