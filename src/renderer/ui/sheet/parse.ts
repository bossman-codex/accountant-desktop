import { formatDecimal, roundDecimal } from "../decimal";
import type { DateOrder, LookupOption, ParseResult, SheetColumn, SheetRow } from "./types";

// Text in, exact values out. The rules follow what accountants paste from
// Excel: grouped thousands, currency signs, bracketed negatives, day-first
// dates. Values only: anything starting with "=" is refused.

const FORMULA = "Enter a value. Formulas are not used in this sheet.";
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export function columnLetter(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/** Excel-style money/number text to canonical decimal text. */
export function parseAmount(input: string, options: { scale?: number; allowNegative?: boolean } = {}): ParseResult {
  const scale = options.scale ?? 2;
  let text = input.trim();
  if (text === "") return { ok: true, value: null };
  if (text.startsWith("=")) return { ok: false, error: FORMULA };
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1).trim();
  }
  // Currency markers people paste: ₦, NGN, N (before digits), $, and spaces.
  text = text.replace(/^(₦|NGN|N(?=[\d.,\s])|\$|USD|£|€)\s*/i, "").replace(/\s*(₦|NGN)$/i, "");
  if (text.startsWith("-")) {
    negative = !negative;
    text = text.slice(1).trim();
  } else if (text.endsWith("-")) {
    negative = !negative;
    text = text.slice(0, -1).trim();
  }
  text = text.replace(/[\s ]/g, "");
  if (!/^(\d{1,3}(,\d{3})+|\d+)?(\.\d*)?$/.test(text) || text === "" || text === ".")
    return { ok: false, error: "Enter a number, for example 1,250.00." };
  const [whole = "0", fraction = ""] = text.replace(/,/g, "").split(".");
  if (fraction.length > scale)
    return { ok: false, error: scale === 0 ? "Enter a whole number." : `Use at most ${scale} decimal places.` };
  const integer = whole.replace(/^0+(?=\d)/, "") || "0";
  if (integer.length > 16) return { ok: false, error: "The number is too large." };
  const zero = /^0*$/.test(integer) && /^0*$/.test(fraction);
  if (negative && !zero && !options.allowNegative) return { ok: false, error: "Enter an amount that is not negative." };
  const canonical = `${negative && !zero ? "-" : ""}${integer}${scale ? `.${fraction.padEnd(scale, "0")}` : ""}`;
  return { ok: true, value: canonical };
}

