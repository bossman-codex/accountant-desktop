// Sheet grid contract. A sheet holds what people typed or pasted as text;
// each column parses that text into an exact value (or an error) the same way
// every time. Nothing is a JavaScript number and nothing is a formula: cells
// hold values only.

export type SheetCellText = string;

export interface SheetRow {
  /** Stable local key; unsaved rows use localKey(). */
  id: string;
  cells: Record<string, SheetCellText>;
}

export interface LookupOption {
  /** Internal identifier stored when an option is chosen. Never shown. */
  id: string;
  /** What people see, e.g. "6000 — Rent". */
  label: string;
  /** Extra texts that also match on paste, e.g. the account code "6000" or name "Rent". */
  match?: readonly string[];
}

export type ParseResult =
  | { ok: true; value: string | null }
  | { ok: false; error: string };

interface ColumnBase {
  key: string;
  header: string;
  /** Pixel width; the user can resize. */
  width?: number;
  required?: boolean;
  /** Read-only columns are skipped by typing, paste and fill. */
  readOnly?: boolean;
  /** Show a total for this column in the footer (money and number columns). */
  total?: boolean;
}

export interface TextColumn extends ColumnBase {
  type: "text";
  maxLength?: number;
}

export interface MoneyColumn extends ColumnBase {
  type: "money";
  /** Fraction digits kept (default 2). Longer input is refused, never rounded. */
  scale?: number;
  allowNegative?: boolean;
}

export interface NumberColumn extends ColumnBase {
  type: "number";
  scale?: number;
  allowNegative?: boolean;
}

export interface DateColumn extends ColumnBase {
  type: "date";
}

export interface LookupColumn extends ColumnBase {
  type: "lookup";
  options: readonly LookupOption[];
}

export interface SelectColumn extends ColumnBase {
  type: "select";
  options: readonly { value: string; label: string }[];
}

/** Calculated by the sheet from other cells in the row (never typed). */
export interface ComputedColumn extends ColumnBase {
  type: "computed";
  /** Returns exact decimal text or "" from the row's parsed values. */
  compute: (values: Record<string, string | null>) => string;
  format?: "money" | "number" | "text";
}

export type SheetColumn = TextColumn | MoneyColumn | NumberColumn | DateColumn | LookupColumn | SelectColumn | ComputedColumn;

export interface CellAddress {
  row: number;
  col: number;
}

export interface SheetSelection {
  anchor: CellAddress;
  focus: CellAddress;
}

export type DateOrder = "dmy" | "mdy";
