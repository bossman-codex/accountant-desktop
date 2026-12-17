# Accounting UI toolkit

Reusable interaction primitives every accounting workflow is built from. The
permanent interaction model they serve — tables to browse and review records,
structured forms to create and edit them — is in
[ui-architecture.md](ui-architecture.md).

## Product rules

- **Forms are not modules.**
- **Lists lead to records.**
- **Records provide context, related information, and actions.**
- **Internal IDs are not normal user input.**
- **Tables browse and review records; structured forms create and edit them**
  (see [ui-architecture.md](ui-architecture.md)).
- **Multi-line transactions use a line-item form with a review table**, never
  spreadsheet-style cell editing.
- **Validation belongs near the affected control.**
- **The desktop prioritizes efficient keyboard-based bookkeeping.**
- **Business modules will be built from these reusable primitives rather than
  creating isolated one-off forms.**

## Inventory

| Component                                                          | File                                            | Purpose                                                                                            |
| ------------------------------------------------------------------ | ----------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `Field`                                                            | `src/renderer/ui/Field.tsx`                     | Label / required marker / control / help / inline error with `aria-describedby` and `aria-invalid` |
| `TextInput`                                                        | `ui/TextInput.tsx`                              | Plain text field on the Field pattern                                                              |
| `DecimalInput`                                                     | `ui/DecimalInput.tsx`                           | Exact decimal text entry for quantities, rates and generic numbers                                 |
| `MoneyInput`                                                       | `ui/MoneyInput.tsx`                             | DecimalInput preset for money: fixed scale, currency adornment, sign rules                         |
| `DateInput`                                                        | `ui/DateInput.tsx`                              | Calendar date control; value is `"YYYY-MM-DD"` or `""`                                             |
| `SelectInput`                                                      | `ui/SelectInput.tsx`                            | Native select for short fixed lists                                                                |
| `EntityPicker`                                                     | `ui/EntityPicker.tsx`                           | Searchable single-select combobox with display label / internal id separation                      |
| `SearchInput`                                                      | `ui/SearchInput.tsx`                            | Compact search box with clear button and Escape-to-clear                                           |
| `FilterBar`                                                        | `ui/FilterBar.tsx`                              | Row that hosts filter controls and a clear-filters action                                          |
| `DataTable`                                                        | `ui/DataTable.tsx`                              | Compact read-only grid with selection, keyboard rows, sorting, loading/empty rows                  |
| `WorkList`                                                         | `ui/WorkList.tsx`                               | Page header + toolbar + table layout                                                               |
| `RecordHeader`                                                     | `ui/RecordHeader.tsx`                           | Back context, title, status, subtitle, meta, action area                                           |
| `RecordToolbar`                                                    | `ui/RecordToolbar.tsx`                          | Secondary / destructive / overflow / primary actions                                               |
| `MenuButton`                                                       | `ui/MenuButton.tsx`                             | Overflow menu with roving focus                                                                    |
| `Tabs`, `TabPanel`                                                 | `ui/Tabs.tsx`                                   | WAI-ARIA tabs with arrow-key activation                                                            |
| `LoadingState`, `ErrorState`                                       | `ui/states.tsx`                                 | Restrained loading bar; human-readable failure with retry                                          |
| `EmptyState`                                                       | `components/EmptyState.tsx` (Phase 1, extended) | Title, text, optional action, compact size                                                         |
| `StatusBadge`                                                      | `components/StatusBadge.tsx` (Phase 1)          | Tone + mandatory text                                                                              |
| `Dialog`                                                           | `ui/Dialog.tsx`                                 | Modal primitive: portal, overlay, `aria-modal`, Tab trap, Escape, focus restore                    |
| `ConfirmationDialog`                                               | `ui/ConfirmationDialog.tsx`                     | Title, explanation, confirm/cancel, destructive variant, busy state                                |
| `Popover`                                                          | `ui/Popover.tsx`                                | Fixed-position portal popup used by pickers and menus                                              |
| `FormPage`, `FormSection`, `FormRow`, `FormActions`, `TotalsPanel` | `ui/form/FormLayout.tsx`                        | Structured create/edit layout                                                                      |
| `LineItemForm`, `LineItemTable`                                    | `ui/form/LineItems.tsx`                         | Add/edit one line at a time, review the lines in a compact table                                   |
| `useSubmitGuard`, `useUnsavedGuard`, `useDecimalField`             | `ui/form/hooks.tsx`                             | One request per save, discard confirmation, exact decimal field state                              |
| `StatementGrid`                                                    | `ui/statement/StatementGrid.tsx` + `types.ts`   | Read-only statements, ledgers and report views                                                     |
| `decimal.ts`                                                       | `ui/decimal.ts`                                 | Exact decimal text parsing, formatting and BigInt arithmetic                                       |
| `focus.ts`                                                         | `ui/focus.ts`                                   | Focusable query, Tab trap, `localKey()`                                                            |