const pad = (n: number) => String(n).padStart(2, "0");
const validDate = (y: number, m: number, d: number) => {
  if (y < 1900 || y > 2999 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(y, m, 0).getDate();
};

/** Dates as people type or paste them. Day-first unless told otherwise. */
export function parseDate(input: string, order: DateOrder = "dmy"): ParseResult {
  const text = input.trim();
  if (text === "") return { ok: true, value: null };
  if (text.startsWith("=")) return { ok: false, error: FORMULA };
  let y = 0, m = 0, d = 0;
  let match: RegExpExecArray | null;
  if ((match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text))) {
    [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else if ((match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(text))) {
    const a = Number(match[1]), b = Number(match[2]);
    y = Number(match[3]);
    if (y < 100) y += 2000;
    [d, m] = order === "dmy" ? [a, b] : [b, a];
  } else if ((match = /^(\d{1,2})[\s-]([a-z]{3,9})[\s,-]+(\d{4})$/i.exec(text))) {
    d = Number(match[1]);
    m = MONTHS.indexOf(match[2]!.slice(0, 3).toLowerCase()) + 1;
    y = Number(match[3]);
  } else if ((match = /^([a-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/i.exec(text))) {
    m = MONTHS.indexOf(match[1]!.slice(0, 3).toLowerCase()) + 1;
    d = Number(match[2]);
    y = Number(match[3]);
  } else {
    return { ok: false, error: order === "dmy" ? "Enter a date like 15/09/2026." : "Enter a date like 09/15/2026." };
  }
  if (!validDate(y, m, d)) return { ok: false, error: "That date does not exist." };
  return { ok: true, value: `${y}-${pad(m)}-${pad(d)}` };
}

const norm = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

/** Matches an id, the visible label, or any extra match text (codes, names). */
export function matchLookup(input: string, options: readonly LookupOption[]): ParseResult {
  const text = input.trim();
  if (text === "") return { ok: true, value: null };
  const byId = options.find((o) => o.id === text);
  if (byId) return { ok: true, value: byId.id };
  const needle = norm(text);
  const exact = options.filter((o) => norm(o.label) === needle || (o.match ?? []).some((m) => norm(m) === needle));
  if (exact.length === 1) return { ok: true, value: exact[0]!.id };
  if (exact.length > 1) return { ok: false, error: `"${text}" matches more than one entry. Use the code.` };
  return { ok: false, error: `"${text}" was not found.` };
}

export function parseCell(column: SheetColumn, text: string, order: DateOrder = "dmy"): ParseResult {
  if (column.type === "computed") return { ok: true, value: null };
  const trimmed = text.trim();
  if (trimmed === "") return column.required ? { ok: false, error: "Required." } : { ok: true, value: null };
  switch (column.type) {
    case "text":
      if (trimmed.startsWith("=")) return { ok: false, error: FORMULA };
      if (column.maxLength && trimmed.length > column.maxLength) return { ok: false, error: `Use at most ${column.maxLength} characters.` };
      return { ok: true, value: trimmed };
    case "money":
      return parseAmount(trimmed, { scale: column.scale ?? 2, allowNegative: column.allowNegative });
    case "number":
      return parseAmount(trimmed, { scale: column.scale ?? 6, allowNegative: column.allowNegative });
    case "date":
      return parseDate(trimmed, order);
    case "lookup":
      return matchLookup(trimmed, column.options);
    case "select": {
      const found = column.options.find((o) => o.value === trimmed || norm(o.label) === norm(trimmed));
      return found ? { ok: true, value: found.value } : { ok: false, error: `Choose one of: ${column.options.map((o) => o.label).join(", ")}.` };
    }
  }
}

/** What a cell shows: lookups show their label, amounts are grouped. */
export function displayCell(column: SheetColumn, text: string, parsed: ParseResult): string {
  if (!parsed.ok || parsed.value === null) return text;
  switch (column.type) {
    case "lookup":
      return column.options.find((o) => o.id === parsed.value)?.label ?? text;
    case "select":
      return column.options.find((o) => o.value === parsed.value)?.label ?? text;
    case "money":
      return formatAccounting(parsed.value, column.scale ?? 2);
    case "number":
      return formatDecimal(parsed.value.replace(/\.?0+$/, "") || "0", { grouping: true });
    case "date": {
      const [y, m, d] = parsed.value.split("-");
      return `${d}/${m}/${y}`;
    }
    default:
      return parsed.value;
  }
}

export function formatAccounting(value: string, scale = 2): string {
  if (value === "") return "";
  const negative = value.startsWith("-");
  const body = formatDecimal(negative ? value.slice(1) : value, { scale, grouping: true });
  return negative ? `(${body})` : body;
}

export interface ParsedRow {
  values: Record<string, string | null>;
  errors: Record<string, string>;
  blank: boolean;
}

/** Parses every editable cell, then fills computed columns from the parsed values. */
export function parseRow(columns: readonly SheetColumn[], row: SheetRow, order: DateOrder = "dmy"): ParsedRow {
  const values: Record<string, string | null> = {};
  const errors: Record<string, string> = {};
  const blank = columns.every((c) => c.type === "computed" || !(row.cells[c.key] ?? "").trim());
  for (const column of columns) {
    if (column.type === "computed") continue;
    const text = row.cells[column.key] ?? "";
    // A completely empty row is not "missing" anything yet.
    const result = blank && !text.trim() ? ({ ok: true, value: null } as ParseResult) : parseCell(column, text, order);
    if (result.ok) values[column.key] = result.value;
    else {
      values[column.key] = null;
      errors[column.key] = result.error;
    }
  }
  for (const column of columns)
    if (column.type === "computed") values[column.key] = blank ? null : column.compute(values) || null;
  return { values, errors, blank };
}

/** Exact decimal sum of the given decimal texts. */
export function sumValues(values: readonly (string | null | undefined)[], scale = 2): string {
  let total = 0n;
  const factor = 10n ** BigInt(scale);
  for (const value of values) {
    if (!value) continue;
    const rounded = roundDecimal(value, scale);
    const negative = rounded.startsWith("-");
    const [w = "0", f = ""] = (negative ? rounded.slice(1) : rounded).split(".");
    const units = BigInt(w) * factor + BigInt((f || "").padEnd(scale, "0") || "0");
    total += negative ? -units : units;
  }
  const negative = total < 0n;
  const abs = negative ? -total : total;
  const whole = abs / factor;
  const frac = (abs % factor).toString().padStart(scale, "0");
  return `${negative ? "-" : ""}${whole}${scale ? `.${frac}` : ""}`;
}

// ---- Clipboard: tab-separated text as Excel and Google Sheets produce it ----

/** Parses TSV including quoted cells that contain tabs, newlines or quotes. */
export function parseTsv(input: string): string[][] {
  const text = input.replace(/\r\n?/g, "\n");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === "\t") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function toTsv(grid: readonly (readonly string[])[]): string {
  return grid
    .map((row) => row.map((cell) => (/[\t\n"]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)).join("\t"))
    .join("\n");
}
