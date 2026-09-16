# Phase 1 verification

Performed on Windows 11 with Node 22.18.0, Electron 44.3.0 and the accounting
API running at `http://127.0.0.1:3000/api/v1` (`/health` → `{"status":"ok"}`).

## Commands

| Command             | Result                                                   |
| ------------------- | -------------------------------------------------------- |
| `npm run typecheck` | Passed (main + renderer projects).                       |
| `npm run build`     | Passed; `dist/main`, `dist/preload`, `dist/renderer`.    |
| `npm test`          | 5 files, 27 tests passed.                                |
| `npm run smoke:electron` | Passed at 1366×768, 1440×900, 1920×1080 (3 consecutive full runs). |
| `node scripts/smoke-electron.cjs --size=800x560 --size=1024x700` | Passed. |
| `DESKTOP_API_BASE_URL=http://127.0.0.1:3999/api/v1 node scripts/smoke-electron.cjs --size=1366x768 --expect=unavailable` | Passed (unavailable state, shell intact). |

## Tests (`tests/`)

- `shell.test.tsx` — landmarks, single Home heading, real startup facts,
  development-only metadata, no fabricated company/user/financial content,
  no forms or tables.
- `navigation.test.tsx` — Home is the only link and is `aria-current`;
  future modules are inert (`aria-disabled`, no href, no navigation, no
  alerts); navigation model declares one destination; inert items are out of
  the tab order (Tab lands on Home, then “Check connection”).
- `connection.test.tsx` — Connected, unavailable without raw transport text,
  Retry re-runs the probe and recovers, authored configuration messages,
  missing bridge stays stable.
- `security-boundary.test.ts` — preload exposes exactly two methods on fixed
  channels with only `electron` as a runtime import; renderer sources contain
  no fetch/XHR/WebSocket/ipcRenderer/require/node:/URLs; CSP denies
  networking and inline code; `trustedSender` rejects unknown windows,
  subframes, other documents and extra arguments.
- `foundation.test.ts` — configuration defaults and validation; HTTP client
  health success, normalised network failure, contract validation, relative
  path enforcement.

## Electron smoke harness

`scripts/smoke-electron.cjs` launches the built app with loopback remote
debugging, waits for the document and the connection indicator, then checks:
connection state, `typeof require`/`process` are undefined in the renderer,
the bridge has exactly `checkHealth` and `getStartupInfo`, no horizontal
overflow of the document or workspace, banner/navigation/main landmarks,
“Home” heading, one `aria-current` item, one link (`#/`), eight inert
entries, zero console errors/warnings/exceptions, and that renderer `fetch`
is refused by the CSP. Screenshots and logs go to `.artifacts/`.

The harness attaches DevTools only after the document is ready: attaching
while the initial document is still loading makes Electron log an internal
`sandboxed_renderer.bundle.js` error for a context without startup data. That
message was confirmed absent in 11 plain launches (with Chromium console
logging enabled) and is a harness artefact, not an application error.

## Runtime observations

- Window opens, React renderer loads, shell fills the window, sidebar, top
  bar, page header and Home render, API status reflects the real backend.
- Viewports measured: 1354×706, 1426×754 and 1522×754 for the three requested
  window sizes. The 1920×1080 request is clamped by this display, which is
  1536×864 logical (1920×1080 physical at 125% scaling).
- At the 800×560 minimum the sidebar narrows to 188px, the top bar and
  status remain visible and nothing overlaps.
- Screenshots: `.artifacts/shell-1366x768-connected.png`,
  `shell-1440x900-connected.png`, `shell-1920x1080-connected.png`,
  `shell-800x560-connected.png`, `shell-1024x700-connected.png`,
  `shell-1366x768-unavailable.png`, `shell-1366x768-reference-expanded.png`.

# Phase 2 verification

Same environment; the API stayed up at `http://127.0.0.1:3000/api/v1` and was
never called by the Lab.

## Commands

| Command             | Result                                                            |
| ------------------- | ----------------------------------------------------------------- |
| `npm run typecheck` | Passed.                                                           |
| `npm test`          | 11 files, 67 tests passed (27 Phase 1 + 40 Phase 2).              |
| `npm run build`     | Passed (`dist/renderer` ≈ 283 kB JS, 26 kB CSS).                  |
| `npm run tour:lab`  | Passed: full interaction tour at 1366×768; record workspace at 1440×900 and 1920×1080; zero console errors. |
| `node scripts/lab-tour-electron.cjs --size=900x640 --size=1024x700` | Passed (full tour at 900×640). |
| `npm run smoke:electron --expect=connected` | Passed: Phase 1 shell intact, bridge still exactly two methods, CSP still refuses renderer fetch. |

