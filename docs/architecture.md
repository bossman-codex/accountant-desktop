# Desktop architecture

## Process boundary

```text
React renderer (src/renderer)      sandboxed, contextIsolation, no Node
        ↓ window.accountant
Typed preload (src/preload)        contextBridge, two argument-free methods
        ↓ fixed channels
Electron main (src/main)           validates sender, owns configuration
        ↓
ApiClient (src/api)                one configured origin, bounded JSON
        ↓
Express API                        http://127.0.0.1:3000/api/v1 (development)
```

The renderer never calls the API. Its Content Security Policy sets
`connect-src 'none'`, so even an accidental `fetch` is refused by Chromium.
The preload exposes `getStartupInfo()`, `checkHealth()` and a frozen
`identity` namespace of fixed methods (see [desktop-identity.md](desktop-identity.md));
there is no raw `ipcRenderer`, generic `invoke`, URL, path, header, filesystem,
shell or database access across the bridge, and the session token never
leaves the main process.

## Main process

- `main/index.ts` loads `.env` in development only, validates configuration
  with `config/api.ts`, creates the `ApiClient` with the identity security
  hooks, denies all permission requests, registers the fixed IPC handlers
  (each with an exact argument count and validated argument shape) and opens
  the window. `main/identity.ts` owns the session (see desktop-identity.md);
  `main/session-store.ts` persists it OS-encrypted.
- Every IPC request is authorised by `main/security.ts#trustedSender`: the
  sender must be a known window's main frame showing the bundled renderer
  document (hash ignored) with the exact expected argument count.
- Health requests share one in-flight probe, so repeated clicks cannot fan
  out into parallel HTTP calls.
- `main/window.ts` sets `contextIsolation`, `sandbox`, `nodeIntegration: false`,
  `webSecurity`, denies new windows, navigation and webviews, and loads
  `dist/renderer/index.html` from a `file:` URL. `DESKTOP_WINDOW_SIZE` is a
  development-only initial size used by the smoke harness.

## Configuration

`DESKTOP_API_BASE_URL` must be an `http(s)` URL ending in exactly `/api/v1`
with no credentials, query or fragment. Plain HTTP is allowed only for
loopback hosts; packaged/production builds require HTTPS. In development the
loopback address is the default when the variable is absent. Configuration
problems are reported through `getStartupInfo().config` and the health result
rather than crashing startup.

## HTTP client

`api/client.ts` accepts relative endpoint paths only, applies the configured
timeout, rejects redirects, omits credentials, caps responses at 1 MiB,
parses JSON and validates it with a caller-supplied guard. Session headers
are injected centrally per request (`auth: "session" | "optional" | "none"`)
and a 401 on a session-bound request is reported once to the identity
manager; 403 is an ordinary error. Transport
exceptions are normalised to `ApiError` values with authored messages; raw
messages such as `ECONNREFUSED` never leave the main process.

## Renderer

- Bundled by Vite into `dist/renderer` (`base: './'`) and loaded statically;
  no dev server, so the CSP has no development exceptions.
- `app/bridge.ts` is the single accessor for `window.accountant`.
- `app/identity.tsx` is the single identity state (snapshot from main,
  actions, `can()`); `app/startup.ts` and `app/connection.ts` are small hooks
  over the startup and health bridge methods. Connection status is `checking | connected | unavailable |
  configuration | error`, each with a human-readable label.
- `app/router.ts` is hash routing inside the one trusted document:
  `#/<module>` opens a work list and `#/<module>/<id>` a record, for the
  master-data modules only; `#/lab` resolves to the development Component Lab
  only when the main process reports a development environment. Unknown
  hashes are treated as Home rather than inventing routes.
- `app/navigation.ts` is the sidebar model. Module headings carry children
  filtered by the membership's permissions; items without `href` are inert.
- `master-data/` and `pages/*Workspace.tsx` are the Phase 4 work-list →
  record workspaces; see [master-data-workspaces.md](master-data-workspaces.md).
  Every workspace renders inside `OrganizationScope`, which remounts on a
  company switch.
- `ui/` holds the accounting UI toolkit — field controls, `DataTable`,
  `form/` (structured create/edit layout and line items) and `statement/`
  (read-only statements and ledgers) — and `lab/` the development-only
  Component Lab; see [accounting-ui-toolkit.md](accounting-ui-toolkit.md) and
  [ui-architecture.md](ui-architecture.md) for the interaction model they
  serve: tables browse and review records, structured forms create and edit
  them.
- No global state library and no router dependency were introduced; React
  state and hooks are sufficient for the shell, the toolkit and the Lab.

## Books, ledgers and reports (Phase 5)

- `shared/ledger.types.ts` is the renderer/main contract for journals, invoices,
  bills, payments, expenses, tax options, batch results and reports. Money is
  exact decimal text everywhere.
- `api/ledger.api.ts` wraps the API routes (including the register batch routes
  `/journals|invoices|bills/batch`, `/post-batch` and `/:id/void`). It adds the
  active organization and generates idempotency request ids in main; the renderer
  supplies neither.
- `main/ledger-input.ts` re-checks every argument shape (UUIDs, ISO dates,
  numeric(20,4) money, row limits, report names) before a request leaves main.
- The preload exposes a frozen `ledger` namespace with one fixed channel per
  operation (`journals:*`, `documents:*`, `payments:*`, `expenses:*`,
  `reports:run`).
- `renderer/app/working-period.tsx` holds the company's working period (the open
  accounting period containing today, else the current month). It sits inside
  `OrganizationScope`, so switching company resets it.
- Registers post drafts in batches; payments and expenses have no draft state in
  the API, so their registers record row by row. Reports come from the API's
  ledger reports only; nothing is calculated from document snapshots.

## Build and test

- `tsconfig.main.json` compiles `main`, `preload`, `shared`, `config` and
  `api` to CommonJS in `dist/`. Because `isolatedModules` prevents cross-file
  const-enum inlining, the sandboxed preload repeats the two channel literals
  and type-checks them against `IpcChannelName`.
- `tsconfig.renderer.json` type-checks the React code and tests.
- Vitest with jsdom and Testing Library covers the shell; the same config file
  (`vite.config.mts`) drives the renderer build.
