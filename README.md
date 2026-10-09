# Accountant desktop

Electron + React + TypeScript desktop application for the separate accounting
API in `../accountant-api`. This repository contains the desktop only; the API
is never modified from here.

Status: **Home visual rework** — the shell and Home now follow the approved
visual reference (`docs/design-reference/home-dashboard.png`): a light
navigation rail, a compact application bar, a soft neutral workspace and a
card-based financial overview built only from figures the accounting service
produces. See [docs/home-overview.md](docs/home-overview.md). Awaiting product
owner approval before other modules are restyled.

Previously: **UI architecture reset — tables and structured forms**, approved
in principle. Tables browse and review accounting
records; structured forms create and edit them; multi-line transactions use a
line-item form with a review table. The spreadsheet entry surfaces are gone.
See [docs/ui-architecture.md](docs/ui-architecture.md) for the permanent rule.

The desktop is organised as an accounting ERP: a live dashboard; Journal,
Sales, Purchases, Receipts & payments and Expenses registers with structured
entry forms, drafts and batch posting; the chart of accounts with balances and
general ledger drill-down; customer and supplier records with open documents
and statements; and trial balance, profit & loss, balance sheet, ageing and tax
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
| `npm run tour:navigation` | Drives the approved sidebar in real Electron: expansion, active state, deep links, shell stability (dev). |
| `npm run shots:home` | Captures Home at desktop sizes against a disposable API for visual review (dev). |
| `npm run tour:forms` | Journal, invoice, receipt and expense entry forms in real Electron against a disposable API (dev). |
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
    books/      registers (RegisterPage + DataTable) and forms/ (journal, invoice/bill, receipt/payment, expense entry), shared format/hooks/components
    reports/    trial balance, profit & loss, balance sheet, ageing, tax liabilities, general ledger, party statements
    pages/      Dashboard, parties (Customers/Suppliers), AccountsWorkspace (with balances), BankAccountsWorkspace, PeriodsWorkspace
    master-data/ shared work-list/record pieces: PartyWorkspace, PartyEditor, hooks, errors, components
    ui/         Accounting UI toolkit (inputs, picker, table, tabs, dialogs, form/, statement/)
    lab/        Development-only Component Lab (#/lab) with fictional data
    styles/     tokens, base, shell, components, ui, form, statement, books, lab
tests/        Vitest suites
scripts/      clean-output, smoke-electron, lab-tour-electron, identity-tour-electron, master-data-tour-electron, forms-tour-electron, phase3-test-api, generate-countries
docs/         navigation (approved sidebar + change rule), home-overview (Home spec), design-reference/ (approved reference image), ui-architecture (tables + forms rule), erp-redesign (screen spec), architecture, shell, design tokens, accounting UI toolkit, desktop identity, master-data workspaces, verification
```

Project rules (sidebar lock, shell lock, page-scoped design) live in
[CLAUDE.md](CLAUDE.md).

See [docs/navigation.md](docs/navigation.md),
[docs/ui-architecture.md](docs/ui-architecture.md),
[docs/architecture.md](docs/architecture.md), [docs/shell.md](docs/shell.md),
[docs/design-tokens.md](docs/design-tokens.md),
[docs/accounting-ui-toolkit.md](docs/accounting-ui-toolkit.md),
[docs/desktop-identity.md](docs/desktop-identity.md) and
[docs/verification.md](docs/verification.md).
