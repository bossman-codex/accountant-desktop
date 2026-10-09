// Read-only statement contract. Statements, ledgers, registers and report
// views render exact decimal text that the accounting service produced;
// nothing here is editable and nothing is a JavaScript number.

export interface StatementRow {
  /** Stable key; account and document rows use the record's own id. */
  id: string;
  cells: Record<string, string>;
  /** Layout rows: a section heading, a subtotal or a grand total. */
  kind?: "section" | "subtotal" | "total";
  /** Indent level of the first column, for grouped rows. */
  indent?: number;
}

interface ColumnBase {
  key: string;
  header: string;
  /** Pixel width. */
  width?: number;
  /** Show a total for this column in the footer (money and number columns). */
  total?: boolean;
}

export interface StatementTextColumn extends ColumnBase {
  type: "text";
}

export interface StatementMoneyColumn extends ColumnBase {
  type: "money";
  /** Fraction digits held in the data (report figures keep 4, show 2). */
  scale?: number;
  displayScale?: number;
  allowNegative?: boolean;
}

export interface StatementNumberColumn extends ColumnBase {
  type: "number";
  scale?: number;
}

export interface StatementDateColumn extends ColumnBase {
  type: "date";
}

export type StatementColumn =
  | StatementTextColumn
  | StatementMoneyColumn
  | StatementNumberColumn
  | StatementDateColumn;