## Phase 2 tests (`tests/`)

- `decimal.test.ts` — exact text round-trips, exponent rejection, sign/zero/
  scale rules, grouping, rounding, BigInt arithmetic.
- `inputs.test.tsx` — MoneyInput text/value/error contract, blur padding,
  negative/zero configuration, help and error associations; DecimalInput
  scale; DateInput ISO value; Field ARIA wiring; TextInput; SearchInput typing,
  clear button and Escape.
- `entity-picker.test.tsx` — label vs internal id, filtering by label and
  secondary text, Arrow/Enter/Escape/Tab behaviour, disabled option skipping,
  `aria-activedescendant`, loading, empty action, error and disabled states.
- `table-tabs-dialog.test.tsx` — DataTable rows/headers/numeric alignment,
  click selection, Arrow/Home/End/Enter, double-click, header sorting,
  loading and empty; Tabs active state and keyboard; ConfirmationDialog focus,
  Tab trap, confirm, Escape/cancel, destructive focus, focus restoration;
  RecordHeader/RecordToolbar including the overflow menu.
- `transaction-grid.test.tsx` — initial row and cell kinds, Add Row with
  stable local key and focus, Remove Row and blank replacement, Tab order,
  Enter progression and row creation, Enter inside an open cell picker,
  caller-supplied and intrinsic validation, required-after-blur.
- `lab.test.tsx` — Lab routed and listed only in development; work list →
  record → back keeps selection; no real financial vocabulary; nothing in
  localStorage.
- Phase 1 suites were kept; `navigation.test.tsx` now expects the dev-only
  UI Lab link alongside Home.

## Electron interaction tour (`scripts/lab-tour-electron.cjs`)

Real keyboard and mouse events through CDP on the built app:

1. Work list renders; click selects DEMO-002; Arrow Down selects DEMO-003;
   Enter opens the record (`h1` = DEMO-003).
2. Tabs: click Related shows the empty state; Arrow Right moves to Activity;
   Arrow Left back; click General.
3. Party picker: type "party b" filters to one option; Enter selects
   "Example Party B"; list closes.
4. Grid money cell: select-all, type "12.5", Tab → "12.50"; Amount shows
   12.50.
5. Date field: typing 15 09 2026 yields `2026-09-15`.
6. Clear Reference and Apply → "Enter a reference." under the field with
   `aria-invalid`.
7. Remove → destructive dialog with `aria-modal`, focus on Cancel, Tab cycles
   Cancel → Remove record → Cancel, Escape closes and focus returns to Remove.
8. Add row → focus on the new Description; type; Enter → Account; type "5000"
   → one match; Enter selects "5000 — Demo Costs"; Enter → Qty; Enter → Rate;
   Enter → Option; Enter → a further row is added and focused.
9. Tab from Description row 1 visits Account, Qty, Rate, Option, Remove row 1,
   Description row 2.
10. Arrow Down in a cell picker opens the list; Escape closes it without
    changing rows; Remove row deletes the trailing blank row and moves focus.
11. Apply returns to the list with DEMO-003 selected; double-click opens
    DEMO-001; editing Notes then Back opens "Discard demo changes?" with focus
    on Discard changes; Keep editing returns to the record.
12. Document and workspace never overflow horizontally at 900×640, 1024×700,
    1366×768, 1440×900 or 1920×1080 (the last clamped to 1522×754 by this
    display); the grid scrolls inside its own region when narrower than
    920px.

Screenshots: `.artifacts/lab-1366x768-0[1-8]-*.png`, `lab-1440x900-0[12]-*.png`,
`lab-1920x1080-0[12]-*.png`, `lab-900x640-*.png`, `lab-1024x700-*.png`.

Two layout defects were found and fixed by the tour: flex children with the
default `min-width: auto` let the grid widen the workspace instead of
scrolling, and visually-hidden cell labels positioned against the document
widened it when scrolled out of view (fixed by making `.field` the
positioning context).

# Phase 3 verification

Environment as before. The owner's live API on port 3000 (already
`initialized`) was only observed; every write scenario ran against a
disposable database and a second, unmodified API instance on port 3001
started purely through environment variables (`scripts/phase3-test-api.cjs`).

## Commands

