# Role authority — owner, accountant, restricted users

The product decision this records: **the company owner holds ultimate
organizational authority. An accountant may hold deep accounting authority, but
never greater company-level authority than the owner.**

The model was already implemented in the permission architecture; this document
states it, and `accountant-api/api/tests/role-authority.test.ts` proves it
through the HTTP API. Nothing here is enforced only in the desktop: a hidden
button is not a control.

## Permission-based, not role-name-based

Authorization is by explicit permission string
(`accountant-api/api/src/modules/identity/identity.types.ts`), checked at the
service boundary by `requirePermission`. Role names appear in exactly two
places, both deliberate:

- `rolePermissions`, which maps a role to its default permission set;
- `ownerGuard`, which protects owner membership itself (see below).

The desktop's `can("…")` calls mirror the same strings, for UX only.

## The sets

`owner` receives the entire permission vocabulary. Every other role receives a
strict subset of it, asserted directly in the test, so no role can be given
authority the owner lacks:

> for every permission any other role has, the owner has it too

`admin` is defined as "every permission except the governance ones", by deriving
it from `ownerOnlyPermissions`:

```ts
export const ownerOnlyPermissions = [
  "organization.manage_members",
  "organization.manage_privacy",
] as const;
```

Deriving the administrator set rather than listing it means a permission added
in future is operational by default and must be named explicitly to become
owner-only — the decision is recorded in one place.

### Why each is owner-only

| Permission                    | Why owner-only                                                                                                                                                     | Affected routes                                                                                                                                                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `organization.manage_members` | Deciding who has access to the company, and with what authority, is ownership itself. An administrator who could grant access could manufacture its own authority. | `GET`/`PATCH /organization/members`, `GET /organization/roles`, `POST /organization/invitations`, `GET /organization/invitations`, `POST /organization/invitations/:id/revoke` |
| `organization.manage_privacy` | Sets what company data may leave the instance for AI and external document processing — a company-level data policy, not day-to-day operations.                    | `PUT /organization/privacy`                                                                                                                                                    |

Nothing else was removed from `admin`: it keeps every operational permission,
including all accounting, master-data, banking, payroll, tax, reporting,
document and period-close permissions.

## Owner authority

Company-level operations, all requiring `organization.manage_members` or
`organization.manage_privacy`, which an accountant does not have:

| Operation                                | Permission                    | Route                                       |
| ---------------------------------------- | ----------------------------- | ------------------------------------------- |
| Read the company's members               | `organization.manage_members` | `GET /organization/members`                 |
| Change a member's role or status         | `organization.manage_members` | `PATCH /organization/members/:id`           |
| Invite a user                            | `organization.manage_members` | `POST /organization/invitations`            |
| Revoke an invitation                     | `organization.manage_members` | `POST /organization/invitations/:id/revoke` |
| Read the role catalogue                  | `organization.manage_members` | `GET /organization/roles`                   |
| Change AI and external-processing policy | `organization.manage_privacy` | `PUT /organization/privacy`                 |

The owner also holds every accounting permission, so an owner is never forced to
create an accountant user in order to issue an invoice or keep the books.

## Accountant authority

Granted: `organization.view`, customers, suppliers, invoices (view/create/post),
bills (view/create/post), expenses, payments (view/create/post), journals
(create/post/reverse), accounts (view/manage), periods (view/manage), reports,
tax (view/manage), bank (view/reconcile), bank accounts (view/manage), documents
(view/manage), AI use and AI action review.

Deliberately **not** granted: `organization.manage_members`,
`organization.manage_privacy`, `payroll.*` and `period_close.*`. Payroll and
period close belong to `finance_manager`; company administration belongs to the
owner.

The accountant's set is sufficient to complete the accounting workflows it is
offered — proved in the test by an accountant creating a customer and reading
periods, accounts and invoices. An accountant is never shown a workspace it
cannot then act in.

## Operations intentionally owner-only

