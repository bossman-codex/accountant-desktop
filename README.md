# Accountant desktop

Electron + React + TypeScript desktop application for the separate accounting
API in `../accountant-api`. This repository contains the desktop only; the API
is never modified from here.

Status: **Phase 5 — ledger-first ERP redesign.** The desktop is organised as an
accounting ERP: a live dashboard; Journal, Sales, Purchases, Receipts & payments
and Expenses registers where transactions are typed into dense grids, saved as
drafts and posted in batches; the chart of accounts with balances and general
ledger drill-down; customer and supplier records with open documents and
statements; and trial balance, profit & loss, balance sheet, ageing and tax
liability reports, all driven by one working period in the top bar. See
[docs/erp-redesign.md](docs/erp-redesign.md) for the screen specification.
Phases 1–4 (shell, UI toolkit, identity, master data) remain the foundation.

## Prerequisites

- Node.js 22.18+ and npm.
- The accounting API running locally: `npm run dev:api` inside
  `../accountant-api`. The desktop expects `http://127.0.0.1:3000/api/v1`.

## Setup

```powershell
npm install
Copy-Item .env.example .env
```

If `npm install` does not download the Electron binary (postinstall scripts
blocked), run `node node_modules/electron/install.js` once.

`.env` only holds `DESKTOP_API_BASE_URL`. In development it defaults to the
loopback API above, so the file is optional; production requires an explicit
HTTPS address.

## Scripts

| Command                  | What it does                                                        |
| ------------------------ | ------------------------------------------------------------------- |
| `npm run dev`            | Builds main, preload and renderer, then launches Electron.          |
| `npm start`              | Launches the existing build.                                        |
| `npm run build`          | `tsc` for main/preload, Vite for the renderer, into `dist/`.        |
| `npm run typecheck`      | Type-checks both TypeScript projects without emitting.              |
| `npm test`               | Vitest + jsdom shell, navigation, connection and boundary tests.    |
| `npm run smoke:electron` | Launches the built app at several window sizes and verifies the shell (dev). |
| `npm run tour:lab`       | Drives the UI Lab in real Electron with keyboard/mouse and screenshots (dev). |
| `npm run tour:identity`  | Fresh-install → sign-in → restart → expiry → invitations → multi-org tour against a disposable API (dev). |
| `npm run tour:master-data` | Customers, suppliers, chart of accounts, bank accounts and periods workflows, organization isolation and permissions in real Electron against a disposable API (dev). |
| `npm run test-api:reset` / `test-api:start` | Disposable database + unmodified API instance on port 3001 (dev). |

## Layout

```text
src/
  main/       Electron lifecycle, window, IPC handlers, sender validation,
              IdentityManager (session token, 401 handling), session-store
  preload/    contextBridge: startup, health, identity and the five master-data namespaces
  shared/     Renderer <-> main contract (types + fixed channel names)
  config/     API address validation
  api/        Main-process HTTP client (central auth headers), health, identity and master-data routes
  renderer/   React application
    app/        bridge access, identity context, startup + connection hooks, hash route, nav model
    layout/     AppShell, TopBar (company + user menu), Sidebar, PageHeader
    pages/identity/ IdentityScreen, SignIn/CreateCompany/AcceptInvitation forms, status screens
    components/ Button, StatusBadge, ConnectionIndicator, InlineNotice, EmptyState, Icon
    books/      registers: JournalWorkspace, TradeWorkspace (sales/purchases), CashWorkspaces (receipts, payments, expenses), shared format/hooks/components
    reports/    trial balance, profit & loss, balance sheet, ageing, tax liabilities, general ledger, party statements
    pages/      Dashboard, parties (Customers/Suppliers), AccountsWorkspace (with balances), BankAccountsWorkspace, PeriodsWorkspace
    master-data/ shared work-list/record pieces: PartyWorkspace, PartyEditor, hooks, errors, components
    ui/         Accounting UI toolkit (inputs, picker, table, tabs, dialogs, grid/)
    lab/        Development-only Component Lab (#/lab) with fictional data
    styles/     tokens, base, shell, components, ui, grid, lab
tests/        Vitest suites
scripts/      clean-output, smoke-electron, lab-tour-electron, identity-tour-electron, master-data-tour-electron, phase3-test-api, generate-countries
docs/         erp-redesign (Phase 5 screen spec), architecture, shell, design tokens, accounting UI toolkit, desktop identity, master-data workspaces, verification
```

See [docs/architecture.md](docs/architecture.md), [docs/shell.md](docs/shell.md),
[docs/design-tokens.md](docs/design-tokens.md),
[docs/accounting-ui-toolkit.md](docs/accounting-ui-toolkit.md),
[docs/desktop-identity.md](docs/desktop-identity.md) and
[docs/verification.md](docs/verification.md).
