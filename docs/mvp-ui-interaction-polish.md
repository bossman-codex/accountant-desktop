# UI interaction and polish

How the desktop behaves, and why. The audit that preceded it is in
[mvp-ui-interaction-audit.md](mvp-ui-interaction-audit.md).

Information architecture, the sidebar, the global shell and every accounting
rule are unchanged. This document covers experience only.

## Interaction principles

Every screen should answer, without the user guessing: where am I, what am I
looking at, what state is it in, what can I do, what happened after I did it,
and what do I do if it failed.

Three rules follow from that:

1. **Affordance matches behaviour.** If something opens, it looks like it opens.
   If it does not, it does not pretend to.
2. **Refusals explain and offer a way forward.** A control that stops the user
   is never weakened to make the interface smoother; it is made legible.
3. **Density is a feature.** Accountants compare many rows of figures. Modern
   does not mean fewer rows on screen.

## Tables

Registers are the primary browsing surface and stay tables — never card grids.

- **Opening.** A single click opens the record. Double-click and Enter do the
  same, so neither pointer nor keyboard is the only way in. Rows carry
  `table__row--openable` and a pointer cursor only when they actually open
  something.
- **Row-owned controls.** A click on a tick box, link or row action acts on that
  control alone and never also opens the record (`fromOwnControl` in
  `ui/DataTable.tsx`).
- **Keyboard.** Roving tabindex, Arrow Up/Down, Home/End, Enter to open,
  `aria-sort` and `aria-selected`, visible `:focus-visible`.
- **Density.** 44px rows, 36px header.
- **Selection** is a neutral tint plus a primary rail — deliberately _not_ the
  success colour, because green means paid or settled here and a selected
  invoice must never read as a settled one.
- **Numbers** stay right-aligned with tabular figures.

## Filters and search

A register that is showing fewer records says so and offers the way back: the
status line reports how many were _found_ when narrowed, and carries a clear
control. Records never disappear without a visible, reversible reason.

## Empty states

Three distinct situations, never one generic line:

| Situation                | What the user sees                                                     |
| ------------------------ | ---------------------------------------------------------------------- |
| Nothing recorded yet     | Names the register, explains what it is for, offers the primary action |
| Nothing matches a search | Quotes the term back, offers _Clear search_                            |
| Nothing matches filters  | Offers _Clear filters_                                                 |

## Feedback

**Success** is a brief confirmation carrying the document number and amount —
issuing an invoice or bill, saving or voiding a draft, recording a payment.
Polite announcements, at most three at once, auto-dismissed.

**Failure is never a toast.** It stays inline, next to the work that failed,
where it persists and can be retried. `useToasts` outside a provider does
nothing rather than throwing, so a missing confirmation can never break the
workflow that produced it.

## Accounting period refusals

The control is correct and unchanged. What changed is that the refusal is now
legible and actionable.

The service distinguishes two situations a user resolves differently:

| Code                          | Situation                                      | Facts carried                            |
| ----------------------------- | ---------------------------------------------- | ---------------------------------------- |
| `ACCOUNTING_PERIOD_NOT_FOUND` | No period covers the date at all               | the accounting date                      |
| `ACCOUNTING_PERIOD_NOT_OPEN`  | A period covers it, but it is closed or locked | date, period name, status, start and end |
| `ACCOUNTING_PERIOD_AMBIGUOUS` | Two open periods overlap the date              | date, how many                           |

These travel as `AppError.details` — **safe business scalars only**: a date, a
period's name and status. Never an internal id, table name or database message.
The desktop validates them again on arrival (`safeDetails` in `api/errors.ts`)
and drops anything that is not a short scalar.

The desktop renders plain language, never the code:

> **This invoice cannot be issued yet**
> There is no open accounting period covering its invoice date.
> Invoice date — Nov 04, 2027
> Create or open an accounting period covering this date, or change the invoice
> date if it was entered incorrectly.
> [Go to accounting periods]

For a closed period it names the period, its dates and its status in business
words ("Closed", never `closed` or an enum), and says something different.

**Guidance is permission-aware.** A user without `periods.manage` is never told
to open a period they cannot open; they are told to ask someone who can, or to
correct the date if it is wrong, and the button is not shown.

The refusal survives the route: issuing from the create form carries the whole
refusal to the document's own page, where the draft is intact and can be issued
again once the period is fixed. No recreation, and nothing is posted.

## Error and loading states

Errors state what failed, why when the service said why, and what to do next.
Loading uses the existing restrained indicator; full table skeletons are not yet
implemented.

## Accessibility

Visible focus throughout; real labels; semantic buttons; status carried by text
as well as colour; dialogs with accessible names; polite live regions for
confirmations; reduced-motion respected by the one animation in the product.

## Animation restraint

One 140ms entrance on a confirmation, and colour transitions on rows and
buttons. Nothing bounces, slides, glows or decorates. Motion communicates a
state change or it is not there.

## What is not yet done

Row actions, table skeletons, quick-filter chips, a standardised page header and
detail-page pattern, dashboard metric links, and the Company and Users & Access
screens. Draft invoice editing is still missing, so the period guidance offers
the periods route but cannot yet offer "edit the invoice date" as a button.
