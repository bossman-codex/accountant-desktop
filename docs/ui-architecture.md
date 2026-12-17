# UI architecture: tables and structured forms

This is the desktop's permanent interaction model. It replaces the earlier
spreadsheet-first direction, in which editable sheets were the primary way to
enter accounting data.

## The rule

- **Tables are the primary interface for browsing and reviewing accounting
  records** — searching, filtering, sorting, selecting and opening them.
- **Structured forms are the primary interface for creating and editing
  accounting records**, including transaction entry.
- **Multi-line transactions use structured line-item entry with a review table
  rather than spreadsheet-style cell editing.**
- **Forms are supporting interactions; they are not the module itself.** A
  module is a work list (table) → a record → actions and related information.
  A form is opened from a table or a record, and returns there.
- **Financial reports and ledgers remain table/statement-oriented.** A profit
  and loss, balance sheet, trial balance or general ledger is a statement to
  read, never a form to fill in.
- **Internal identifiers are implementation details and are not normal user
  input.** People choose "ABC Limited" or "4000 — Sales revenue"; the desktop
  keeps the id.

## The shape of a module

```text
TABLE                     FORM                         RECORD
browse / search           create / edit                inspect
filter / sort        →    validate                →    status
select / open             save (or save & post)        contextual actions
                                                       related information
```

Examples in this application:

| Module                            | Table                                          | Create / edit                                                                | Record                                        |
| --------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------- |
| Customers, Suppliers              | Work list with search, status filter, paging   | Dialog form (sections: information, contact)                                 | Read-only detail with Edit / Deactivate       |
| Chart of accounts                 | Dense table with balances and drill-down       | Dialog form (account, classification)                                        | Read-only detail with parent and sub-accounts |
| Bank accounts, Accounting periods | Table                                          | Dialog form                                                                  | Read-only detail                              |
| Journal                           | Register table with draft ticks                | Full-width form: details + line-item form + line table + debit/credit totals | Posted entry with its lines                   |
| Sales, Purchases                  | Register table                                 | Full-width form: document details + line-item form + line table + net total  | Document with lines, payments applied         |
| Receipts & payments               | Register table                                 | Form: payment details + allocation form + allocations table                  | Journal it posted                             |
| Expenses                          | Register table                                 | Form: expense details + where it posts                                       | Journal it posted                             |
| Payroll                           | Tables for people, components, pay setup, runs | Dialog forms per record; runs use their own dialog                           | Run results as a statement                    |
| Reports, general ledger           | Statements                                     | —                                                                            | Drill-down to the ledger or document          |

## The form toolkit

`src/renderer/ui/form/`

| Piece             | What it is                                                                                                                                     |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `FormPage`        | A create/edit form that takes over the workspace: back link, title, body, actions.                                                             |
| `FormSection`     | A titled group of related fields, separated by a rule — not a decorative card.                                                                 |
| `FormRow`         | One row of fields (1–4 columns at desktop widths, stacking on narrow windows). Bounded widths: a date field never stretches across the window. |
| `FormActions`     | Cancel / primary action, with an optional summary on the left.                                                                                 |
| `TotalsPanel`     | Subtotal / tax / total style label-value pairs under a line table.                                                                             |
| `LineItemForm`    | The structured form that adds one line, or updates the line being edited. Enter inside it adds the line.                                       |
| `LineItemTable`   | The compact review table of the lines added so far, with explicit Edit and Remove row actions.                                                 |
| `useSubmitGuard`  | One request per save, however often the button is clicked.                                                                                     |
| `useUnsavedGuard` | Asks before navigation that would discard meaningful edits.                                                                                    |
| `useDecimalField` | State for a MoneyInput / DecimalInput: exact decimal text, never a JavaScript number.                                                          |

The Phase 2 field controls are unchanged and still the only way to enter data:
`TextInput`, `TextArea`, `SelectInput`, `DateInput`, `DecimalInput`,
`MoneyInput`, `EntityPicker`, all on the `Field` label/error pattern.

## Line-item entry

```text
LINE ITEM FORM                                   LINE ITEMS TABLE
Description [____________]                       #  Description  Account   Qty  Price   Net
Account     [ 4000 — Sales ▼ ]                   1  Consulting   4000 …      2  500.00  1,000.00
Quantity    [__]  Unit price [______]            2  Hosting      4010 …      1  250.00    250.00
Tax         [ Standard ▼ ]    Net 1,000.00
                              [ Add item ]                              [ Edit ] [ Remove ]
```

