import type { ReactNode } from "react";
import type { EntityOption } from "../EntityPicker";
import type { SelectOption } from "../SelectInput";

/**
 * Every editable cell holds text or an identifier: text cells a string,
 * decimal/money cells exact decimal text, entity/select cells an option id
 * or null. Nothing in a row is a JavaScript number.
 */
export type CellValue = string | null;

export type GridRowValues = Record<string, CellValue>;

interface ColumnBase<Row extends GridRowValues> {
  key: keyof Row & string;
  header: string;
  /** CSS width, e.g. "9rem". Columns without a width share the rest. */
  width?: string;
  required?: boolean;
}

export interface TextColumn<Row extends GridRowValues> extends ColumnBase<Row> {
  kind: "text";
  placeholder?: string;
}

export interface EntityColumn<Row extends GridRowValues> extends ColumnBase<Row> {
  kind: "entity";
  options: readonly EntityOption[];
  loading?: boolean;
  placeholder?: string;
  emptyState?: ReactNode;
  /** Offered when nothing matches, e.g. creating the missing customer. */
  emptyAction?: { label: string; onSelect: (query: string) => void };
}

export interface DecimalColumn<Row extends GridRowValues> extends ColumnBase<Row> {
  kind: "decimal";
  scale?: number;
  allowNegative?: boolean;
  allowZero?: boolean;
}

export interface MoneyColumn<Row extends GridRowValues> extends ColumnBase<Row> {
  kind: "money";
  currency?: string;
  scale?: number;
  allowNegative?: boolean;
  allowZero?: boolean;
}

export interface SelectColumn<Row extends GridRowValues> extends ColumnBase<Row> {
  kind: "select";
  options: readonly SelectOption[];
  placeholder?: string;
}

export interface DateColumn<Row extends GridRowValues> extends ColumnBase<Row> {
  kind: "date";
}

export interface DisplayColumn<Row extends GridRowValues> extends ColumnBase<Row> {
  kind: "display";
  align?: "left" | "right";
  numeric?: boolean;
  render?: (values: Row) => ReactNode;
}

export type GridColumn<Row extends GridRowValues> =
  | TextColumn<Row>
  | EntityColumn<Row>
  | DecimalColumn<Row>
  | MoneyColumn<Row>
  | SelectColumn<Row>
  | DateColumn<Row>
  | DisplayColumn<Row>;

export interface GridRow<Row extends GridRowValues> {
  /** Stable local key. Unsaved rows use localKey(); database ids come later. */
  key: string;
  values: Row;
  /** Caller-supplied per-cell messages, shown under the affected control. */
  errors?: Partial<Record<keyof Row & string, string>>;
  /** Caller-supplied row-level message, shown under the row. */
  rowError?: string;
}

export const isEditable = <Row extends GridRowValues>(column: GridColumn<Row>): boolean =>
  column.kind !== "display";