Phase 1 `components/` (Button, StatusBadge, EmptyState, InlineNotice, Icon)
are reused; the toolkit lives in `ui/`, the Lab in `lab/`. Styles are plain
CSS on the Phase 1 tokens: `styles/ui.css`, `styles/form.css`, `styles/statement.css`, `styles/lab.css`.
No UI framework, icon library or state library was added.

## DataTable

`DataTable<Row>` takes typed `columns` (`key`, `header`, `value` accessor,
optional `render`, `align`, `numeric`, `sortable`, `width`), `rows`, a stable
`rowKey`, `label`, `selectedKey`/`onSelect`, `onActivate`, `loading`,
`emptyState` and optional controlled or default sort.

- 30px rows, sticky 30px header, right-aligned tabular numerals for
  `numeric` columns, subtle hover, selected row tinted with a 3px accent.
- Rows use a roving tabindex. **Arrow Up/Down** move the selection and focus,
  **Home/End** jump, **Enter** activates; double-click also activates.
  Click selects. Headers with `sortable` toggle ascending → descending → off
  and expose `aria-sort`.
- `loading` shows an inline bar under existing rows or a block bar when empty;
  an empty table renders the caller's `emptyState` or a compact default.
- No cell editing anywhere: records are created and edited in structured
  forms ([ui-architecture.md](ui-architecture.md)).

## Work list pattern

`WorkList` = `PageHeader` (title + primary action) → one toolbar row
(`SearchInput`, `FilterBar` with neutral controls, summary text) → table
region. The list is where work starts; activating a row opens the record in
the same workspace and returning keeps the selection.

## Record workspace

`RecordHeader` (back link, title with `StatusBadge`, subtitle, meta) with a
`RecordToolbar` (secondary actions, optional destructive action, overflow
`MenuButton`, primary action) and `Tabs` for General / Related / Activity
style context. Body sections use the compact field rows and tables. The demo
also repeats Discard/Apply at the bottom so both placements can be judged.

## Tabs

`Tabs` renders `role="tablist"`/`role="tab"` buttons with `aria-selected`,
`aria-controls` and roving tabindex; `TabPanel` renders `role="tabpanel"`
linked by `idPrefix`. Arrow Left/Right wrap, Home/End jump, and each move
activates the tab (no page reload). Optional `count` badge.

## EntityPicker contract

```ts
interface EntityOption { id: string; label: string; secondary?: string; disabled?: boolean }
<EntityPicker label value={id | null} options onChange(id, option) … />
```

- **Display vs value:** the input shows `label` (with `secondary` in the
  list); `value` is the internal id and is never rendered as text.
- **Typing** filters by label and secondary text (case-insensitive) and
  highlights the first enabled match.
- **Arrow Down/Up** open the list and move the highlight (disabled options
  skipped); **Enter** selects the highlighted option; **Escape** closes and
  restores the selected label; **Tab/blur** commits the highlighted match when
  the text was edited, clears the value when the text was deleted, otherwise
  reverts — then focus moves on normally. Keys the picker does not consume
  bubble to the form or dialog.
- The clear (×) button is mouse-only (`tabindex="-1"`) so form rows do not
  gain extra tab stops; keyboard users clear by deleting the text.
- `loading` shows a status row; no matches show `emptyState` plus an optional
  `emptyAction` slot (`label`, `onSelect(query)`) for future "create" flows;
  `disabled`, `required`, `error`, `help` follow the Field pattern.
- ARIA: `role="combobox"`, `aria-expanded`, `aria-controls`,
  `aria-autocomplete="list"`, `aria-activedescendant`; options are
  `role="option"` with `aria-selected`.

## MoneyInput and DecimalInput value contract

```ts
interface DecimalValue {
  text: string;
  value: string | null;
  error: string | null;
}
```

