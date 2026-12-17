# Desktop identity, session and organization context (Phase 3)

Integrates the approved shell with the accounting API's existing identity
model. The API owns authentication; the desktop's main process owns the
session token; the renderer sees only renderer-safe state. No accounting
module, settings screen or admin tooling was added.

## API contracts used (accountant-api, unmodified)

| Route                           | Auth                            | Desktop use                                                                                                                                                                       |
| ------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /auth/bootstrap-status`    | none                            | `{available, state, requiresSetupCode}` decides whether Create Company Account is offered and whether a setup code is asked for.                                                  |
| `POST /auth/bootstrap`          | none (loopback only on the API) | Create Company Account: `email, password, firstName, lastName?, organizationName, countryCode, currencyCode, setupToken?`. Returns `{initialized:true}`; it does **not** sign in. |
| `POST /auth/login`              | none                            | Sign In: `email, password` → opaque 43-char token, safe user, `expiresAt`, memberships (each with its `permissions`).                                                             |
| `GET /auth/session`             | Bearer                          | Startup validation, organization switch refresh, invitation refresh.                                                                                                              |
| `POST /auth/logout`             | Bearer                          | Sign out (server-side revocation).                                                                                                                                                |
| `POST /auth/invitations/accept` | optional Bearer                 | Accept invitation: `token`, plus `firstName, lastName?, password` for a new user; an existing user must be signed in as the invited email.                                        |

Headers are added centrally: `Authorization: Bearer <token>` and
`X-Organization-Id: <active organization>` (`src/api/client.ts` +
`IdentityManager.security()`). No renderer code knows about them.

## Startup state machine

`IdentitySnapshot.status` is exactly one of:

```text
checking ──(no stored token)────────────────► unauthenticated (+ bootstrap-status)
   │
   ├──(GET /auth/session 200)────────────────► authenticated
   ├──(GET /auth/session 401)────────────────► unauthenticated + notice, token cleared
   └──(network/timeout/5xx)──────────────────► unavailable (token kept; Retry re-validates)