| Command             | Result                                                             |
| ------------------- | ------------------------------------------------------------------ |
| `npm run typecheck` | Passed.                                                            |
| `npm test`          | 14 files, 106 tests passed (67 from Phases 1–2, 39 new).           |
| `npm run build`     | Passed (`dist/renderer` ≈ 311 kB JS, 29 kB CSS).                   |
| `npm run smoke:electron --expect=connected` | Passed at 1366×768, 1440×900, 1920×1080: identity screen (no stored session), bridge = startup/health/identity with the fixed method set, CSP still refuses renderer fetch, no console problems. |
| `npm run tour:identity` | Passed: all nine scenarios below, plus the full Phase 2 Lab tour inside the authenticated shell. |

## Phase 3 tests (`tests/`)

- `identity-manager.test.ts` — startup without a session (bootstrap fetched,
  no auth header), stored session validated with preferred organization,
  fallback when the saved organization is gone, expired session cleared
  centrally with notice, API unreachable keeps the token and reports
  unavailable, login stores the token and never emits it, invalid credentials
  leave state untouched, logout revokes and clears, offline logout notice,
  organization switch reloads permissions and sets the org header, unknown
  organization rejected, stale switch response discarded, 401 clears / 403
  does not, invitation 401 does not invalidate, company creation refreshes
  bootstrap status, deterministic active-organization policy.
- `session-store.test.ts` — encrypted-at-rest round trip (file never contains
  the token), malformed tokens refused, undecryptable files discarded,
  memory-only fallback without OS encryption, preference file; IPC input
  validation for sign-in, company creation, invitation and organization ids.
- `identity-ui.test.tsx` — startup state before the shell, unavailable vs
  signed out with Retry, section visibility by bootstrap status (fresh,
  initialized, unprovisioned private), expiry notice without raw codes,
  sign-in inline validation/focus/Enter, generic credential error with email
  kept and duplicate submit prevented, show/hide password, Create Company
  fields and currency prefill and confirm mismatch, setup code only when
  required, invitation error mapping, single vs multi organization top bar
  and switch (workspace stays), user menu identity and sign out, pushed
  session revocation returns to Sign in, stale lower-version snapshots
  ignored, permissions from the active membership only.
- `security-boundary.test.ts` — extended: exact preload method set, every
  channel literal matches `IPC_CHANNELS`, one push channel, no token/password
  handling in preload, renderer sources contain no `Bearer`/`authorization`/
  `safeStorage`/`x-organization-id`.
- Phase 1/2 suites unchanged in intent; shell/navigation/connection tests now
  await identity resolution and check the real company/user in the top bar.

## Electron runtime scenarios (`scripts/identity-tour-electron.cjs`)

1. Fresh SINGLE_PC database: Sign in · Create company account · Accept
   invitation; no sidebar. Create Company with real fields (country picker
   fills NGN), confirm-mismatch inline error focuses the field; success returns
   to Sign in with the email prefilled and the "Company created" notice; the
   API now reports `initialized` and the section disappears.
2. Invalid credentials: "The email or password is incorrect.", email kept,
   password cleared. Valid sign-in via Enter: authenticated shell, company name
   in the top bar (no switcher for one membership), user name, owner
   permissions present, `session.bin` exists and is not plaintext, no `token`
   in renderer state.
3. Restart: stored session validated; shell restored; user menu shows email.
4. Session expiry (SQL fixture): restart shows Sign in with "Your session has
   expired…", file cleared, setup not reopened; expiry while running is handled
   centrally on revalidation.
5. Sign out: server session revoked (`revoked_at` set), local file cleared,
   "You have signed out.", still signed out after restart.
6. Invitations: unknown code → "not valid", expired → "has expired", valid →
   new user created and "Invitation accepted…", member signs in as bookkeeper
   with `invoices.view` but not `invoices.post`; re-using the code from the
   user menu → "already been accepted".
7. Organizations: second organization + admin membership (SQL fixture);
   switcher lists both with the current checked; Arrow/Enter switches; active
   id, admin permissions and preference update; the admin invites the owner
   through the API and the owner accepts from the user menu; the owner's saved
   organization is then revoked (SQL) and startup falls back to the remaining
   company without using the stale id.
8. API stopped while authenticated: badge "Accounting service unavailable",
   session retained, shell intact, no raw error; API restarted → Connected.
   API stopped before launch: "Accounting service unavailable" + Retry with the
   stored session retained; Retry after restart restores the shell; the Lab
   still opens in development.
9. Window sizes 1440×900 and 1920×1080 (viewport 1522×754, display-clamped):
   no overflow for the shell or the sign-in screen.

Not exercised at runtime: a 403 from a typed desktop operation (no Phase 3
operation can produce one); the central rule is unit-tested instead.

Screenshots: `.artifacts/identity-*.png`.

