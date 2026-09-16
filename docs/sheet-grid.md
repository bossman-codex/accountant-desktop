# Sheet grid

`src/renderer/ui/sheet/` is the spreadsheet surface every register, ledger and
report will be built on. People who keep their books in Excel should be able to
copy a block of rows out of a workbook and paste it straight in.

## Files

| File | What it holds |
|---|---|
| `types.ts` | Column and row contract. Rows hold the text people typed or pasted. |
| `parse.ts` | Text → exact value rules, accounting display, TSV clipboard, exact sums. No React. |
| `SheetGrid.tsx` | The component. It is controlled: `rows` in, `onChange(nextRows)` out. |
| `styles/sheet.css` | Grid styles, using the shell tokens (same light look, deep green accent). |
| `lab/SheetSection.tsx` | UI Lab demo: a journal sheet and a sales invoice sheet with sample data. |

## Rules

- **Values only.** A cell starting with `=` is refused with a message. The only
  calculated cells are `computed` columns, and those are a *preview*. The
  accounting service stays the authority for every saved figure.
- **Nothing is a JavaScript number.** Amounts are decimal text; sums use BigInt.
- **Amounts** accept `1,250,000.00`, `₦2,150`, `NGN 500`, `(1,234.00)` and
  `1,234.00-`. Extra decimals are refused, never rounded.
- **Dates** are day-first by default: `15/09/2026`, `15.9.26`, `2026-09-15`,
  `15 Sep 2026`. Dates that don't exist (`31/09/2026`) are refused.
- **Lookups** (accounts, customers) match the internal id, the label, or any
  `match` text such as the code or name. If a name matches two entries, the
  cell asks for the code.
- **One bad cell never blocks a paste.** Bad cells get a red corner and a
  tooltip, the formula bar shows the message, and the status bar counts them.
  A blank row is never flagged as missing required values.

## Keys (Excel conventions)

| Keys | Action |
|---|---|
| Arrows, Tab / Shift+Tab, Enter / Shift+Enter | Move |
| Shift + move, click-drag, Shift+click, row/column headers, Ctrl+A | Select |
| Ctrl+Arrow, Ctrl+Home / End, Home / End, PageUp / PageDown | Jump |
| Type | Replace the cell; arrows commit and move |
| F2 or double-click | Edit the existing text |
| Escape | Cancel the edit |
| Delete / Backspace | Clear the selection |
| Ctrl+C / Ctrl+X / Ctrl+V | Copy, cut and paste as tab-separated text (Excel, Google Sheets) |
| Ctrl+D / Ctrl+R | Fill down / right |
| Ctrl+Z / Ctrl+Y | Undo / redo (100 steps) |
| Ctrl+= / Ctrl+- | Insert / delete rows |
| Right-click | Copy, paste, insert/delete rows, clear, fill down |

How paste works:

- It starts at the active cell and adds rows as needed, up to `maxRows`, which defaults to 5,000.
- It skips calculated and read-only columns, so a block copied from Excel still lines up.
- One value pasted over a selection fills the whole selection.

The status bar shows Count, Sum and Average of the selection. It also shows the latest action and any `status` content the screen passes in, such as "All vouchers balance".

## Not built yet

- Wiring registers to it.
- Server-side validation errors from batch saves. The `cellErrors` and `rowErrors` props are ready for these.
- Per-column filter and sort.
- Frozen columns beyond the row numbers.
- Export.
