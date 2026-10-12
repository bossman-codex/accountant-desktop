import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import { LoadingState } from "./states";

export interface DataTableColumn<Row> {
  key: string;
  header: string;
  /** Plain value used for default rendering and sorting. */
  value?: (row: Row) => string | number | null | undefined;
  /** Custom cell content; falls back to `value`. */
  render?: (row: Row) => ReactNode;
  align?: "left" | "right" | "center";
  /** Right-aligned with tabular numerals. Implies align "right". */
  numeric?: boolean;
  sortable?: boolean;
  /** CSS width, e.g. "8rem" or "12%". */
  width?: string;
}

export interface SortState {
  key: string;
  direction: "asc" | "desc";
}

export interface DataTableProps<Row> {
  columns: readonly DataTableColumn<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  /** Accessible name of the table. */
  label: string;
  selectedKey?: string | null;
  onSelect?: (key: string, row: Row) => void;
  /**
   * Opens the row's record. Invoked by a single click, by Enter, and by
   * double-click. A row that can be opened says so with a pointer cursor; a
   * table without this prop stays a selection-only list.
   */
  onActivate?: (key: string, row: Row) => void;
  loading?: boolean;
  emptyState?: ReactNode;
  /** Controlled sort; when omitted the table sorts internally. */
  sort?: SortState | null;
  onSortChange?: (sort: SortState | null) => void;
  defaultSort?: SortState;
  className?: string;
  /** Optional semantic table footer. It is outside the interactive row body. */
  footer?: ReactNode;
}

/**
 * True when a click landed on a control the row itself owns -- a draft tick box,
 * a row action, an overflow menu or a link. Those act on their own and must not
 * also open the record.
 */
function fromOwnControl(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    !!target.closest(
      "button, a, input, select, textarea, label, [role='button'], [role='menuitem'], [role='checkbox']",
    )
  );
}