```

The renderer renders a small startup state until the first snapshot arrives,
then exactly one surface: `UnavailableScreen`, `IdentityScreen`, or the
approved `AppShell`. Nothing of the authenticated shell (sidebar, top bar,
module previews) exists in the DOM before authentication.

## Session ownership and storage

- The raw token lives in `IdentityManager` (main process) memory.
- Between launches it is stored OS-encrypted with Electron `safeStorage`
  (DPAPI on Windows) in `userData/session.bin`, written with mode 0600. If OS
  encryption is unavailable the token is memory-only and the user signs in
  after each restart. Undecryptable files are discarded.
- The renderer receives `IdentitySnapshot` only: status, safe user,
  memberships, active organization id, expiry, notice, bootstrap status. A
  test asserts the token never appears in any snapshot and that renderer
  sources contain no `Bearer`/`authorization`/`safeStorage` references.
- Nothing is written to localStorage, sessionStorage, cookies, the DOM or
  logs. Passwords and invitation codes are sent once and cleared from form
  state after submission.
- `userData/preferences.json` holds only the last active organization id
  (not a secret) and is re-validated against real memberships on startup.

## Unauthenticated surface

`IdentityScreen` reflects `bootstrap-status` directly:

| API state                                                                      | Sections shown                                                                |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| `available: true` (SINGLE_PC uninitialized, or PRIVATE/CLOUD `provisioned`)    | Sign in · Create company account · Accept invitation                          |
| `available: false`, `initialized`                                              | Sign in · Accept invitation                                                   |
| `available: false`, `unprovisioned`, `requiresSetupCode: true` (PRIVATE/CLOUD) | Sign in · Accept invitation + note "not yet provisioned for first-time setup" |

Bootstrap status is re-fetched after sign-out and after any cleared session;
it is never derived from session state, so an initialized instance can never
reopen setup because sessions are zero.

### Sign in

Email + password, Enter submits, pending state disables the form and prevents
duplicate submits, inline validation focuses the first invalid field, show/hide
password toggle (`aria-pressed`), API's generic wording on failure ("The email
or password is incorrect.") with the email kept and the password cleared.

### Create company account

Company details (name, country picker → currency code prefilled), owner
details (first/last name, email), security (password ≥ 12 characters shown
before submit, confirmation, setup code only when `requiresSetupCode`). On
success the Sign in section opens with the owner email prefilled and the
notice "Company created. Sign in with the owner email and password." The
section disappears once the API reports `initialized`.

### Accept invitation

Invitation code (43 characters) plus, for a new user, name and password. API
outcomes map to product wording: invalid/revoked, already used, expired,
identity required, sign-in-first (existing user), membership exists. Existing
users accept from the user menu ("Accept invitation…" dialog, code only).

## Session expiry, invalidation and logout

- `ApiClient` calls `security.unauthorized()` once for any 401 on a
  session-bound request that carried a session. `IdentityManager.invalidate()`
  clears the token and storage, publishes `unauthenticated` with a notice by
  code (`AUTH_SESSION_EXPIRED`, `AUTH_SESSION_REVOKED`, `USER_INACTIVE`,
  other), and re-fetches bootstrap status. The renderer receives it through
  the `identity:changed` push channel and returns to Sign in with e.g. "Your
  session has expired. Sign in again to continue."
- 403 (`PERMISSION_DENIED`, `ORGANIZATION_ACCESS_DENIED`) is an ordinary error
  and never clears the session.
- `POST /auth/invitations/accept` uses `auth: "optional"`: its 401
  ("sign in as the invited user") is a form error, not an invalidation.
- Sign out calls `POST /auth/logout`, then clears token, storage, user,
  memberships, active organization and preferences, and re-fetches bootstrap
  status. Offline sign-out still clears locally and says the service could not
  confirm the revocation.

## Network vs authentication

A network failure never clears a session. Before a session is validated the
desktop shows "Accounting service unavailable" with Retry (stored token kept).
While authenticated, the Phase 1 connection badge reports the outage and the
shell stays; "Check connection" re-probes. Raw transport text such as
`ECONNREFUSED` never reaches the UI.

## Organizations

- Memberships come from `GET /auth/session` / login; only active memberships
  of active users are returned by the API.
- Active organization policy (`resolveActiveOrganization`): the requested id if
  still a membership, else the previous one, else the saved preference, else
  the API's first membership (ordered by name), else none.
- One membership: the top bar shows the company name plainly. Several: a
  compact menu (`menuitemradio`, current checked) labelled "Company: X. Switch
  company". Ids are never shown or typed.
- Switching publishes the new active organization immediately, persists the
  preference, then re-fetches `GET /auth/session` so memberships and
  permissions are fresh. A generation counter discards responses from a
  superseded switch, sign-in or sign-out.
- `OrganizationScope` (in `App.tsx`) keys the workspace by organization id, so
  every component under it remounts on switch; the `X-Organization-Id` header
  changes centrally. Future modules mount inside this boundary.
- A saved organization the user can no longer access is ignored at startup;
  losing access while running produces the notice "You no longer have access
  to X. Showing Y instead." No memberships at all shows "No company access"
  inside the shell with the user menu still available.

## Permissions

Each membership carries the API's `permissions` array; the desktop stores it
verbatim and `useIdentity().can(permission)` checks the active membership.
Roles are displayed in the user menu only and never drive authorization. No
permission names are defined in desktop code. Phase 3 gates nothing beyond
switcher availability (memberships > 1); future modules consume `can()`.

## Renderer state

`IdentityProvider` / `useIdentity()` is the single identity source: the latest
snapshot (monotonic `version`; stale results are dropped), derived
`activeMembership` and `can()`, and actions (`signIn`, `signOut`,
`selectOrganization`, `refresh`, `createCompany`, `acceptInvitation`,
`loadBootstrapStatus`, `dismissNotice`). No second store tracks login state.

## Deployment modes

- SINGLE_PC: `requiresSetupCode` false; a fresh database offers Create Company
  Account immediately with no CLI, environment editing or setup code.
- PRIVATE/CLOUD: the desktop asks for the one-time setup code only when the
  API reports `requiresSetupCode`; an unprovisioned instance shows neutral
  copy and no button. The desktop implements no provisioning.

## Verification harness (development only)

- `npm run test-api:reset` / `npm run test-api:start`: disposable database
  `accountant_phase3` (created and migrated with the API's own scripts) and an
  unmodified API instance on port 3001, configured purely through environment
  variables.
- `npm run tour:identity`: drives the built desktop with real input across
  restarts of an isolated profile (`DESKTOP_USER_DATA_DIR`, development only)
  through fresh install, company creation, invalid/valid sign-in, restart,
  expiry, logout, invitations, multi-organization, stale saved organization,
  API outage and reconnect, window sizes, and the full Phase 2 Lab tour.

## Known limitations

- Sessions are validated at startup, on organization switch, on Retry and
  when any session-bound request returns 401; there is no timer-based
  expiry countdown.
- Chromium persists the `safeStorage` key on a delayed write; a process that is
  killed abruptly seconds after first sign-in can lose the key, in which case
  the stored session is discarded and the user signs in again. Normal window
  close is graceful.
- No password change, recovery, MFA, OAuth, member/role administration,
  privacy settings or profile editing (out of scope).
