import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { DateInput } from "../DateInput";
import { DecimalInput } from "../DecimalInput";
import { EntityPicker } from "../EntityPicker";
import { localKey } from "../focus";
import { MoneyInput } from "../MoneyInput";
import { SelectInput } from "../SelectInput";
import { TextInput } from "../TextInput";
import { isEditable, type GridColumn, type GridRow, type GridRowValues } from "./types";

export interface TransactionGridProps<Row extends GridRowValues> {
  /** Accessible name of the grid. */
  label: string;
  columns: readonly GridColumn<Row>[];
  rows: readonly GridRow<Row>[];
  /** Receives the complete next row list after any edit, add or remove. */
  onChange: (rows: GridRow<Row>[]) => void;
  /** Blank values for a new row. */
  createRow: () => Row;
  addRowLabel?: string;
  /** Rows kept at least; removing the last row replaces it with a blank one. */
  minRows?: number;
  /** Height of the scrolling region; the header stays sticky inside it. */
  maxHeight?: string;
  /** Table minimum width before the region scrolls horizontally. */
  minWidth?: string;
  /** Content rendered under the rows, e.g. a demo total. */
  footer?: ReactNode;
  className?: string;
}

export function newGridRow<Row extends GridRowValues>(values: Row): GridRow<Row> {
  return { key: localKey("row"), values };
}

const cellAttribute = (rowKey: string, columnKey: string) => `${rowKey}:${columnKey}`;

/**
 * Spreadsheet-like row entry for future invoice, bill and journal lines.
 * Keyboard contract:
 * - Tab / Shift+Tab move through every control in DOM order, including the
 *   row's Remove button, and leave the grid after the last control.
 * - Enter commits the current cell and moves to the next editable cell in the
 *   row, then to the first editable cell of the next row; on the last cell of
 *   the last row it adds a new row. Enter inside an open picker list selects
 *   the option instead and never reaches the grid.
 * - Escape closes an open picker or reverts its text; it never clears rows.
 * - Arrow keys are left to the controls (option lists, native select).
 * The grid owns no accounting calculations; it emits typed row values.
 */