- **Add** puts the line into the table and clears the form for the next line.
- **Edit** loads that line back into the form, which then shows _Cancel edit_
  and _Update item_. No cell in the table is ever editable.
- **Remove** takes the line out through an explicit row action.
- Line keys are local and internal; nothing in the table shows an id.
- Nothing is sent to the accounting service per line: the parent document is
  saved once, with its lines, when the form is saved.
- Amounts stay exact decimal text end to end. Where a net is shown while typing
  it is quantity × price only; tax and posted totals come from the accounting
  service.

## Document entry (the invoice screen)

Creating a trade document is the reference implementation of the form model,
and the screen the rest of transaction entry should follow
(`src/renderer/books/forms/TradeDocumentForm.tsx`,
`src/renderer/styles/document.css`):

```text
← Sales
New invoice                          [ Cancel ] [ Save draft ] [ Issue invoice ]
Create a customer invoice. Save it as a draft to finish later, or issue it now.

┌ working surface (one card, hairline dividers) ─────┐ ┌ summary rail ──┐
│ Customer            search picker + context line   │ │ Customer …     │
│ ─────────────────────────────────────────────────  │ │ Due date …     │
│ Invoice details     no · issue · due · ref · ccy   │ │ Currency …     │
│ ─────────────────────────────────────────────────  │ │ Subtotal …     │
│ Items               Add item form                  │ │ Tax  None      │
│                     review table (⋯ row menu)      │ │ TOTAL AMOUNT   │
└────────────────────────────────────────────────────┘ │ Draft until…   │
                                                       └────────────────┘
```

- **One workspace, not four cards.** Customer, details and items are sections
  of a single surface separated by hairlines; the summary is the one other
  surface, and it sticks while the items list grows.
- **One action hierarchy.** Cancel, Save draft and Issue invoice live together
  at the top right; the summary carries figures only and never repeats them.
  _Issue_ is the existing posting operation behind plain language, so it asks
  for confirmation first — an issued document cannot be edited. If the service
  refuses to issue, the document still exists as a draft and the reason is
  shown on the document itself.
- **Comfortable controls.** 40px inputs on this screen only (`--document-control-height`),
  because it is typed in for minutes at a time; registers stay dense. Field
  widths follow meaning: the number readout and dates are short, the reference
  is wide.
- **The number is the service's.** "Assigned when saved" is shown where the
  number will be; it is never typed.
- **The total is the loudest thing on the page**, and it only ever adds up the
  items that have been added. Tax and the posted total come from the
  accounting service, which the summary says plainly.
- **A line reads as one thing:** the description with its account beneath,
  rather than another column. Row actions are one restrained menu
  (`LineItemTable actions="menu"`), not a pair of buttons on every row.
- **Accounting vocabulary stays out.** No debits, credits or journals: the
  screen says what it creates and what issuing means.

## Statements

`src/renderer/ui/statement/StatementGrid.tsx` renders read-only financial
views: trial balance, profit and loss, balance sheet, general ledger, ageing,
statements and payroll run results. It is dense (24px rows, tabular numerals,
sticky header, section/subtotal/total rows), windowed for long ledgers, and
built from a plain table so a selection copies into a spreadsheet. It has no
editing of any kind.

## What was removed

- `ui/grid/TransactionGrid.tsx` and its types — the editable transaction grid.
- `ui/sheet/` — the spreadsheet component, its clipboard/parse layer and the
  entry-sheet page that every books screen was built on.
- The per-module entry sheets (journal, trade, cash, payroll) and their
  grouping rules, which turned pasted rows into documents.
- The Component Lab's sheet and transaction-grid showcases.
- `styles/grid.css` and `styles/sheet.css`.

Registers that used to be read-only sheets are now `DataTable`s; posting drafts
is a tick in the table plus a toolbar action, which is an action on saved
records rather than data entry.

## Density

Moving to forms does not mean bigger controls. Rows stay 24–30px, controls
28px, sections separated by a single rule, forms bounded to ~1080px with field
rows bounded to 720–1000px. No cards for two fields, no marketing spacing, no
mobile-first layouts.
