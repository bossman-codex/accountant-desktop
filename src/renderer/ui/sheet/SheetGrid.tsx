import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { localKey } from "../focus";
import {
  columnLetter,
  displayCell,
  formatAccounting,
  matchLookup,
  parseRow,
  parseTsv,
  sumValues,
  toTsv,
  type ParsedRow,
} from "./parse";
import type { CellAddress, DateOrder, LookupOption, SheetColumn, SheetRow, SheetSelection } from "./types";

export interface SheetGridProps {
  /** Accessible name, e.g. "Journal lines". */
  label: string;
  columns: readonly SheetColumn[];
  rows: readonly SheetRow[];
  /** Receives the complete next row list after any edit, paste, fill, insert or delete. */
  onChange?: (rows: SheetRow[]) => void;
  /** A whole read-only sheet (reports, ledgers): select, copy and sum, but no edits. */
  readOnly?: boolean;
  /** Empty rows shown after the data so there is always somewhere to type or paste. */
  spareRows?: number;
  /** Most rows a sheet will hold; larger pastes are cut off with a notice. */
  maxRows?: number;
  dateOrder?: DateOrder;
  /** Errors the application attaches after saving, keyed by row id then column key. */
  cellErrors?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** Row-level errors from the application, shown on the row number. */
  rowErrors?: Readonly<Record<string, string>>;
  /** Double-click / Enter on a row of a read-only sheet. */
  onOpenRow?: (row: SheetRow, index: number) => void;
  /** Extra status bar content (e.g. "Debits = Credits"). */
  status?: ReactNode;
  /** Height of the whole sheet including formula and status bars. */
  height?: number | string;
  className?: string;
}

const ROW_HEIGHT = 24;
const HEADER_HEIGHT = 40;
const ROW_NUMBER_WIDTH = 48;
const OVERSCAN = 8;
const HISTORY_LIMIT = 100;

const blankRow = (): SheetRow => ({ id: localKey("row"), cells: {} });
const isNumeric = (c: SheetColumn) => c.type === "money" || c.type === "number" || (c.type === "computed" && c.format !== "text");
const isEditable = (c: SheetColumn) => c.type !== "computed" && !c.readOnly;
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

function rangeOf(selection: SheetSelection) {
  return {
    top: Math.min(selection.anchor.row, selection.focus.row),
    bottom: Math.max(selection.anchor.row, selection.focus.row),
    left: Math.min(selection.anchor.col, selection.focus.col),
    right: Math.max(selection.anchor.col, selection.focus.col),
  };
}

interface Editing {
  row: number;
  col: number;
  text: string;
  /** "enter": started by typing, arrows commit and move (Excel's Enter mode). "edit": F2 or double-click. */
  mode: "enter" | "edit";
  highlight: number;
}

/**
 * Spreadsheet-style entry and review. Behaves the way Excel does for the keys
 * accountants use every day: arrows, Tab, Enter, F2, Delete, Ctrl+C / X / V,
 * Ctrl+D / R fill, Ctrl+Z / Y, Shift to extend a selection, and the status bar
 * Count / Sum / Average of the selection. Cells hold values only; computed
 * columns are calculated by the sheet from parsed values, and the application
 * (the accounting service) remains the authority for every saved figure.
 */
