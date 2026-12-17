# UI interaction audit — 29 September 2026

Observations recorded before any change, as the phase brief requires. Each entry
names the file and the concrete behaviour, not an impression.

## The defect that explains "static" and "not interactive"

**Single click never opens anything, anywhere in the product.**

`ui/DataTable.tsx` wires a row's `onClick` to `onSelect` and only `onDoubleClick`
to `onActivate`. Every caller's `onActivate` means "open this record" —
`RegisterPage` (all books registers), `PartyWorkspace`, `AccountsWorkspace`,
`BankAccountsWorkspace`, `PeriodsWorkspace` and two `Dashboard` tables. So an
invoice, customer, bill, supplier, expense, account, bank account or period can
only be opened by double-click or by selecting the row and pressing Enter.

A user clicks a row, the row highlights, nothing happens, and the interface reads
as a static list. This single wiring choice accounts for most of the complaint.

Compounding it, `.table__row` sets `cursor: default`, so a row that _is_ openable
gives no affordance that it can be.

## Visual and density findings

| Finding                  | Evidence                                                              | Why it matters                                                                                                                                   |
| ------------------------ | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Rows are 30px            | `styles/ui.css`, `.table__cell { height: 30px }`                      | Below the 44–48px the brief asks for; cramped for daily scanning, and leaves no room for row actions                                             |
| Selected rows are green  | `.table__row--selected { background: var(--color-badge-success-bg) }` | Green is the product's _success/paid_ colour. A merely selected row therefore reads as a settled one — a semantic collision in a financial table |
| Header is 30px and muted | `.table__header`                                                      | Column headers compete with data instead of framing it                                                                                           |
| No row actions anywhere  | no caller passes an actions column                                    | Every action requires opening the record first, so common work (issue a draft, record a payment) takes two navigations                           |

## Feedback findings

| Finding                                     | Evidence                                                           | Why it matters                                                                                                                                      |
| ------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| No success feedback system exists           | no toast, snackbar or equivalent anywhere in `src/`                | Saving a draft, issuing an invoice, recording a payment or saving settings completes silently. The user cannot tell a slow save from a finished one |
| Empty table always says "Nothing to show"   | `RegisterPage` passes a fixed `EmptyState title="Nothing to show"` | `EmptyState` already supports an `action`, and no caller uses it. A new company sees a dead end instead of a way in                                 |
| No data and no search results are identical | same `empty` string for both                                       | A user who mistypes a search believes their records are gone                                                                                        |
| No active-filter feedback                   | `register__status` shows a record count only                       | Records "disappear" with no indication that a status filter or working period caused it, and nothing to clear                                       |
| Loading replaces structure                  | `DataTable` renders a `LoadingState` row instead of the rows       | The table collapses and the layout jumps on every reload                                                                                            |

## What is already good and should be preserved

- Keyboard model in `DataTable` is genuinely complete: roving tabindex,
  Arrow/Home/End, `aria-sort`, `aria-selected`, visible `:focus-visible`.
- `EmptyState`, `ErrorState`, `LoadingState`, `StatusBadge`, `InlineNotice`,
  `ConfirmationDialog`, `SearchInput` and `FilterBar` all exist — the gap is that
  registers do not use their richer options, not that the system lacks them.
- Numerics already use a `num` class with right alignment and tabular figures.
- Tokens are coherent and sufficient; no new palette is needed.

## Consequence for the work

The highest-value changes are concentrated in three shared files —
`ui/DataTable.tsx`, `books/RegisterPage.tsx` and `styles/ui.css` — because every
register and ledger workspace renders through them. Fixing single-click opening,
row density, the selected-row colour, operational empty states, search-versus-no-data
and filter feedback there improves every workspace at once, without touching any
page's information architecture, the sidebar or the global shell.

---

# Changes made — 29 September 2026

Implemented against the audit above. Information architecture, the sidebar, the
global shell and every accounting rule are untouched.

## Single click opens a record

`ui/DataTable.tsx`: a row's `onClick` now selects **and** opens when `onActivate`
is provided. Double-click and Enter still do the same thing, so no interaction
is the only way in and none was removed.

A new `fromOwnControl` guard means a click that lands on a control the row owns —
a draft tick box, a link, a row action or an overflow menu — acts on that control
alone and never also opens the record. This keeps batch draft posting usable and
leaves room for row actions.

Rows that can be opened carry `table__row--openable` and a pointer cursor; a
selection-only table keeps the default cursor, so the affordance always matches
the behaviour. This one change reaches every register and ledger workspace,
because they all render through `DataTable`.

## Density and colour

- Row height 30px → **44px**; header 30px → 36px, so the header frames the data.
- Selected rows no longer use the success colour. Green means _paid or settled_
  in this product, so a merely selected invoice read as a settled one. Selection
  is now a neutral tint plus the existing primary rail.

## Operational empty states and search results

`books/RegisterPage.tsx` distinguishes three situations that previously all read
"Nothing to show":

- **nothing recorded yet** — names the register and offers the primary action, so
  a new company has a way in;
- **nothing matches a search** — quotes the term back and offers _Clear search_;
- **nothing matches the filters** — offers _Clear filters_.

The status line says how many records were _found_ when narrowed, and carries a
clear control, so records never disappear without a visible, reversible reason.
Wired for invoices and bills; the same props are available to every other
register.

## Success feedback

`ui/Toasts.tsx` is new: a small provider mounted once in `App.tsx`. Issuing an
invoice or bill, saving a draft, voiding a draft and recording a payment now
confirm with the document number and amount.

Deliberately narrow. Failures are **not** routed here — they stay inline next to
the work that failed, where they persist and can be retried. Announcements are
`aria-live="polite"`, at most three are kept, and `useToasts` outside a provider
does nothing rather than throwing, so a missing confirmation can never break the
workflow that produced it.

## Verification

- `npm run typecheck` clean; `npx vitest run` **224 passed** (5 new: the
  interaction contract, the selection-only case, and three toast cases).
- API suite **356 passed** — accounting untouched.
- Real Electron: `smoke:electron` at three viewports (no overflow, CSP intact),
  `tour:master-data`, `tour:forms`, `tour:navigation` and `shots:home` all pass.

Three stale test expectations were corrected, each because the product changed
deliberately: two tests asserting click-then-Enter to open, and the master-data
tour's "Enter a customer code." validation. Two further stale expectations in
`forms-tour-electron.cjs` were left over from an earlier fix that stopped
receipts and expenses navigating into a journal entry after saving; the tour had
never been updated to match and now asserts the register behaviour instead.

## Still open from the audit

- **Row actions** (§7) are not implemented; `fromOwnControl` prepares the table
  for them.
- **Loading skeletons** (§18) are not implemented: the table still swaps rows for
  a loading row, so the layout can still jump on reload.
- **Quick filter chips** (§11) and the standard page-header pattern (§21) are not
  implemented.
- Confirmations are wired for trade documents and payments only; company
  settings, user invitations and document delivery have no screens yet.
- A raw enum, `customer_receipt`, is visible as a journal narration on Home. It
  is the posting engine's own description, so presenting it differently is a
  backend wording decision, not a renderer fix.