function compare(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

/**
 * Compact desktop data table: right-aligned numerics, one selected row, subtle
 * hover, visible keyboard focus. Arrow Up/Down move the selection, Home/End
 * jump, Enter opens. Cells are never editable: records are created and edited
 * in structured forms (docs/ui-architecture.md).
 *
 * A single click opens the row's record when `onActivate` is given. Double-click
 * and Enter do the same thing, so the pointer and the keyboard agree and neither
 * is the only way in.
 */
export function DataTable<Row>({
  columns,
  rows,
  rowKey,
  label,
  selectedKey = null,
  onSelect,
  onActivate,
  loading,
  emptyState,
  sort,
  onSortChange,
  defaultSort,
  className,
  footer,
}: DataTableProps<Row>) {
  const [internalSort, setInternalSort] = useState<SortState | null>(
    defaultSort ?? null,
  );
  const activeSort = sort === undefined ? internalSort : sort;
  const bodyRef = useRef<HTMLTableSectionElement>(null);

  const setSort = (next: SortState | null) => {
    if (sort === undefined) setInternalSort(next);
    onSortChange?.(next);
  };

  const sortedRows = (() => {
    if (!activeSort) return rows;
    const column = columns.find((c) => c.key === activeSort.key);
    if (!column?.value) return rows;
    const accessor = column.value;
    const direction = activeSort.direction === "asc" ? 1 : -1;
    return [...rows].sort(
      (a, b) => compare(accessor(a), accessor(b)) * direction,
    );
  })();

  const selectedIndex = sortedRows.findIndex(
    (row) => rowKey(row) === selectedKey,
  );
  // Roving tabindex: the selected row (or the first row) is the tab stop.
  const tabStopIndex = selectedIndex >= 0 ? selectedIndex : 0;

  const focusRow = (index: number) => {
    const row =
      bodyRef.current?.querySelectorAll<HTMLTableRowElement>("tr[data-row]")[
        index
      ];
    row?.focus();
  };

  const selectIndex = (index: number) => {
    const row = sortedRows[index];
    if (!row) return;
    onSelect?.(rowKey(row), row);
    focusRow(index);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTableSectionElement>) => {
    if (sortedRows.length === 0) return;
    const current = selectedIndex >= 0 ? selectedIndex : -1;
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        selectIndex(Math.min(sortedRows.length - 1, current + 1));
        return;
      case "ArrowUp":
        event.preventDefault();
        selectIndex(Math.max(0, current <= 0 ? 0 : current - 1));
        return;
      case "Home":
        event.preventDefault();
        selectIndex(0);
        return;
      case "End":
        event.preventDefault();
        selectIndex(sortedRows.length - 1);
        return;
      case "Enter": {
        const row = sortedRows[current];
        if (row && onActivate) {
          event.preventDefault();
          onActivate(rowKey(row), row);
        }
        return;
      }
      default:
        return;
    }
  };

  const alignClass = (column: DataTableColumn<Row>) =>
    column.numeric || column.align === "right"
      ? "table__cell--right"
      : column.align === "center"
        ? "table__cell--center"
        : "";

  const showEmpty = !loading && sortedRows.length === 0;

  return (
    <div className={["table-region", className].filter(Boolean).join(" ")}>
      <table
        className="table"
        role="grid"
        aria-label={label}
        aria-busy={loading || undefined}
      >
        <colgroup>
          {columns.map((column) => (
            <col
              key={column.key}
              style={column.width ? { width: column.width } : undefined}
            />
          ))}
        </colgroup>
        <thead className="table__head">
          <tr role="row">
            {columns.map((column) => {
              const sorted =
                activeSort?.key === column.key ? activeSort.direction : null;
              const sortable = column.sortable && column.value;
              return (
                <th
                  key={column.key}
                  scope="col"
                  role="columnheader"
                  className={[
                    "table__header",
                    alignClass(column),
                    column.numeric ? "num" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  aria-sort={
                    sorted
                      ? sorted === "asc"
                        ? "ascending"
                        : "descending"
                      : undefined
                  }
                >
                  {sortable ? (
                    <button
                      type="button"
                      className="table__sort"
                      onClick={() =>
                        setSort(
                          sorted === "asc"
                            ? { key: column.key, direction: "desc" }
                            : sorted === "desc"
                              ? null
                              : { key: column.key, direction: "asc" },
                        )
                      }
                    >
                      <span>{column.header}</span>
                      <Icon
                        name={sorted === "desc" ? "chevron-down" : "chevron-up"}
                        className={`table__sort-icon${sorted ? " table__sort-icon--active" : ""}`}
                      />
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody ref={bodyRef} className="table__body" onKeyDown={onKeyDown}>
          {sortedRows.map((row, index) => {
            const key = rowKey(row);
            const selected = key === selectedKey;
            return (
              <tr
                key={key}
                role="row"
                data-row={key}
                className={[
                  "table__row",
                  selected ? "table__row--selected" : "",
                  onActivate ? "table__row--openable" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-selected={selected}
                tabIndex={index === tabStopIndex ? 0 : -1}
                onClick={(event) => {
                  // A tick box, row action or link inside the row is its own
                  // control: it must not also open the record.
                  if (fromOwnControl(event.target)) return;
                  onSelect?.(key, row);
                  onActivate?.(key, row);
                }}
                onDoubleClick={(event) => {
                  if (fromOwnControl(event.target)) return;
                  onActivate?.(key, row);
                }}
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    role="gridcell"
                    className={[
                      "table__cell",
                      alignClass(column),
                      column.numeric ? "num" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {column.render
                      ? column.render(row)
                      : (column.value?.(row) ?? "")}
                  </td>
                ))}
              </tr>
            );
          })}
          {loading ? (
            <tr className="table__status-row">
              <td colSpan={columns.length}>
                <LoadingState
                  variant={sortedRows.length ? "inline" : "block"}
                />
              </td>
            </tr>
          ) : null}
          {showEmpty ? (
            <tr className="table__status-row">
              <td colSpan={columns.length}>
                {emptyState ?? (
                  <EmptyState title="Nothing to show" size="compact" />
                )}
              </td>
            </tr>
          ) : null}
        </tbody>
        {footer ? <tfoot className="table__foot">{footer}</tfoot> : null}
      </table>
    </div>
  );
}