`text` is exactly what was typed (or the normalised text after blur);
`value` is canonical decimal text when valid (`"1000.01"`, `"0.10"`), else
null; `error` is the human-readable reason. Nothing is converted to a
JavaScript number, so `0.10`, `0.20`, `1000.01` and `1000000.99` survive
verbatim and exponential notation is refused (`1e5` → "Enter a valid decimal
value."). Thousands separators are tolerated on input and removed from the
canonical value.

- `MoneyInput`: `scale` 2 by default, fraction padded on blur ("0.1" →
  "0.10"), `allowNegative` false and `allowZero` true unless the caller says
  otherwise, `currency` shown as a leading adornment (presentation only).
- `DecimalInput`: `scale` optional (max fraction digits), no padding unless
  `fixedScale`, same sign/zero rules.
- Own parse errors appear after the control is left (touched); a parent
  `error` prop always wins.
- `decimal.ts` provides `parseDecimal`, `formatDecimal`, `formatMoney`,
  `addDecimals`, `multiplyDecimals`, `roundDecimal`, `sumDecimals` using
  BigInt; they are presentation helpers, not accounting rules.

## DateInput

Wraps the platform `<input type="date">`: users type or pick a date in their
locale (segments navigable with the keyboard), the value contract is a plain
calendar date string `"YYYY-MM-DD"` (or `""`), never a timestamp.
`formatDateDisplay` renders `"15 Sep 2026"`-style text for tables.

## Validation convention

`Field` renders the error directly under the affected control with
`aria-invalid="true"` on the control and `aria-describedby` pointing at the
error (and help) ids. Errors are sentences a bookkeeper can act on ("Enter an
amount greater than zero."). The Lab clears a field's error as soon as that
field changes. No page-level error box exists; a compact form-level summary
can be added later if needed.

## Dialogs

`Dialog`: portal into `document.body`, dimmed overlay, `role="dialog"`,
`aria-modal`, `aria-labelledby`/`aria-describedby`, initial focus on
`initialFocusRef` or the first focusable, Tab/Shift+Tab trapped, Escape
closes (unless disabled), focus restored to the opener on close. Overlay
clicks do not close by default. Widths 420px / 560px.

`ConfirmationDialog`: title, explanation, confirm/cancel labels, `busy`
disables both buttons and Escape, `destructive` uses the danger button and
focuses **Cancel** first; non-destructive dialogs focus **Confirm** first.

## Structured forms and line items

`FormPage` is a create/edit form that takes over the workspace (back link,
title, body, actions); short records use the same `FormSection` / `FormRow` /
`FormActions` pieces inside a `Dialog`. `FormRow` gives 1–4 bounded columns
that stack on narrow windows, so a date or amount field stays short.

`LineItemForm` adds one line at a time and switches to _Cancel edit_ /
_Update item_ while a line is loaded for editing; Enter inside it adds the
line. `LineItemTable` reviews the lines with explicit **Edit** and **Remove**
row actions and an optional totals footer. No table cell is ever editable, and
line keys stay internal.

`useSubmitGuard` keeps a save to a single request; `useUnsavedGuard` confirms
before navigation that would discard entries; `useDecimalField` holds money and
quantity state as exact decimal text.

See [ui-architecture.md](ui-architecture.md) for the permanent rule and the
shape of every module.

## Density conventions

Controls 28px (small 24px), table rows 30px, line-item rows 28px, statement rows 24px, tab strip 32px,
record header ≈ 70px, panels and notices use 8–16px padding. No component
is a large rounded card.

## Component Lab

Development builds add a **Development → UI Lab** sidebar entry routed at
`#/lab` (`resolveRoute` returns Home outside development, and the entry is
not rendered). Sections: _Work list → record_ (six fictional `DEMO-00n`
records; select, open, read the record, Edit into the structured form, add,
edit and remove line items, duplicate, remove; discard/remove confirmation
dialogs), _Entity picker_, _Inputs & validation_
(value contracts shown live), _Table states_, _Dialogs_, _States & badges_.
All data is fictional, lives in React state, and is reset on restart; the
currency code `XTS` is ISO 4217's testing code. Nothing calls the API or
persists anything.

## Known limitations

- `LineItemTable` has no column resizing, reordering or drag-to-reorder of
  lines; line counts are expected to stay small.
- `StatementGrid` windows long ledgers but has no column resizing, multi-cell
  selection or built-in export; the browser's own selection and print are used.
- DateInput relies on Chromium's control; no custom calendar or date maths.
- EntityPicker options are in-memory arrays; async search and paging are
  future concerns.
- DataTable sorting is client-side only; no column resizing or grouping.
- Tabs use automatic activation; no lazy panel loading.
- No side panel/drawer was added; nothing needed one yet.
- Menus and popovers do not reposition on window resize while scrolling
  inside nested containers beyond the scroll-capture listener.
