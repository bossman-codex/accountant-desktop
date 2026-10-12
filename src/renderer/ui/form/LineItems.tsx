import { type KeyboardEvent, type ReactNode } from "react";
import { Button } from "../../components/Button";
import { MenuButton } from "../MenuButton";

/**
 * Line-item entry: a structured form adds or updates one line at a time, and
 * a compact table reviews the lines that have been added. Cells are never
 * edited in place — editing a line loads it back into the form. The parent
 * document owns persistence; nothing here is sent to the accounting service.
 */

export interface LineItemColumn<L> {
  key: string;
  header: string;
  render: (line: L, index: number) => ReactNode;
  /** Right-aligned with tabular numerals. */
  numeric?: boolean;
  width?: string;
}

/**
 * The form that adds a line, or updates the line being edited. Enter inside a
 * single-line control adds or updates, so a keyboard user never has to reach
 * for the mouse between lines.
 */
export function LineItemForm({
  title,
  description,
  editing,
  children,
  onSubmit,
  onCancelEdit,
  addLabel = "Add item",
  updateLabel = "Update item",
  disabled,
  error,
}: {
  title: string;
  description?: ReactNode;
  /** True while an existing line is loaded for editing. */
  editing: boolean;
  children: ReactNode;
  onSubmit: () => void;
  onCancelEdit: () => void;
  addLabel?: string;
  updateLabel?: string;
  disabled?: boolean;
  /** Why the line cannot be added yet; shown beside the action. */
  error?: string | null;
}) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (event.key !== "Enter" || event.defaultPrevented) return;
    if (
      target.tagName === "TEXTAREA" ||
      target.getAttribute("role") === "combobox"
    )
      return;
    event.preventDefault();
    if (!disabled) onSubmit();
  };
  return (
    <div
      className={`line-item-form${editing ? " line-item-form--editing" : ""}`}
      onKeyDown={onKeyDown}
    >
      <div className="line-item-form__head">
        <h3 className="line-item-form__title">
          {editing ? `Edit ${title.toLowerCase()}` : title}
        </h3>
        {description ? (
          <span className="line-item-form__hint">{description}</span>
        ) : null}
      </div>
      <div className="line-item-form__fields">{children}</div>
      <div className="line-item-form__actions">
        {error ? (
          <p className="line-item-form__error" role="status">
            {error}
          </p>
        ) : (
          <span />
        )}
        {editing ? (
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onCancelEdit}
              disabled={disabled}
            >
              Cancel edit
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={onSubmit}
              disabled={disabled}
            >
              {updateLabel}
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onSubmit}
            disabled={disabled}
          >
            {addLabel}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Compact review table of the lines added so far, with explicit row actions. */
export function LineItemTable<L>({
  label,
  columns,
  lines,
  lineKey,
  onEdit,
  onRemove,
  editingKey,
  empty,
  footer,
  disabled,
  actions: actionStyle = "buttons",
}: {
  label: string;
  columns: readonly LineItemColumn<L>[];
  lines: readonly L[];
  lineKey: (line: L, index: number) => string;
  onEdit?: (line: L, index: number) => void;
  onRemove?: (line: L, index: number) => void;
  /** Key of the line currently loaded in the form. */
  editingKey?: string | null;
  empty: ReactNode;
  /** Totals row content, rendered in the table footer. */
  footer?: ReactNode;
  disabled?: boolean;
  /**
   * How row actions are shown: "buttons" keeps Edit and Remove visible;
   * "menu" collapses them into one restrained overflow control, for documents
   * whose tables are read far more often than they are edited.
   */
  actions?: "buttons" | "menu";
}) {
  const hasActions = Boolean(onEdit || onRemove);
  if (lines.length === 0)
    return (
      <div className="line-items line-items--empty">
        <p className="line-items__empty">{empty}</p>
      </div>
    );
  return (
    <div className="line-items">
      <table className="line-items__table" aria-label={label}>
        <thead>
          <tr>
            <th className="line-items__index" scope="col">
              #
            </th>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={column.numeric ? "num" : undefined}
                style={column.width ? { width: column.width } : undefined}
              >
                {column.header}
              </th>
            ))}
            {hasActions ? (
              <th scope="col" className="line-items__actions-header">
                <span className="visually-hidden">Line actions</span>
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {lines.map((line, index) => {
            const key = lineKey(line, index);
            return (
              <tr
                key={key}
                className={
                  key === editingKey ? "line-items__row--editing" : undefined
                }
              >
                <td className="line-items__index">{index + 1}</td>
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={column.numeric ? "num" : undefined}
                  >
                    {column.render(line, index)}
                  </td>
                ))}
                {hasActions ? (
                  <td className="line-items__actions">
                    {actionStyle === "menu" ? (
                      <MenuButton
                        label={`Actions for line ${index + 1}`}
                        variant="ghost"
                        size="sm"
                        iconOnly
                        disabled={disabled}
                        items={[
                          ...(onEdit
                            ? [
                                {
                                  id: "edit",
                                  label: "Edit",
                                  onSelect: () => onEdit(line, index),
                                },
                              ]
                            : []),
                          ...(onRemove
                            ? [
                                {
                                  id: "remove",
                                  label: "Remove",
                                  destructive: true,
                                  onSelect: () => onRemove(line, index),
                                },
                              ]
                            : []),
                        ]}
                      />
                    ) : (
                      <>
                        {onEdit ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => onEdit(line, index)}
                            disabled={disabled}
                          >
                            Edit
                          </Button>
                        ) : null}
                        {onRemove ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => onRemove(line, index)}
                            disabled={disabled}
                          >
                            Remove
                          </Button>
                        ) : null}
                      </>
                    )}
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
        {footer ? <tfoot>{footer}</tfoot> : null}
      </table>
    </div>
  );
}
