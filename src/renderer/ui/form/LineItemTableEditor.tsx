import type { ReactNode } from "react";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";

export interface EditorColumn<Row> {
  key: string;
  header: string;
  /** CSS width; the description column is normally left to take the rest. */
  width?: string;
  numeric?: boolean;
  /** The editable control, or read-out, for this cell. */
  render: (row: Row, index: number) => ReactNode;
}

/**
 * A structured, editable line table: one invoice item per row, every field
 * editable in place, and a new row added directly underneath.
 *
 * This is deliberately not a spreadsheet. Cells hold ordinary labelled form
 * controls so the keyboard, screen readers and validation all behave as they do
 * anywhere else in the product; what changes is that a line no longer needs its
 * own form or dialog. Amounts shown here are a live preview only — the
 * accounting service recomputes every figure when the document is saved.
 */
export function LineItemTableEditor<Row>({
  label,
  columns,
  rows,
  rowKey,
  onAdd,
  onRemove,
  addLabel = "Add new item",
  /** Shown in place of rows before the first item is added. */
  empty,
  disabled,
  canRemove = true,
  footer,
}: {
  label: string;
  columns: readonly EditorColumn<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  onAdd: () => void;
  onRemove: (row: Row) => void;
  addLabel?: string;
  empty?: ReactNode;
  disabled?: boolean;
  /** False while the document must keep its last line. */
  canRemove?: boolean;
  footer?: ReactNode;
}) {
  return (
    <div className="line-editor">
      <table className="line-editor__table" aria-label={label}>
        <colgroup>
          {columns.map((column) => (
            <col
              key={column.key}
              style={column.width ? { width: column.width } : undefined}
            />
          ))}
          <col style={{ width: "3rem" }} />
        </colgroup>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={
                  column.numeric
                    ? "line-editor__header num"
                    : "line-editor__header"
                }
              >
                {column.header}
              </th>
            ))}
            {/* The remove control needs no heading, but the column does. */}
            <th scope="col" className="line-editor__header">
              <span className="visually-hidden">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={rowKey(row)} className="line-editor__row">
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={
                    column.numeric
                      ? "line-editor__cell num"
                      : "line-editor__cell"
                  }
                >
                  {column.render(row, index)}
                </td>
              ))}
              <td className="line-editor__cell line-editor__cell--actions">
                <button
                  type="button"
                  className="line-editor__remove"
                  onClick={() => onRemove(row)}
                  disabled={disabled || !canRemove}
                  aria-label={`Remove item ${index + 1}`}
                  title={
                    canRemove
                      ? "Remove this item"
                      : "An invoice needs at least one item"
                  }
                >
                  <Icon name="close" />
                </button>
              </td>
            </tr>
          ))}
          {rows.length === 0 && empty ? (
            <tr>
              <td className="line-editor__empty" colSpan={columns.length + 1}>
                {empty}
              </td>
            </tr>
          ) : null}
        </tbody>
        {footer ? <tfoot>{footer}</tfoot> : null}
      </table>
      {/* Part of the table, directly under the last row. */}
      <div className="line-editor__add">
        <Button variant="ghost" size="sm" onClick={onAdd} disabled={disabled}>
          <Icon name="plus" /> {addLabel}
        </Button>
      </div>
    </div>
  );
}