Three protections, in increasing order of subtlety:

1. **Permission.** No role other than `owner` has
   `organization.manage_members`, so every membership route refuses with
   `403 PERMISSION_DENIED` before any row is read — administrators included.
2. **`ownerGuard`.** A second, independent barrier: a membership whose current
   or intended role is `owner` may only be changed by an owner — _"Only an owner
   may manage owner membership."_ This still holds if a future product decision
   grants some other role `organization.manage_members`, so ultimate authority
   cannot be handed over by a permission edit alone.
3. **`LAST_OWNER_REQUIRED`.** Demoting or deactivating the last active owner is
   refused with `409`: _"At least one active owner must remain."_ The company
   cannot be left ownerless, including by the owner acting on themselves.

Membership changes take a `FOR UPDATE` lock on the organization row first, so
two concurrent edits cannot race past these checks.

There is **no ownership-transfer flow**, and none was invented. Transferring
ownership today means an existing owner promoting another member to `owner` and
then being demoted by that new owner — the last-owner rule makes the order
mandatory.

## Restricted users

`auditor` is read-only: it may read journals, reports, accounts, periods,
customers, suppliers, invoices, bills, expenses, payments and bank accounts, and
may create nothing. `bookkeeper` may record work but not post it, and may not
manage accounts or periods. Both are refused at the service, not merely in the
interface.

## Cross-company isolation

Every route resolves the organization from the request and checks membership, so
a user with no membership in an organization cannot read its books whatever
`organizationId` they send. The desktop never supplies the organization id
itself: the Electron main process injects it.

## Verification

`accountant-api/api/tests/role-authority.test.ts`, run against real
PostgreSQL, covers:

- the accountant's and the admin's permission sets are subsets of the owner's,
  and the admin differs from the owner by exactly `ownerOnlyPermissions`;
- an accountant, an auditor and an admin cannot read members, promote themselves
  to owner, remove the owner, or change privacy policy — and the owner's
  membership row is unchanged afterwards;
- an admin remains a working operator: it reads invoices, accounts, payments,
  expenses and periods, and creates a customer, so narrowing governance did not
  make the role useless;
- authorization precedes validation: a malformed request from an unauthorized
  caller is `403`, the same request from the owner is `400`, and with no session
  it is `401` — with no privacy row written and no invitation created by any
  denied attempt;
- the sole owner cannot demote themselves (`LAST_OWNER_REQUIRED`);
- an accountant can create a customer and read periods, accounts and invoices;
- an auditor cannot create master data but can still read the books;
- neither an owner nor an accountant can read another company's invoices.

## Authorization ordering

Protected organization-scoped routes authorize before they validate, so an
unauthorized caller never learns a route's request shape:

1. authenticate (`requireAuthentication`) → `401` if there is no valid session;
2. resolve the organization from the header, query or body
   (`organizationContext`), which validates that one value alone;
3. authorize the permission (`requirePermission`) → `403`;
4. validate the payload → `400`/`422`;
5. execute.

All accounting and master-data routes were already in this order, because
`financialGuard` maps method and path to a permission and runs as middleware
ahead of every handler. The identity routes under `/organization/*` were not:
they parsed the body first and authorized inside the handler. They now call an
`authorize(req, permission)` helper first.

Defence in depth is unchanged: routes that then open a transaction still
re-check the permission under a row lock (`lockedManager`), so the outer check is
about ordering, not a substitute for the authoritative one.

Unauthenticated, public-by-design routes — sign-in, bootstrap and invitation
acceptance — are untouched, since they have no organization context to authorize
against.

## Known limitations

- Settings → Users & Access has no desktop screen yet (launch blocker B2), so
  these owner-only operations are currently reachable only through the API. The
  authority model is enforced regardless of which client calls it.
- There is no ownership-transfer flow. Transfer means an owner promoting another
  member to `owner`, then being demoted by them; the last-owner rule makes that
  order mandatory.
