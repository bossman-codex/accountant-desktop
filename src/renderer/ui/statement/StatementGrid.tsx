import {
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type UIEvent,
} from "react";
import { formatDateDisplay } from "../DateInput";
import { addDecimals, formatMoney, parseDecimal } from "../decimal";
import type { StatementColumn, StatementRow } from "./types";

/**
 * Dense read-only rendering for statements, ledgers and report views: the
 * financial half of the desktop (docs/ui-architecture.md). Rows are selected
 * and opened, never edited — data entry happens in structured forms. Long
 * statements are windowed so a ledger of thousands of rows stays responsive,
 * and the markup is a plain table so a selection copies into a spreadsheet.
 */
export interface StatementGridProps {
  /** Accessible name, e.g. "Trial balance". */
  label: string;
  columns: readonly StatementColumn[];
  rows: readonly StatementRow[];
  /** Enter or double-click on a data row. */
  onOpenRow?: (row: StatementRow, index: number) => void;
  /** Rows needing attention, keyed by row id; shown as a marker and a title. */
  rowErrors?: Readonly<Record<string, string>>;
  /** Extra status bar content, e.g. "Net pay 1,000.00". */
  status?: ReactNode;
  /** Height of the grid including its status bar. */
  height?: number | string;
  emptyMessage?: ReactNode;
  className?: string;
}

const ROW_HEIGHT = 24;
const OVERSCAN = 12;

const isNumeric = (column: StatementColumn) =>
  column.type === "money" || column.type === "number";

/** Accounting presentation: grouped to two decimals, negatives in brackets. */
function money(value: string): string {
  const parsed = parseDecimal(value, { allowNegative: true });
  if (!parsed.ok) return value;
  const text = formatMoney(parsed.value.replace(/^-/, ""));
  return parsed.negative ? `(${text})` : text;
}

function cellText(column: StatementColumn, value: string): string {
  if (!value) return "";
  if (column.type === "money") return money(value);
  if (column.type === "date") return formatDateDisplay(value);
  return value;
}

export function StatementGrid({
  label,
  columns,
  rows,
  onOpenRow,
  rowErrors,
  status,
  height = "100%",
  emptyMessage = "Nothing to show.",
  className,
}: StatementGridProps) {
  const [active, setActive] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(640);
  const bodyRef = useRef<HTMLDivElement>(null);

  // Column totals ignore section, subtotal and total rows: those are already
  // totals produced by the accounting service.
  const totals = useMemo(() => {
    const out: Record<string, string> = {};
    for (const column of columns) {
      if (!column.total) continue;
      let sum = "0";
      for (const row of rows)
        if (!row.kind && row.cells[column.key])
          sum = addDecimals(sum, row.cells[column.key]!);
      out[column.key] = sum;
    }
    return out;
  }, [columns, rows]);

  const first = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const last = Math.min(
    rows.length,
    Math.ceil((scrollTop + viewport) / ROW_HEIGHT) + OVERSCAN,
  );
  const windowed = rows.slice(first, last);

  const focusRow = (index: number) => {
    const next = Math.max(0, Math.min(rows.length - 1, index));
    setActive(next);
    const top = next * ROW_HEIGHT;
    const element = bodyRef.current;
    if (!element) return;
    if (top < element.scrollTop) element.scrollTop = top;
    else if (top + ROW_HEIGHT > element.scrollTop + element.clientHeight)
      element.scrollTop = top + ROW_HEIGHT - element.clientHeight;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (rows.length === 0) return;
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        return focusRow(active + 1);
      case "ArrowUp":
        event.preventDefault();
        return focusRow(active - 1);
      case "PageDown":
        event.preventDefault();
        return focusRow(active + Math.floor(viewport / ROW_HEIGHT));
      case "PageUp":
        event.preventDefault();
        return focusRow(active - Math.floor(viewport / ROW_HEIGHT));
      case "Home":
        event.preventDefault();
        return focusRow(0);
      case "End":
        event.preventDefault();
        return focusRow(rows.length - 1);
      case "Enter": {
        const row = rows[active];
        if (row && !row.kind && onOpenRow) {
          event.preventDefault();
          onOpenRow(row, active);
        }
        return;
      }
      default:
        return;
    }
  };

  const onScroll = (event: UIEvent<HTMLDivElement>) => {
    const element = event.currentTarget;
    setScrollTop(element.scrollTop);
    setViewport(element.clientHeight);
  };

  return (
    <div
      className={["statement", className].filter(Boolean).join(" ")}
      style={{ height }}
    >
      <div
        ref={bodyRef}
        className="statement__scroll"
        tabIndex={0}
        role="group"
        aria-label={label}
        onKeyDown={onKeyDown}
        onScroll={onScroll}
      >
        <table
          className="statement__table"
          aria-label={label}
          aria-rowcount={rows.length}
        >
          <thead>
            <tr>
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={isNumeric(column) ? "num" : undefined}
                  style={
                    column.width
                      ? { width: column.width, minWidth: column.width }
                      : undefined
                  }
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {first > 0 ? (
              <tr className="statement__spacer" aria-hidden="true">
                <td
                  colSpan={columns.length}
                  style={{ height: first * ROW_HEIGHT }}
                />
              </tr>
            ) : null}
            {windowed.map((row, offset) => {
              const index = first + offset;
              const problem = rowErrors?.[row.id];
              const classes = [
                "statement__row",
                row.kind ? `statement__row--${row.kind}` : "",
                index === active ? "statement__row--active" : "",
                problem ? "statement__row--attention" : "",
              ]
                .filter(Boolean)
                .join(" ");
              return (
                <tr
                  key={row.id}
                  className={classes}
                  aria-rowindex={index + 1}
                  aria-selected={index === active}
                  title={problem}
                  onClick={() => setActive(index)}
                  onDoubleClick={() => !row.kind && onOpenRow?.(row, index)}
                >
                  {columns.map((column, columnIndex) => (
                    <td
                      key={column.key}
                      className={isNumeric(column) ? "num" : undefined}
                      style={
                        columnIndex === 0 && row.indent
                          ? { paddingLeft: 12 + row.indent * 14 }
                          : undefined
                      }
                    >
                      {cellText(column, row.cells[column.key] ?? "")}
                    </td>
                  ))}
                </tr>
              );
            })}
            {last < rows.length ? (
              <tr className="statement__spacer" aria-hidden="true">
                <td
                  colSpan={columns.length}
                  style={{ height: (rows.length - last) * ROW_HEIGHT }}
                />
              </tr>
            ) : null}
            {rows.length === 0 ? (
              <tr className="statement__row statement__row--empty">
                <td colSpan={columns.length}>{emptyMessage}</td>
              </tr>
            ) : null}
          </tbody>
          {Object.keys(totals).length && rows.length ? (
            <tfoot>
              <tr>
                {columns.map((column, index) => (
                  <td
                    key={column.key}
                    className={isNumeric(column) ? "num" : undefined}
                  >
                    {column.total
                      ? cellText(column, totals[column.key] ?? "")
                      : index === 0
                        ? "Total"
                        : ""}
                  </td>
                ))}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      <div className="statement__status">
        <span>
          {rows.length} {rows.length === 1 ? "row" : "rows"}
        </span>
        {status}
      </div>
    </div>
  );
}