export function TransactionGrid<Row extends GridRowValues>({
  label,
  columns,
  rows,
  onChange,
  createRow,
  addRowLabel = "Add row",
  minRows = 1,
  maxHeight,
  minWidth = "640px",
  footer,
  className,
}: TransactionGridProps<Row>) {
  const rootRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const [touched, setTouched] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!pendingFocus.current) return;
    const target = rootRef.current?.querySelector<HTMLElement>(
      `[data-grid-cell="${pendingFocus.current}"]`,
    );
    pendingFocus.current = null;
    target?.focus();
  });

  const editableColumns = columns.filter(isEditable);

  /** Focus a cell that is already rendered, or defer until the next render. */
  const focusCell = (rowKey: string, columnKey: string) => {
    const attribute = cellAttribute(rowKey, columnKey);
    const target = rootRef.current?.querySelector<HTMLElement>(
      `[data-grid-cell="${attribute}"]`,
    );
    if (target) target.focus();
    else pendingFocus.current = attribute;
  };

  const setCell = (rowKey: string, columnKey: keyof Row & string, value: Row[keyof Row & string]) => {
    onChange(
      rows.map((row) =>
        row.key === rowKey ? { ...row, values: { ...row.values, [columnKey]: value } } : row,
      ),
    );
  };

  const addRow = () => {
    const row = newGridRow(createRow());
    onChange([...rows, row]);
    const first = editableColumns[0];
    if (first) focusCell(row.key, first.key);
  };

  const removeRow = (rowKey: string) => {
    const index = rows.findIndex((row) => row.key === rowKey);
    let next = rows.filter((row) => row.key !== rowKey);
    if (next.length < minRows) next = [...next, newGridRow(createRow())];
    onChange(next);
    const target = next[Math.min(index, next.length - 1)];
    const first = editableColumns[0];
    if (target && first) focusCell(target.key, first.key);
  };

  const markTouched = (rowKey: string, columnKey: string) => {
    const id = cellAttribute(rowKey, columnKey);
    if (!touched.has(id)) setTouched((current) => new Set(current).add(id));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Enter" || event.defaultPrevented) return;
    const control = (event.target as HTMLElement).closest<HTMLElement>("[data-grid-cell]");
    const attribute = control?.dataset.gridCell;
    if (!attribute) return;
    const separator = attribute.lastIndexOf(":");
    const rowKey = attribute.slice(0, separator);
    const columnKey = attribute.slice(separator + 1);
    const rowIndex = rows.findIndex((row) => row.key === rowKey);
    const columnIndex = editableColumns.findIndex((column) => column.key === columnKey);
    if (rowIndex < 0 || columnIndex < 0) return;
    event.preventDefault();
    const nextColumn = editableColumns[columnIndex + 1];
    if (nextColumn) {
      focusCell(rowKey, nextColumn.key);
      return;
    }
    const nextRow = rows[rowIndex + 1];
    const first = editableColumns[0];
    if (!first) return;
    if (nextRow) focusCell(nextRow.key, first.key);
    else addRow();
  };

  const renderCell = (row: GridRow<Row>, column: GridColumn<Row>, rowNumber: number): ReactNode => {
    const values = row.values;
    if (column.kind === "display") {
      const raw = values[column.key];
      return column.render ? column.render(values) : (raw ?? "");
    }
    const attribute = cellAttribute(row.key, column.key);
    const name = `${column.header}, row ${rowNumber}`;
    const value: string | null = values[column.key] ?? null;
    const isTouched = touched.has(attribute);
    const external = row.errors?.[column.key] ?? null;
    const requiredError =
      column.required && isTouched && (value === null || value === "") ? "Required." : null;
    const error = external ?? requiredError;
    const common = {
      label: column.header,
      hideLabel: true,
      variant: "cell" as const,
      required: column.required,
      "aria-label": name,
      "data-grid-cell": attribute,
      error,
    };
    switch (column.kind) {
      case "text":
        return (
          <TextInput
            {...common}
            value={value ?? ""}
            placeholder={column.placeholder}
            onChange={(next) => setCell(row.key, column.key, next as Row[typeof column.key])}
            onBlur={() => markTouched(row.key, column.key)}
          />
        );
      case "entity":
        return (
          <EntityPicker
            {...common}
            value={value}
            options={column.options}
            loading={column.loading}
            placeholder={column.placeholder}
            emptyState={column.emptyState}
            emptyAction={column.emptyAction}
            onChange={(id) => {
              setCell(row.key, column.key, id as Row[typeof column.key]);
              markTouched(row.key, column.key);
            }}
          />
        );
      case "decimal":
        return (
          <DecimalInput
            {...common}
            value={value ?? ""}
            scale={column.scale}
            allowNegative={column.allowNegative}
            allowZero={column.allowZero}
            onChange={(next) => setCell(row.key, column.key, next.text as Row[typeof column.key])}
            onBlur={() => markTouched(row.key, column.key)}
          />
        );
      case "money":
        return (
          <MoneyInput
            {...common}
            value={value ?? ""}
            scale={column.scale}
            allowNegative={column.allowNegative}
            allowZero={column.allowZero}
            onChange={(next) => setCell(row.key, column.key, next.text as Row[typeof column.key])}
            onBlur={() => markTouched(row.key, column.key)}
          />
        );
      case "date":
        return (
          <DateInput
            {...common}
            value={value ?? ""}
            onChange={(next) => setCell(row.key, column.key, next as Row[typeof column.key])}
            onBlur={() => markTouched(row.key, column.key)}
          />
        );
      case "select":
        return (
          <SelectInput
            {...common}
            value={value}
            options={column.options}
            placeholder={column.placeholder}
            onChange={(next) => {
              setCell(row.key, column.key, next as Row[typeof column.key]);
              markTouched(row.key, column.key);
            }}
          />
        );
    }
  };

  return (
    <div ref={rootRef} className={["grid", className].filter(Boolean).join(" ")} onKeyDown={onKeyDown}>
      <div className="grid__scroll" style={maxHeight ? { maxHeight } : undefined}>
        <table className="grid__table" aria-label={label} style={{ minWidth }}>
          <colgroup>
            <col className="grid__col-number" />
            {columns.map((column) => (
              <col key={column.key} style={column.width ? { width: column.width } : undefined} />
            ))}
            <col className="grid__col-remove" />
          </colgroup>
          <thead className="grid__head">
            <tr>
              <th scope="col" className="grid__header grid__header--number">
                <span className="visually-hidden">Row</span>#
              </th>
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={`grid__header${
                    column.kind === "decimal" || column.kind === "money" || (column.kind === "display" && (column.numeric || column.align === "right"))
                      ? " grid__header--right"
                      : ""
                  }`}
                >
                  {column.kind === "money" && column.currency ? `${column.header} (${column.currency})` : column.header}
                  {column.required ? (
                    <span className="field__required" aria-hidden="true">
                      *
                    </span>
                  ) : null}
                </th>
              ))}
              <th scope="col" className="grid__header grid__header--remove">
                <span className="visually-hidden">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <RowGroup key={row.key} rowError={row.rowError} columnCount={columns.length + 2}>
                <td className="grid__cell grid__cell--number num">{index + 1}</td>
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={`grid__cell grid__cell--${column.kind}${
                      column.kind === "display" && (column.numeric || column.align === "right")
                        ? " grid__cell--right num"
                        : ""
                    }`}
                  >
                    {renderCell(row, column, index + 1)}
                  </td>
                ))}
                <td className="grid__cell grid__cell--remove">
                  <button
                    type="button"
                    className="grid__remove"
                    aria-label={`Remove row ${index + 1}`}
                    onClick={() => removeRow(row.key)}
                  >
                    <Icon name="close" />
                  </button>
                </td>
              </RowGroup>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid__footer">
        <Button variant="ghost" size="sm" onClick={addRow}>
          <Icon name="plus" />
          {addRowLabel}
        </Button>
        {footer ? <div className="grid__footer-extra">{footer}</div> : null}
      </div>
    </div>
  );
}

function RowGroup({
  children,
  rowError,
  columnCount,
}: {
  children: ReactNode;
  rowError?: string;
  columnCount: number;
}) {
  return (
    <>
      <tr className={`grid__row${rowError ? " grid__row--invalid" : ""}`}>{children}</tr>
      {rowError ? (
        <tr className="grid__row-error">
          <td colSpan={columnCount}>
            <span className="field__error">{rowError}</span>
          </td>
        </tr>
      ) : null}
    </>
  );
}