export function SheetGrid({
  label,
  columns,
  rows,
  onChange,
  readOnly = false,
  spareRows = 20,
  maxRows = 5000,
  dateOrder = "dmy",
  cellErrors,
  rowErrors,
  onOpenRow,
  status,
  height = 480,
  className,
}: SheetGridProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLInputElement>(null);
  const [selection, setSelection] = useState<SheetSelection>({ anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } });
  const [editing, setEditing] = useState<Editing | null>(null);
  const [widths, setWidths] = useState<number[]>(() => columns.map((c) => c.width ?? 130));
  const [scroll, setScroll] = useState({ top: 0, left: 0, height: 400 });
  const [notice, setNotice] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const undoStack = useRef<SheetRow[][]>([]);
  const redoStack = useRef<SheetRow[][]>([]);
  const dragging = useRef(false);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  // Keep a width the user dragged for as long as that column exists.
  const columnSignature = columns.map((c) => c.key).join("|");
  const widthsFor = useRef(columnSignature);
  useEffect(() => {
    if (widthsFor.current === columnSignature) return;
    widthsFor.current = columnSignature;
    setWidths(columns.map((c) => c.width ?? 130));
    setNotice(null);
  }, [columnSignature, columns]);

  const editable = !readOnly && !!onChange;
  const parsed = useMemo<ParsedRow[]>(() => rows.map((row) => parseRow(columns, row, dateOrder)), [rows, columns, dateOrder]);
  const rowCount = Math.min(maxRows, readOnly ? Math.max(rows.length, 1) : rows.length + spareRows);
  const colCount = columns.length;
  const range = rangeOf(selection);
  const active = selection.focus;

  // ---- geometry and virtualisation --------------------------------------------
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const measure = () => setScroll({ top: element.scrollTop, left: element.scrollLeft, height: element.clientHeight || 400 });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const offsets = useMemo(() => {
    const out = [ROW_NUMBER_WIDTH];
    for (const w of widths) out.push(out[out.length - 1]! + w);
    return out;
  }, [widths]);
  const totalWidth = offsets[offsets.length - 1]!;
  const first = clamp(Math.floor(scroll.top / ROW_HEIGHT) - OVERSCAN, 0, Math.max(0, rowCount - 1));
  const last = clamp(Math.ceil((scroll.top + scroll.height) / ROW_HEIGHT) + OVERSCAN, 0, rowCount - 1);

  const scrollIntoView = useCallback(
    (cell: CellAddress) => {
      const element = scrollRef.current;
      if (!element) return;
      const top = cell.row * ROW_HEIGHT;
      const viewTop = element.scrollTop;
      const viewBottom = viewTop + element.clientHeight - HEADER_HEIGHT - ROW_HEIGHT * 2;
      if (top < viewTop) element.scrollTop = top;
      else if (top > viewBottom) element.scrollTop = top - (element.clientHeight - HEADER_HEIGHT - ROW_HEIGHT * 2);
      const left = offsets[cell.col]! - ROW_NUMBER_WIDTH;
      const right = offsets[cell.col + 1]!;
      if (left < element.scrollLeft) element.scrollLeft = left;
      else if (right > element.scrollLeft + element.clientWidth) element.scrollLeft = right - element.clientWidth;
    },
    [offsets],
  );

  const focusGrid = () => rootRef.current?.focus({ preventScroll: true });

  // ---- mutations ----------------------------------------------------------------
  const commitRows = useCallback(
    (next: SheetRow[], label?: string) => {
      if (!editable) return;
      undoStack.current.push(rowsRef.current.map((r) => ({ ...r, cells: { ...r.cells } })));
      if (undoStack.current.length > HISTORY_LIMIT) undoStack.current.shift();
      redoStack.current = [];
      onChange!(next);
      if (label) setNotice(label);
    },
    [editable, onChange],
  );

  /** Copy of rows long enough to hold `index`. */
  const withRows = (index: number): SheetRow[] => {
    const next = rowsRef.current.map((r) => ({ ...r, cells: { ...r.cells } }));
    while (next.length <= index && next.length < maxRows) next.push(blankRow());
    return next;
  };

  const writeCells = (writes: Array<{ row: number; col: number; text: string }>, noticeText?: string) => {
    if (!editable || writes.length === 0) return;
    const maxRow = Math.max(...writes.map((w) => w.row));
    const next = withRows(maxRow);
    for (const w of writes) {
      const column = columns[w.col];
      if (!column || !isEditable(column) || w.row >= next.length) continue;
      next[w.row]!.cells[column.key] = w.text;
    }
    commitRows(next, noticeText);
  };

  const undo = () => {
    const previous = undoStack.current.pop();
    if (!previous || !onChange) return;
    redoStack.current.push(rowsRef.current.map((r) => ({ ...r, cells: { ...r.cells } })));
    onChange(previous);
  };
  const redo = () => {
    const next = redoStack.current.pop();
    if (!next || !onChange) return;
    undoStack.current.push(rowsRef.current.map((r) => ({ ...r, cells: { ...r.cells } })));
    onChange(next);
  };

  const cellText = (row: number, col: number) => rows[row]?.cells[columns[col]!.key] ?? "";

  const shownText = (row: number, col: number): string => {
    const column = columns[col]!;
    const p = parsed[row];
    if (!p) return "";
    if (column.type === "computed") {
      const value = p.values[column.key];
      if (!value) return "";
      return column.format === "text" ? value : column.format === "number" ? value : formatAccounting(value);
    }
    const text = cellText(row, col);
    if (p.errors[column.key]) return text;
    const value = p.values[column.key];
    return displayCell(column, text, value === undefined || value === null ? { ok: true, value: null } : { ok: true, value });
  };

  // ---- selection ----------------------------------------------------------------
  const select = (focus: CellAddress, extend = false) => {
    const next = { row: clamp(focus.row, 0, rowCount - 1), col: clamp(focus.col, 0, colCount - 1) };
    setSelection((current) => ({ anchor: extend ? current.anchor : next, focus: next }));
    scrollIntoView(next);
    setNotice(null);
  };

  const hasData = (row: number, col: number) => (row < rows.length ? !!shownText(row, col) : false);
  /** Ctrl+Arrow: jump to the edge of the current block of data, like Excel. */
  const jump = (dr: number, dc: number): CellAddress => {
    let { row, col } = active;
    const limitRow = readOnly ? rowCount - 1 : Math.max(rows.length - 1, 0);
    const step = () => {
      row = clamp(row + dr, 0, dr > 0 ? limitRow : rowCount - 1);
      col = clamp(col + dc, 0, colCount - 1);
    };
    const startFilled = hasData(row, col);
    const nextFilled = hasData(clamp(row + dr, 0, rowCount - 1), clamp(col + dc, 0, colCount - 1));
    if (startFilled && nextFilled) {
      while (true) {
        const nr = row + dr, nc = col + dc;
        if (nr < 0 || nc < 0 || nr > limitRow || nc >= colCount || !hasData(nr, nc)) break;
        step();
      }
    } else {
      while (true) {
        const nr = row + dr, nc = col + dc;
        if (nr < 0 || nc < 0 || nr > limitRow || nc >= colCount) break;
        step();
        if (hasData(row, col)) break;
      }
    }
    return { row, col };
  };

  // ---- editing ------------------------------------------------------------------
  const startEditing = (cell: CellAddress, text: string | null, mode: Editing["mode"]) => {
    if (!editable) return;
    const column = columns[cell.col];
    if (!column || !isEditable(column)) {
      setNotice(column?.type === "computed" ? `${column.header} is calculated.` : "This column cannot be edited.");
      return;
    }
    const current = cellText(cell.row, cell.col);
    const initial = text ?? (column.type === "lookup" ? shownText(cell.row, cell.col) : current);
    setEditing({ row: cell.row, col: cell.col, text: initial, mode, highlight: 0 });
    setMenu(null);
  };

  const suggestions = (column: SheetColumn | undefined, text: string): LookupOption[] => {
    if (!column || (column.type !== "lookup" && column.type !== "select")) return [];
    const options: LookupOption[] = column.type === "lookup" ? [...column.options] : column.options.map((o) => ({ id: o.value, label: o.label }));
    const needle = text.trim().toLowerCase();
    if (!needle) return options.slice(0, 8);
    // Codes and names that start with what was typed come first, then words
    // that start with it, then anything that contains it.
    const rank = (o: LookupOption) => {
      const texts = [o.label, ...(o.match ?? [])].map((t) => t.toLowerCase());
      if (texts.some((t) => t.startsWith(needle))) return 0;
      if (texts.some((t) => t.split(/[\s—\-/&,.()]+/).some((w) => w.startsWith(needle)))) return 1;
      if (texts.some((t) => t.includes(needle))) return 2;
      return 3;
    };
    return options
      .map((o, i) => ({ o, r: rank(o), i }))
      .filter((x) => x.r < 3)
      .sort((a, b) => a.r - b.r || a.i - b.i)
      .slice(0, 8)
      .map((x) => x.o);
  };

  // The editor's blur also fires after Escape or Enter has already finished
  // the edit; this ref makes the second call a no-op.
  const editSession = useRef<Editing | null>(null);
  editSession.current = editing;

  const finishEditing = (move: CellAddress | null, pick?: LookupOption) => {
    if (!editing || editSession.current !== editing) return;
    editSession.current = null;
    const column = columns[editing.col]!;
    let text = editing.text;
    if (pick) text = pick.id;
    else if (column.type === "lookup" || column.type === "select") {
      // Typing a code or name that matches exactly stores that entry.
      const options = column.type === "lookup" ? column.options : column.options.map((o) => ({ id: o.value, label: o.label }));
      const exact = matchLookup(text, options);
      if (exact.ok && exact.value) text = exact.value;
      else if (text.trim() && editing.highlight >= 0) {
        const list = suggestions(column, text);
        if (list.length === 1) text = list[0]!.id;
      }
    }
    if (text !== cellText(editing.row, editing.col)) writeCells([{ row: editing.row, col: editing.col, text }]);
    setEditing(null);
    if (move) select(move);
    focusGrid();
  };

  const cancelEditing = () => {
    editSession.current = null;
    setEditing(null);
    focusGrid();
  };

  useEffect(() => {
    if (editing) {
      const input = editorRef.current;
      if (!input) return;
      input.focus();
      const end = input.value.length;
      input.setSelectionRange(end, end);
    }
  }, [editing?.row, editing?.col]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- clipboard ------------------------------------------------------------------
  const selectedTsv = () => {
    const out: string[][] = [];
    for (let r = range.top; r <= Math.min(range.bottom, rowCount - 1); r++) {
      const line: string[] = [];
      for (let c = range.left; c <= range.right; c++) line.push(shownText(r, c));
      out.push(line);
    }
    // Trailing blank rows copied from spare rows are not useful in Excel.
    while (out.length > 1 && out[out.length - 1]!.every((v) => v === "")) out.pop();
    return toTsv(out);
  };

  const clearRange = (noticeText?: string) => {
    const writes: Array<{ row: number; col: number; text: string }> = [];
    for (let r = range.top; r <= Math.min(range.bottom, rows.length - 1); r++)
      for (let c = range.left; c <= range.right; c++) if (isEditable(columns[c]!) && cellText(r, c) !== "") writes.push({ row: r, col: c, text: "" });
    writeCells(writes, noticeText);
  };

  const pasteText = (text: string) => {
    if (!editable) return;
    let grid = parseTsv(text);
    while (grid.length && grid[grid.length - 1]!.every((v) => v === "")) grid.pop();
    if (!grid.length) return;
    const writes: Array<{ row: number; col: number; text: string }> = [];
    const singleValue = grid.length === 1 && grid[0]!.length === 1;
    const multiCell = range.bottom > range.top || range.right > range.left;
    if (singleValue && multiCell) {
      // One value into a selection fills every editable cell, like Excel.
      for (let r = range.top; r <= range.bottom; r++)
        for (let c = range.left; c <= range.right; c++) if (isEditable(columns[c]!)) writes.push({ row: r, col: c, text: grid[0]![0]! });
      writeCells(writes, `Filled ${writes.length} cells.`);
      return;
    }
    // Pasted columns land on editable columns from the active one rightwards;
    // calculated columns are skipped so a sheet copied from Excel lines up.
    const targets: number[] = [];
    for (let c = range.left; c < colCount; c++) if (isEditable(columns[c]!)) targets.push(c);
    const room = maxRows - range.top;
    const usable = grid.slice(0, room);
    usable.forEach((line, r) => line.forEach((value, i) => {
      const col = targets[i];
      if (col !== undefined) writes.push({ row: range.top + r, col, text: value.trim() });
    }));
    const dropped = grid.length - usable.length;
    const extraColumns = Math.max(0, Math.max(...grid.map((l) => l.length)) - targets.length);
    const parts = [`Pasted ${usable.length} row${usable.length === 1 ? "" : "s"}.`];
    if (dropped) parts.push(`${dropped} rows did not fit (limit ${maxRows}).`);
    if (extraColumns) parts.push(`${extraColumns} extra column${extraColumns === 1 ? " was" : "s were"} ignored.`);
    writeCells(writes, parts.join(" "));
    const width = Math.min(Math.max(...usable.map((l) => l.length)), targets.length);
    if (width > 0)
      setSelection({ anchor: { row: range.top, col: targets[0]! }, focus: { row: range.top + usable.length - 1, col: targets[width - 1]! } });
  };

  useEffect(() => {
    const within = () => !!rootRef.current && rootRef.current.contains(document.activeElement) && document.activeElement !== editorRef.current;
    const onCopy = (event: ClipboardEvent) => {
      if (!within()) return;
      event.preventDefault();
      event.clipboardData?.setData("text/plain", selectedTsv());
      setNotice("Copied.");
    };
    const onCut = (event: ClipboardEvent) => {
      if (!within()) return;
      event.preventDefault();
      event.clipboardData?.setData("text/plain", selectedTsv());
      if (editable) clearRange("Cut.");
    };
    const onPaste = (event: ClipboardEvent) => {
      if (!within()) return;
      event.preventDefault();
      pasteText(event.clipboardData?.getData("text/plain") ?? "");
    };
    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCut);
    document.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCut);
      document.removeEventListener("paste", onPaste);
    };
  });

  // ---- fill, insert, delete -------------------------------------------------------------
  const fill = (direction: "down" | "right") => {
    const writes: Array<{ row: number; col: number; text: string }> = [];
    if (direction === "down") {
      const sourceRow = range.bottom > range.top ? range.top : range.top - 1;
      if (sourceRow < 0) return;
      for (let r = sourceRow + 1; r <= range.bottom; r++)
        for (let c = range.left; c <= range.right; c++) if (isEditable(columns[c]!)) writes.push({ row: r, col: c, text: cellText(sourceRow, c) });
    } else {
      const sourceCol = range.right > range.left ? range.left : range.left - 1;
      if (sourceCol < 0) return;
      for (let r = range.top; r <= range.bottom; r++)
        for (let c = sourceCol + 1; c <= range.right; c++) if (isEditable(columns[c]!)) writes.push({ row: r, col: c, text: cellText(r, sourceCol) });
    }
    writeCells(writes);
  };

  const insertRows = (where: "above" | "below") => {
    if (!editable) return;
    const count = range.bottom - range.top + 1;
    const at = where === "above" ? range.top : range.bottom + 1;
    const next = withRows(Math.max(at - 1, 0));
    next.splice(Math.min(at, next.length), 0, ...Array.from({ length: count }, blankRow));
    commitRows(next.slice(0, maxRows), `Inserted ${count} row${count === 1 ? "" : "s"}.`);
    setMenu(null);
  };

  const deleteRows = () => {
    if (!editable) return;
    const next = rowsRef.current.filter((_, i) => i < range.top || i > range.bottom);
    const count = Math.min(range.bottom, rows.length - 1) - range.top + 1;
    if (count <= 0) return;
    commitRows(next, `Deleted ${count} row${count === 1 ? "" : "s"}.`);
    select({ row: range.top, col: active.col });
    setMenu(null);
  };

  // ---- keyboard ---------------------------------------------------------------------------
  const pageRows = Math.max(1, Math.floor((scroll.height - HEADER_HEIGHT) / ROW_HEIGHT) - 1);

  const onGridKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (editing) return;
    const ctrl = event.ctrlKey || event.metaKey;
    const key = event.key;
    const move = (dr: number, dc: number) => {
      event.preventDefault();
      if (ctrl) select(jump(dr, dc), event.shiftKey);
      else select({ row: active.row + dr, col: active.col + dc }, event.shiftKey);
    };
    switch (key) {
      case "ArrowDown": return move(1, 0);
      case "ArrowUp": return move(-1, 0);
      case "ArrowRight": return move(0, 1);
      case "ArrowLeft": return move(0, -1);
      case "Tab":
        event.preventDefault();
        return select({ row: active.row, col: active.col + (event.shiftKey ? -1 : 1) });
      case "Enter":
        event.preventDefault();
        if (readOnly && onOpenRow && rows[active.row]) return onOpenRow(rows[active.row]!, active.row);
        return select({ row: active.row + (event.shiftKey ? -1 : 1), col: active.col });
      case "PageDown":
        event.preventDefault();
        return select({ row: active.row + pageRows, col: active.col }, event.shiftKey);
      case "PageUp":
        event.preventDefault();
        return select({ row: active.row - pageRows, col: active.col }, event.shiftKey);
      case "Home":
        event.preventDefault();
        return select(ctrl ? { row: 0, col: 0 } : { row: active.row, col: 0 }, event.shiftKey);
      case "End":
        event.preventDefault();
        return select(ctrl ? { row: Math.max(rows.length - 1, 0), col: colCount - 1 } : { row: active.row, col: colCount - 1 }, event.shiftKey);
      case "F2":
        event.preventDefault();
        return startEditing(active, null, "edit");
      case "Delete":
      case "Backspace":
        event.preventDefault();
        return clearRange();
      case "Escape":
        setMenu(null);
        return;
    }
    if (ctrl) {
      const lower = key.toLowerCase();
      if (lower === "a") {
        event.preventDefault();
        setSelection({ anchor: { row: 0, col: 0 }, focus: { row: Math.max(rows.length - 1, 0), col: colCount - 1 } });
      } else if (lower === "z" && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if (lower === "y" || (lower === "z" && event.shiftKey)) {
        event.preventDefault();
        redo();
      } else if (lower === "d") {
        event.preventDefault();
        fill("down");
      } else if (lower === "r") {
        event.preventDefault();
        fill("right");
      } else if (key === "+" || key === "=") {
        event.preventDefault();
        insertRows("above");
      } else if (key === "-") {
        event.preventDefault();
        deleteRows();
      }
      return;
    }
    if (key.length === 1 && !event.altKey) {
      event.preventDefault();
      startEditing(active, key, "enter");
    }
  };

  const onEditorKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (!editing) return;
    const column = columns[editing.col];
    const list = suggestions(column, editing.text);
    const listOpen = list.length > 0 && (column?.type === "lookup" || column?.type === "select");
    const pick = listOpen ? list[clamp(editing.highlight, 0, list.length - 1)] : undefined;
    switch (event.key) {
      case "Enter":
        event.preventDefault();
        return finishEditing({ row: editing.row + (event.shiftKey ? -1 : 1), col: editing.col }, editing.text.trim() ? pick : undefined);
      case "Tab":
        event.preventDefault();
        return finishEditing({ row: editing.row, col: editing.col + (event.shiftKey ? -1 : 1) }, editing.text.trim() ? pick : undefined);
      case "Escape":
        event.preventDefault();
        return cancelEditing();
      case "ArrowDown":
      case "ArrowUp":
        if (listOpen) {
          event.preventDefault();
          const delta = event.key === "ArrowDown" ? 1 : -1;
          return setEditing({ ...editing, highlight: clamp(editing.highlight + delta, 0, list.length - 1) });
        }
        if (editing.mode === "enter") {
          event.preventDefault();
          return finishEditing({ row: editing.row + (event.key === "ArrowDown" ? 1 : -1), col: editing.col });
        }
        return;
      case "ArrowLeft":
      case "ArrowRight":
        if (editing.mode === "enter") {
          event.preventDefault();
          return finishEditing({ row: editing.row, col: editing.col + (event.key === "ArrowRight" ? 1 : -1) });
        }
        return;
    }
  };

  // ---- mouse ------------------------------------------------------------------------------
  const cellFromEvent = (event: ReactMouseEvent): CellAddress | null => {
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-cell]");
    if (!target) return null;
    return { row: Number(target.dataset.row), col: Number(target.dataset.col) };
  };

  const onCellMouseDown = (event: ReactMouseEvent) => {
    if (event.button !== 0) return;
    const cell = cellFromEvent(event);
    if (!cell) return;
    if (editing && (editing.row !== cell.row || editing.col !== cell.col)) finishEditing(null);
    event.preventDefault();
    select(cell, event.shiftKey);
    dragging.current = true;
    focusGrid();
  };
  const onCellMouseEnter = (event: ReactMouseEvent) => {
    if (!dragging.current) return;
    const cell = cellFromEvent(event);
    if (cell) setSelection((current) => ({ anchor: current.anchor, focus: cell }));
  };
  useEffect(() => {
    const up = () => (dragging.current = false);
    window.addEventListener("mouseup", up);
    return () => window.removeEventListener("mouseup", up);
  }, []);

  const onCellDoubleClick = (event: ReactMouseEvent) => {
    const cell = cellFromEvent(event);
    if (!cell) return;
    if (readOnly || !editable) {
      if (onOpenRow && rows[cell.row]) onOpenRow(rows[cell.row]!, cell.row);
      return;
    }
    startEditing(cell, null, "edit");
  };

  const selectColumn = (col: number, extend: boolean) => {
    const last = Math.max(rows.length - 1, 0);
    setSelection((current) => ({ anchor: extend ? { row: 0, col: current.anchor.col } : { row: 0, col }, focus: { row: last, col } }));
    focusGrid();
  };
  const selectRow = (row: number, extend: boolean) => {
    setSelection((current) => ({ anchor: extend ? { row: current.anchor.row, col: 0 } : { row, col: 0 }, focus: { row, col: colCount - 1 } }));
    focusGrid();
  };

  const startResize = (col: number, event: ReactMouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const start = widths[col]!;
    const onMove = (e: MouseEvent) => setWidths((current) => current.map((w, i) => (i === col ? Math.max(48, start + e.clientX - startX) : w)));
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // ---- status bar -----------------------------------------------------------------------
  const stats = useMemo(() => {
    let count = 0;
    const numbers: string[] = [];
    const cellsInRange = (range.bottom - range.top + 1) * (range.right - range.left + 1);
    if (cellsInRange > 200000) return null;
    for (let r = range.top; r <= Math.min(range.bottom, rows.length - 1); r++) {
      const p = parsed[r]!;
      for (let c = range.left; c <= range.right; c++) {
        const column = columns[c]!;
        const value = p.values[column.key];
        const text = column.type === "computed" ? value : rows[r]!.cells[column.key];
        if (text) count += 1;
        if (isNumeric(column) && value && !p.errors[column.key]) numbers.push(value);
      }
    }
    if (numbers.length === 0) return { count, numeric: 0, sum: null, average: null };
    const sum = sumValues(numbers, 4);
    const units = BigInt(sum.replace(".", "").replace("-", "")) * (sum.startsWith("-") ? -1n : 1n);
    const n = BigInt(numbers.length);
    const avgUnits = (units * 2n + (units >= 0n ? n : -n)) / (2n * n);
    const abs = avgUnits < 0n ? -avgUnits : avgUnits;
    const average = `${avgUnits < 0n ? "-" : ""}${abs / 10000n}.${(abs % 10000n).toString().padStart(4, "0")}`;
    return { count, numeric: numbers.length, sum, average };
  }, [range.top, range.bottom, range.left, range.right, parsed, rows, columns]);

  const errorCount = useMemo(() => {
    let n = 0;
    parsed.forEach((p, i) => {
      n += Object.keys(p.errors).length;
      const external = cellErrors?.[rows[i]!.id];
      if (external) n += Object.keys(external).filter((k) => !p.errors[k]).length;
    });
    return n;
  }, [parsed, cellErrors, rows]);

  const totals = useMemo(
    () => columns.map((column) => (column.total && isNumeric(column) ? sumValues(parsed.filter((p) => !p.blank).map((p) => (p.errors[column.key] ? null : p.values[column.key] ?? null))) : null)),
    [columns, parsed],
  );
  const showTotals = totals.some((t) => t !== null);

  // ---- render ------------------------------------------------------------------------------
  const activeColumn = columns[active.col];
  const activeError = activeColumn ? (parsed[active.row]?.errors[activeColumn.key] ?? cellErrors?.[rows[active.row]?.id ?? ""]?.[activeColumn.key]) : undefined;
  const barText = editing && editing.row === active.row && editing.col === active.col ? editing.text : activeColumn ? (activeColumn.type === "computed" ? shownText(active.row, active.col) : active.row < rows.length ? (activeColumn.type === "lookup" || activeColumn.type === "select" ? shownText(active.row, active.col) : cellText(active.row, active.col)) : "") : "";
  const editorList = editing ? suggestions(columns[editing.col], editing.text) : [];

  const renderCell = (rowIndex: number, col: number) => {
    const column = columns[col]!;
    const row = rows[rowIndex];
    const p = parsed[rowIndex];
    const error = p?.errors[column.key] ?? (row ? cellErrors?.[row.id]?.[column.key] : undefined);
    const inRange = rowIndex >= range.top && rowIndex <= range.bottom && col >= range.left && col <= range.right;
    const isActive = rowIndex === active.row && col === active.col;
    const isEditing = editing && editing.row === rowIndex && editing.col === col;
    const classes = [
      "sheet__cell",
      isNumeric(column) ? "sheet__cell--num" : "",
      column.type === "computed" || column.readOnly || readOnly ? "sheet__cell--readonly" : "",
      inRange ? "sheet__cell--selected" : "",
      isActive ? "sheet__cell--active" : "",
      error ? "sheet__cell--error" : "",
    ].filter(Boolean).join(" ");
    return (
      <div
        key={col}
        role="gridcell"
        className={classes}
        style={{ left: offsets[col], width: widths[col] }}
        data-cell=""
        data-row={rowIndex}
        data-col={col}
        aria-selected={inRange}
        aria-label={`${column.header} ${rowIndex + 1}`}
        aria-invalid={error ? true : undefined}
        title={error}
      >
        {isEditing ? (
          <>
            <input
              ref={editorRef}
              className="sheet__editor"
              aria-label={`Edit ${column.header} ${rowIndex + 1}`}
              value={editing.text}
              onChange={(e) => setEditing({ ...editing, text: e.target.value, highlight: 0 })}
              onKeyDown={onEditorKeyDown}
              onBlur={() => finishEditing(null)}
            />
            {editorList.length ? (
              <ul className="sheet__suggest" role="listbox" aria-label={`${column.header} choices`}>
                {editorList.map((option, i) => (
                  <li
                    key={option.id}
                    role="option"
                    aria-selected={i === editing.highlight}
                    className={i === editing.highlight ? "sheet__suggest-item sheet__suggest-item--active" : "sheet__suggest-item"}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      finishEditing({ row: editing.row + 1, col: editing.col }, option);
                    }}
                  >
                    {option.label}
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : (
          <span className="sheet__text">{shownText(rowIndex, col)}</span>
        )}
      </div>
    );
  };

  const visibleRows: ReactNode[] = [];
  for (let r = first; r <= last && r < rowCount; r++) {
    const row = rows[r];
    const rowError = row ? rowErrors?.[row.id] : undefined;
    const rowSelected = r >= range.top && r <= range.bottom;
    visibleRows.push(
      <div key={row?.id ?? `spare-${r}`} role="row" aria-rowindex={r + 2} className="sheet__row" style={{ top: HEADER_HEIGHT + r * ROW_HEIGHT, width: totalWidth }}>
        <div
          role="rowheader"
          className={`sheet__rownum${rowSelected ? " sheet__rownum--selected" : ""}${rowError ? " sheet__rownum--error" : ""}`}
          title={rowError}
          onMouseDown={(e) => {
            e.preventDefault();
            selectRow(r, e.shiftKey);
          }}
        >
          {r + 1}
        </div>
        {columns.map((_, c) => renderCell(r, c))}
      </div>,
    );
  }

  return (
    <div
      ref={rootRef}
      className={["sheet", readOnly ? "sheet--readonly" : "", className].filter(Boolean).join(" ")}
      style={{ height }}
      role="grid"
      aria-label={label}
      aria-rowcount={rowCount + 1}
      aria-colcount={colCount + 1}
      aria-multiselectable="true"
      tabIndex={0}
      onKeyDown={onGridKeyDown}
      onContextMenu={(e) => {
        const cell = cellFromEvent(e);
        if (!cell) return;
        e.preventDefault();
        if (!(cell.row >= range.top && cell.row <= range.bottom && cell.col >= range.left && cell.col <= range.right)) select(cell);
        const box = rootRef.current!.getBoundingClientRect();
        setMenu({ x: e.clientX - box.left, y: e.clientY - box.top });
      }}
    >
      <div className="sheet__formula">
        <span className="sheet__namebox" aria-label="Active cell">{`${columnLetter(active.col)}${active.row + 1}`}</span>
        <span className="sheet__formula-label">{activeColumn?.header ?? ""}</span>
        <input
          className="sheet__formula-input"
          aria-label="Cell value"
          value={barText}
          readOnly={!editable || !activeColumn || !isEditable(activeColumn)}
          onFocus={() => {
            if (editable && activeColumn && isEditable(activeColumn) && !editing) startEditing(active, null, "edit");
          }}
          onChange={(e) => editing && setEditing({ ...editing, text: e.target.value })}
          tabIndex={-1}
        />
        {activeError ? <span className="sheet__formula-error" role="status">{activeError}</span> : null}
      </div>
      <div
        ref={scrollRef}
        className="sheet__scroll"
        onScroll={(e) => setScroll({ top: e.currentTarget.scrollTop, left: e.currentTarget.scrollLeft, height: e.currentTarget.clientHeight || 400 })}
        onMouseDown={onCellMouseDown}
        onMouseOver={onCellMouseEnter}
        onDoubleClick={onCellDoubleClick}
      >
        <div className="sheet__canvas" style={{ height: HEADER_HEIGHT + rowCount * ROW_HEIGHT, width: totalWidth }}>
          <div role="row" aria-rowindex={1} className="sheet__header" style={{ width: totalWidth }}>
            <div
              className="sheet__corner"
              aria-label="Select all"
              onMouseDown={(e) => {
                e.preventDefault();
                setSelection({ anchor: { row: 0, col: 0 }, focus: { row: Math.max(rows.length - 1, 0), col: colCount - 1 } });
                focusGrid();
              }}
            />
            {columns.map((column, c) => {
              const selectedCol = c >= range.left && c <= range.right;
              return (
                <div
                  key={column.key}
                  role="columnheader"
                  className={`sheet__colhead${selectedCol ? " sheet__colhead--selected" : ""}${isNumeric(column) ? " sheet__colhead--num" : ""}`}
                  style={{ left: offsets[c], width: widths[c] }}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectColumn(c, e.shiftKey);
                  }}
                >
                  <span className="sheet__letter">{columnLetter(c)}</span>
                  <span className="sheet__colname">
                    {column.header}
                    {column.required && !readOnly ? <span className="sheet__required" aria-hidden="true">*</span> : null}
                  </span>
                  <span className="sheet__resize" aria-hidden="true" onMouseDown={(e) => startResize(c, e)} />
                </div>
              );
            })}
          </div>
          {visibleRows}
        </div>
      </div>
      {showTotals ? (
        <div className="sheet__totals-wrap" role="rowgroup" aria-label="Totals">
          <div role="row" className="sheet__totals" style={{ width: totalWidth, transform: `translateX(${-scroll.left}px)` }}>
            {columns.map((column, c) => (
              <div
                key={column.key}
                role="cell"
                className={`sheet__cell sheet__cell--total${isNumeric(column) ? " sheet__cell--num" : ""}`}
                style={{ left: offsets[c], width: widths[c] }}
                aria-label={totals[c] !== null ? `Total ${column.header}` : undefined}
              >
                {totals[c] !== null ? formatAccounting(totals[c]!) : ""}
              </div>
            ))}
          </div>
          <div className="sheet__rownum sheet__rownum--total" aria-hidden="true">Total</div>
        </div>
      ) : null}
      <div className="sheet__status" role="status" aria-live="polite">
        <span className="sheet__status-note">{notice ?? `${rows.filter((_, i) => !parsed[i]!.blank).length} rows`}</span>
        {errorCount ? <span className="sheet__status-errors">{errorCount} {errorCount === 1 ? "cell needs" : "cells need"} attention</span> : null}
        {status}
        <span className="sheet__status-stats">
          {stats && stats.count > 1 ? <span>Count: {stats.count}</span> : null}
          {stats?.sum !== null && stats && stats.numeric > 1 ? (
            <>
              <span>Average: {formatAccounting(stats.average!)}</span>
              <span>Sum: {formatAccounting(stats.sum)}</span>
            </>
          ) : null}
        </span>
      </div>
      {menu && editable ? (
        <div className="sheet__menu" role="menu" style={{ left: menu.x, top: menu.y }} onMouseDown={(e) => e.preventDefault()}>
          <button role="menuitem" type="button" onClick={() => { document.execCommand("copy"); setMenu(null); }}>Copy<kbd>Ctrl+C</kbd></button>
          <button role="menuitem" type="button" onClick={() => { document.execCommand("cut"); setMenu(null); }}>Cut<kbd>Ctrl+X</kbd></button>
          <button
            role="menuitem"
            type="button"
            onClick={() => {
              setMenu(null);
              void navigator.clipboard?.readText?.().then(pasteText).catch(() => setNotice("Use Ctrl+V to paste."));
            }}
          >
            Paste<kbd>Ctrl+V</kbd>
          </button>
          <hr />
          <button role="menuitem" type="button" onClick={() => insertRows("above")}>Insert row above</button>
          <button role="menuitem" type="button" onClick={() => insertRows("below")}>Insert row below</button>
          <button role="menuitem" type="button" onClick={deleteRows}>Delete rows<kbd>Ctrl+-</kbd></button>
          <button role="menuitem" type="button" onClick={() => { clearRange(); setMenu(null); }}>Clear contents<kbd>Del</kbd></button>
          <hr />
          <button role="menuitem" type="button" onClick={() => { fill("down"); setMenu(null); }}>Fill down<kbd>Ctrl+D</kbd></button>
        </div>
      ) : null}
    </div>
  );
}