Defects found and fixed by the tour: `getState()` returned the memoized
startup snapshot instead of the live one; failed submits tried to focus a
still-disabled field; the harness's abrupt kill prevented Chromium from
flushing the safeStorage key (harness now closes the window like a user).

# Phase 4 verification

Same environment: the owner's live API on :3000 was only observed (smoke).
Every master-data write ran in real Electron against the disposable database
`accountant_phase3` and an unmodified API instance on :3001
(`scripts/master-data-tour-electron.cjs`, which resets and starts it). No file
under `../accountant-api` was changed.

## Commands

| Command             | Result                                                             |
| ------------------- | ------------------------------------------------------------------ |
| `npm run typecheck` | Passed.                                                            |
| `npm test`          | 16 files, 137 tests passed (106 from Phases 1–3 adjusted for the new routes/bridge, 30 new, 1 new boundary assertion). |
| `npm run build`     | Passed (`dist/renderer` ≈ 354 kB JS, 31 kB CSS).                   |
| `npm run smoke:electron` | Passed at 1366×768, 1440×900, 1920×1080 against the live API: bridge = startup/health/identity + five master-data namespaces, permitted module links only, four inert previews, CSP still refuses renderer fetch, no overflow. |
| `npm run tour:master-data` | Passed: seven scenarios below. |
| `npm run tour:identity`, `npm run tour:lab` | Passed unchanged (Phase 2 and 3 regressions). |

## Phase 4 tests (`tests/`)

- `master-data-api.test.ts` — the API module injects the active organization
  into query (reads) and body (writes), serialises only defined filters, uses
  the API's paths and page keys, refuses to call without an organization,
  rejects responses outside the contract, keeps joined ledger labels only when
  sent; the main-process validators accept the API's shapes (optional fields
  absent or cleared), reject bad enums, ids, lengths, dates and
  `organizationId` from the renderer.
- `master-data-ui.test.tsx` (App-level, fake bridge) — customers: list with no
  raw ids, empty state, failure → Retry without raw text, server search
  (debounced) + status filter + local sort, open by Enter/Open and back,
  create with validation, code conflict on the field, new record opens,
  edit + deactivate with confirmation, read-only without manage, route denied
  and link hidden without view, 403 keeps the session, not-found record,
  Load more paging; suppliers contract (supplierCode/address); chart: type,
  normal balance and System badges, local search, server type filter, record
  with parent link + sub-accounts, no edit, create with type-driven normal
  balance and code conflict; bank accounts: masked number, ledger link,
  dependency empty state → chart, create with ledger picker; periods: newest
  first, status filter, record without close actions, date validation,
  duplicate name; organization switch remounts with no carried-over rows or
  search.
- `security-boundary.test.ts` — bridge method set now 11 identity + 17
  master-data methods, 7 frozen objects, channels match main exactly, and no
  master-data call carries an `organizationId` key.

## Electron runtime scenarios (`scripts/master-data-tour-electron.cjs`)

1. Customers: empty state → New customer (validation, email error) → record
   opens with the API's code → Edit phone/address → list search finds by name
   and code (server) → sort by Name → keyboard select + Enter opens → Deactivate
   (confirm) hides from the active list, Inactive filter shows it → Reactivate
   → restart keeps everything (API persisted).
2. Suppliers: create → record → edit → search; supplier fields (address).
3. Chart of accounts + bank accounts: New bank account with an empty chart
   shows the dependency state and "Go to Chart of accounts"; create parent and
   child accounts (normal balance prefilled per type; parent picker); duplicate
   code → field error; type filter; record shows parent link and sub-accounts;
   bank account created against the ledger account; list and record show only
   the masked number; no Edit anywhere.
4. Accounting periods: end < start rejected inline; create; list newest first;
   record shows no close/reopen actions.
5. Organization isolation: company A's customers; switch to B (SQL fixture)
   → empty list, A's record by URL is "could not be found"; back to A → rows
   return; no `organizationId` ever typed.
6. Permissions: auditor invited through the API (no manage permissions):
   lists render read-only (no New/Edit/Deactivate), header says Read-only;
   a bridge-level create returns 403, the session stays signed in and the
   message is a permission sentence, not a raw code.
7. Window sizes 1440×900 and 1920×1080: no overflow in lists or records.

No visible UUID appears in any list, record, dialog or input in any scenario
(asserted on every screen). Screenshots: `.artifacts/p4-*.png`.

Defects found and fixed by the tour: the main validator rejected explicit
`null` for cleared optional fields; the detail list auto-fitted to three
columns on wide windows (capped at two).
