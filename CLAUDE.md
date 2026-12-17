# Project rules — accountant-desktop

Standing instructions for any work in this repository. They outrank a task's
convenience: if a task seems to require breaking one, do the rest of the task
and report the question to the project owner.

## 1. Top navigation is product-owner controlled

The application's top-navigation information architecture is stable and approved
(`src/renderer/app/navigation.ts`, documented in `docs/navigation.md`).

When implementing or redesigning an individual page, module, feature, form,
report, table or workflow, **do not**:

- add navigation items
- remove navigation items
- rename navigation items
- reorder navigation items
- move items between sections
- change navigation grouping
- redesign top-navigation behaviour
- move the primary navigation back to a permanent sidebar
- change top-navigation visual design

unless the project owner explicitly requests a shell or navigation change in
that task.

- A page redesign does **not** imply permission to redesign navigation.
- A new backend capability does **not** imply permission to add it to the
  top navigation.
- A new route does **not** imply permission to add it to the top navigation.
- A visual reference supplied for one page does **not** authorise adopting that
  reference's navigation.

If a feature needs navigation but the task does not authorise navigation changes:
implement the feature without changing the approved top navigation, and report the
navigation question to the project owner.

## 2. The global shell is approved and locked

The approved global shell is the **top navigation**, the **context bar** and the
**workspace background and layout**. Individual page redesigns stay inside the
main workspace. Do not redesign the shell unless explicitly requested.

## 3. Page-scoped design rule

**When a task names a page or workspace to redesign, assume the design scope is
limited to that page's main content area unless the project owner explicitly
authorises changes to the global shell.**

## 4. Routes and navigation are separate

Adding or changing a route is technically separate from changing navigation.
Never expose a route in the top navigation automatically; navigation exposure requires
explicit product-owner approval. Create, edit and detail routes
(`#/sales/<id>`, a new-invoice form, …) are never top-navigation items: the navigation
lists **workspaces**, and those routes live underneath them.

## 5. Never invent product surface

Do not create placeholder pages, fake financial figures, sample rows or
"coming soon" screens to satisfy a navigation entry, a design reference or a
layout. A destination whose screen does not exist may be marked
`available: false` in the navigation config and is omitted from navigation; nothing else
is fabricated. Figures come from the accounting service or are shown as
unavailable.

## 6. Tables browse, forms create

Tables are the primary interface for browsing and reviewing records;
structured forms create and edit them; multi-line transactions use a line-item
form with a review table, never spreadsheet-style cell editing. See
`docs/ui-architecture.md`.

## 7. The backend is read-only from here

`../accountant-api` is not modified from this repository. If a desktop task
appears to need a backend change, stop and report it.

## 8. The secure boundary stays

React renderer → typed preload → fixed IPC channels → Electron main → central
HTTP client → API. No renderer `fetch`, no raw `ipcRenderer`, no generic
request method, no organization id supplied by the renderer.

## 9. Verify, then report

Typecheck, tests and build must pass, and desktop work is verified in real
Electron (`npm run smoke:electron`, the tour scripts, `npm run shots:home`)
against the disposable API on :3001 — never by resetting the owner's live
service on :3000. Report only what was actually run.

## 10. The approved desktop UI is the product contract

The current approved desktop (pages, navigation, structure, labels, columns,
workflow and visual design) is the product contract. Backend and integration
tasks make the API support the approved UI; they do not redesign approved pages
to expose backend implementation details. Top-navigation and global shell changes
still require explicit project-owner authorisation (rules 1–3).

## 11. A successful API response does not prove accounting correctness

HTTP 200 proves contract compatibility only. Business workflows are proven
separately, through persisted state and the financial and reporting effects
they produce. Never report a financial workflow as "working" on the strength of
request/response success.

## 12. Internal ids are implementation details

Customer, supplier, invoice, account, bank-account, period and tax-rule ids are
internal keys. Normal users work with business-readable values (names, document
numbers, account code + name, period labels). Ids are never ordinary data-entry
fields and are not displayed in normal screens.

## 13. Never invent accounting, tax or payroll rules

Rates, thresholds, lifecycle transitions and posting rules come from the
verified backend engines. Where a repair would require an unresolved policy,
stop that repair and report it as REQUIRES ACCOUNTANT CONFIRMATION, REQUIRES
PROJECT OWNER CONFIRMATION or REQUIRES VERIFIED TAX SPECIFICATION.

## 14. A payment and a bank statement transaction are different things

A customer payment or supplier payment is **the business stating that money
changed hands** — usually outside this application, by transfer, cash or
cheque. A bank statement transaction is **the bank's own evidence** that money
entered or left an account. They are distinct business concepts and must stay
distinct in the model. Future reconciliation may link them; it must never
double-count the money, and recording a payment must never fabricate a
statement line.

Payment method (how the money changed hands) is descriptive metadata. The
destination or source **account** is what determines the accounting.

## 15. A direct expense is a purchase that has already been paid

A **direct expense** records money the business has already spent: it posts
Dr expense / Cr the chosen bank or cash account in one event and leaves nothing
owed. It must never create accounts payable, a bill or a payment allocation,
even when a supplier or payee is named on it.

A **bill** records an amount owed to a supplier and is settled later by a
supplier payment.

Keep the two apart in the model, the UI and any future work.
