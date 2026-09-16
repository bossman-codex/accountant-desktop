# Application shell (Phase 1)

## Frame

```text
┌──────────────────────────────────────────────────────────────────┐
│ Accountant │ No company selected      ● Connected  Development v │  top bar, 44px
├───────────────┬──────────────────────────────────────────────────┤
│ Home          │ Home                          [Check connection] │  page header, 44px
│ MODULES       │                                                  │
│ Sales …       │ workspace (scrolls independently)                │
│ Settings      │                                                  │
└───────────────┴──────────────────────────────────────────────────┘
   220px (188px under 1024px wide)
```

`AppShell` is a CSS grid filling the window. The document never scrolls;
only the `main#workspace` region does, so the top bar and sidebar stay put.
Minimum window size is 800×560.

## Top bar

`<header role="banner">` with the application name, a divider and the active
company (Phase 3: the real membership name; a compact switcher menu when the
user has several). On the right: the live API connection badge, a
“Development” tag (development builds only), the real desktop version from
`app.getVersion()`, and the current user's menu (identity, Accept
invitation…, Sign out). The shell renders only after a session is validated.

## Sidebar

`<nav aria-label="Primary">` with three groups:

| Group     | Items                                                         | State                          |
| --------- | ------------------------------------------------------------- | ------------------------------ |
| Workspace | Home                                                          | Functional link, `aria-current` |
| Modules   | Sales → Customers; Purchases → Suppliers; Banking → Bank accounts; Accounting → Chart of accounts, Accounting periods (Phase 4, shown per permission); Reports, Tax, Payroll | Functional child links / inert previews |
| System    | Settings (pinned to the bottom)                               | Inert structural preview       |
| Development | UI Lab (development builds only, routes to `#/lab`)        | Functional, not a product module |

Inert items are `<span aria-disabled="true">` with no `href`, are not in the
tab order, are visually subdued, and show no alert when clicked. The
“Available in later phases” note names their status in text. Every item pairs
a 16px inline SVG icon with its label; the sidebar is never icon-only. Row
height is 30px. No collapse behaviour was implemented.

## Workspace and Home

`PageHeader` is one 44px row: title (17px semibold) left, toolbar right.
`HomePage` uses it with a single real action, “Check connection”, and shows:

1. an `InlineNotice` only when the API is unavailable, misconfigured or the
   bridge failed (title, one sentence, Retry);
2. a neutral empty state: “Your accounting workspace will appear here.”;
3. development only: a compact “Connection” panel with the API address,
   environment and last-checked time (all real values);
4. development only: a collapsed “Visual reference” listing the button
   variants and badge tones by their own names.

Nothing on Home is financial data, a form, a table or a chart.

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
