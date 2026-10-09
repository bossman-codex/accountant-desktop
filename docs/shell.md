# Application shell

The shell follows the approved visual reference
(`docs/design-reference/home-dashboard.png`): a light navigation rail, a
compact application bar and a soft neutral workspace holding white surfaces.
See [ui-architecture.md](ui-architecture.md) for the interaction model and
[design-tokens.md](design-tokens.md) for the values.

## Frame

```text
┌───────────────┬──────────────────────────────────────────────────┐
│ ▣ Accountant  │ ET Example Company   [period]   ● TO Test Owner  │  app bar, 56px
├───────────────┼──────────────────────────────────────────────────┤
│ Dashboard     │ COMPANY OVERVIEW · 01 SEP TO 30 SEP 2026         │
│ BOOKS         │ Financial overview            [secondary] [green]│
│ Journal …     │ ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐             │  summary cards
│ LEDGERS       │ └──────┘ └──────┘ └──────┘ └──────┘             │
│ Chart …       │ ┌───────────────────────┐ ┌──────────────┐      │  2fr + 1fr grid
│ REPORTS       │ └───────────────────────┘ └──────────────┘      │
│ SETUP         │                                                  │
│ ● Development │ workspace (scrolls independently)                │
└───────────────┴──────────────────────────────────────────────────┘
   236px (208px under 1024px wide)
```

`AppShell` is a CSS grid filling the window. The rail spans the full height
with the application bar beside it, as in the reference. The document never
scrolls; only `main#workspace` does, so the bar and rail stay put. Minimum
window size is 800×560.

## Top bar

`<header role="banner">`, 56px, white with a hairline bottom border. It holds
only real state:

- **Left** — the active company: a small initials mark and the real
  membership name (a switcher menu when the user belongs to several).
- **Middle** — the working period every register, ledger and report defaults
  to: the company's accounting periods plus the two date fields, grouped in
  one compact control.
- **Right** — the connection badge *only when something is wrong*, then the
  signed-in user as an initials avatar plus their real name, opening the
  account menu (identity, Accept invitation…, Sign out).

Build details (environment, version) live in the rail footer and the account
menu, not in the bar. The shell renders only after a session is validated.

## Sidebar

A light rail carrying the **approved MVP navigation** — defined once in
`src/renderer/app/navigation.ts` and documented in
[navigation.md](navigation.md), which is also the contract for when it may
change (only when the project owner asks). Home, then the Sales, Purchases,
Banking, Accounting, Reports and Tax sections, then AI Accountant and
Settings; development builds add the UI Lab.

Sections are buttons that expand, one at a time, and the section holding the
current page opens itself — including for deep links and record routes. The
current destination is the child link, filled deep green with white text; its
parent is only marked as holding it. Rows are 34px with a 16px icon and a 6px
radius; children are indented, unicoloured and iconless. Destinations whose
screens do not exist yet (Tax, AI Accountant, Settings children) are shown
quietly and are never links — no placeholder page is invented for them.

The footer carries real build context only: the environment and the desktop
version from the main process. The rail scrolls on its own and is outside the
organization scope, so switching company never remounts it.

## Workspace and Home

The workspace is a soft neutral ground holding white surfaces. Home (`#/`) is
the overview described in [home-overview.md](home-overview.md): an eyebrow
with the working period, the "Financial overview" title, a one-line subtitle
naming the company, real actions on the right, four summary cards and a
2fr + 1fr grid of cards. Module pages keep their own `PageHeader` row.

## API connection indication

The badge reflects `useApiConnection`, which calls the fixed `checkHealth()`
bridge method once on mount and again on Retry / Check connection.

| Status          | Badge text                      | Tone    |
| --------------- | ------------------------------- | ------- |
| `checking`      | Checking connection…            | neutral |
| `connected`     | Connected                       | success |
| `unavailable`   | Accounting service unavailable  | warning |
| `configuration` | API configuration needed        | warning |
| `error`         | Connection error                | danger  |

Status text always accompanies colour. Network and timeout failures map to
fixed sentences; configuration failures show the authored configuration
message; unexpected responses show a fixed sentence. Raw transport text
never reaches the renderer.

## Intentionally excluded in Phase 1

Sign in, company creation, invitations, organisation switching, Customers,
Suppliers, Invoices, Bills, Expenses, payments, Bank accounts, Chart of
accounts, Journals, Accounting periods, Reports, Tax, Payroll, Bank
reconciliation, AI, Documents, Period close, Settings screens, CRUD forms,
tables, entity pickers, dashboards and any accounting logic. The sidebar
entries for these are previews only; no routes or pages exist for them.

## Known limitations

- Connection is checked on start and on demand; there is no background
  polling.
- The native Electron menu is unchanged.
- No packaging, installer, auto-update or production deployment support.
- Windows is the only platform launched during verification.
