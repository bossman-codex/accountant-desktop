import { dialog } from "electron";
import * as ExcelJS from "exceljs";
import { basename, extname, isAbsolute } from "node:path";
import { readFile, stat, writeFile } from "node:fs/promises";
import type { Result } from "../shared/ipc.types";
import {
  PRODUCT_SERVICE_IMPORT_COLUMNS,
  PRODUCT_SERVICE_IMPORT_EXAMPLES,
  type ParsedProductServiceImport,
} from "../shared/product-service.types";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 500;
const MAX_COLUMNS = 50;

function failure(code: string, message: string): Result<never> {
  return {
    ok: false,
    error: {
      code,
      message,
      status: null,
      kind: "validation",
      isNetworkError: false,
    },
  };
}

function csvRows(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]!;
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
      continue;
    }
    if (char === '"' && cell.length === 0) quoted = true;
    else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (quoted) throw new Error("UNCLOSED_QUOTE");
  if (cell.length || row.length) {
    row.push(cell.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows;
}

function formulaLike(value: string) {
  return /^[=+\-@]/.test(value.trimStart());
}

function asCellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean")
    return String(value);
  if (value instanceof Date) return value.toISOString();
  if ("formula" in value || "sharedFormula" in value)
    throw new Error("FORMULA_CELL");
  if ("richText" in value)
    return value.richText.map((part) => part.text).join("");
  if ("text" in value && typeof value.text === "string") return value.text;
  if ("error" in value) throw new Error("ERROR_CELL");
  throw new Error("UNSUPPORTED_CELL");
}

function toImport(
  fileName: string,
  matrix: string[][],
): ParsedProductServiceImport {
  while (
    matrix.length &&
    matrix[matrix.length - 1]?.every((cell) => cell.trim() === "")
  )
    matrix.pop();
  if (!matrix.length) throw new Error("EMPTY_FILE");
  const rawHeaders = matrix[0] ?? [];
  if (!rawHeaders.length || rawHeaders.length > MAX_COLUMNS)
    throw new Error("COLUMN_LIMIT");
  const headers = rawHeaders.map((header) => header.trim());
  if (headers.some((header) => !header)) throw new Error("EMPTY_HEADER");
  const normalized = headers.map((header) => header.toLowerCase());
  if (new Set(normalized).size !== normalized.length)
    throw new Error("DUPLICATE_HEADER");
  const dataRows = matrix
    .slice(1)
    .filter((row) => row.some((cell) => cell.trim() !== ""));
  if (!dataRows.length) throw new Error("NO_DATA_ROWS");
  if (dataRows.length > MAX_ROWS) throw new Error("ROW_LIMIT");
  const rows = dataRows.map((values) => {
    const row: Record<string, string> = {};
    headers.forEach((header, index) => {
      const value = values[index] ?? "";
      if (formulaLike(value)) throw new Error("FORMULA_CELL");
      row[header] = value;
    });
    return row;
  });
  return { fileName, headers, rows };
}

async function readXlsx(buffer: Buffer, fileName: string) {
  const workbook = new ExcelJS.Workbook();
  // ExcelJS's declaration uses its browser-safe Buffer alias. Copying to a
  // plain ArrayBuffer keeps the boundary explicit and avoids sharing mutable
  // Node Buffer storage with the workbook parser.
  await workbook.xlsx.load(Uint8Array.from(buffer).buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error("EMPTY_FILE");
  if (
    sheet.actualRowCount > MAX_ROWS + 1 ||
    sheet.actualColumnCount > MAX_COLUMNS
  )
    throw new Error(
      sheet.actualRowCount > MAX_ROWS + 1 ? "ROW_LIMIT" : "COLUMN_LIMIT",
    );
  const matrix: string[][] = [];
  sheet.eachRow({ includeEmpty: true }, (row) => {
    const values: string[] = [];
    for (let column = 1; column <= sheet.actualColumnCount; column += 1)
      values.push(asCellText(row.getCell(column).value));
    matrix.push(values);
  });
  return toImport(fileName, matrix);
}

/** Pure parsing boundary used by the file chooser and automated security tests. */
export async function parseProductServiceImportContents(
  extension: ".csv" | ".xlsx",
  buffer: Buffer,
  fileName: string,
) {
  if (extension === ".xlsx" && (buffer[0] !== 0x50 || buffer[1] !== 0x4b))
    throw new Error("INVALID_XLSX");
  if (extension === ".csv" && buffer.includes(0))
    throw new Error("INVALID_CSV");
  return extension === ".xlsx"
    ? readXlsx(buffer, fileName)
    : toImport(
        fileName,
        csvRows(buffer.toString("utf8").replace(/^\uFEFF/, "")),
      );
}

function safeMessage(code: string) {
  switch (code) {
    case "FORMULA_CELL":
      return "Formula cells are not accepted. Replace formulas with their plain text or numeric values.";
    case "ROW_LIMIT":
      return `Import files may contain no more than ${MAX_ROWS} data rows.`;
    case "COLUMN_LIMIT":
      return `Import files may contain no more than ${MAX_COLUMNS} columns.`;
    case "EMPTY_HEADER":
      return "Every import column must have a header.";
    case "DUPLICATE_HEADER":
      return "Import column headers must be unique.";
    case "NO_DATA_ROWS":
      return "The import file has headers but no data rows.";
    case "EMPTY_FILE":
      return "The selected import file is empty.";
    case "UNCLOSED_QUOTE":
      return "The CSV file contains an unclosed quoted value.";
    case "ERROR_CELL":
      return "Spreadsheet error cells are not accepted.";
    default:
      return "The selected file could not be read as a Products & Services import.";
  }
}

export async function chooseProductServiceImportFile(): Promise<
  Result<ParsedProductServiceImport | null>
> {
  try {
    const testPath = !process.env.DESKTOP_PRODUCT_IMPORT_FILE
      ? null
      : process.env.DESKTOP_PRODUCT_IMPORT_FILE;
    const selected =
      testPath && isAbsolute(testPath)
        ? testPath
        : (
            await dialog.showOpenDialog({
              title: "Import Products & Services",
              properties: ["openFile"],
              filters: [
                { name: "CSV or Excel workbook", extensions: ["csv", "xlsx"] },
              ],
            })
          ).filePaths[0];
    if (!selected) return { ok: true, data: null };
    const extension = extname(selected).toLowerCase();
    if (extension !== ".csv" && extension !== ".xlsx")
      return failure("IMPORT_FILE_TYPE", "Choose a CSV or XLSX file.");
    const info = await stat(selected);
    if (info.size > MAX_BYTES)
      return failure(
        "IMPORT_FILE_TOO_LARGE",
        "Import files may be no larger than 5 MB.",
      );
    const buffer = await readFile(selected);
    const parsed = await parseProductServiceImportContents(
      extension,
      buffer,
      basename(selected),
    );
    return { ok: true, data: parsed };
  } catch (error) {
    const code = error instanceof Error ? error.message : "UNKNOWN";
    return failure("IMPORT_FILE_INVALID", safeMessage(code));
  }
}

const csvCell = (value: string) => `"${value.replaceAll('"', '""')}"`;
const TEMPLATE = [
  PRODUCT_SERVICE_IMPORT_COLUMNS.map((column) => csvCell(column.label)).join(
    ",",
  ),
  ...PRODUCT_SERVICE_IMPORT_EXAMPLES.map((row) => row.map(csvCell).join(",")),
].join("\r\n");

export async function saveProductServiceImportTemplate(): Promise<
  Result<{ saved: boolean; fileName: string }>
> {
  const fileName = "products-services-import-template.csv";
  try {
    const testPath = !process.env.DESKTOP_PRODUCT_TEMPLATE_PATH
      ? null
      : process.env.DESKTOP_PRODUCT_TEMPLATE_PATH;
    const chosen =
      testPath && isAbsolute(testPath)
        ? testPath
        : (
            await dialog.showSaveDialog({
              title: "Save import template",
              defaultPath: fileName,
              filters: [{ name: "CSV file", extensions: ["csv"] }],
            })
          ).filePath;
    if (!chosen) return { ok: true, data: { saved: false, fileName } };
    await writeFile(chosen, TEMPLATE, { encoding: "utf8", flag: "w" });
    return { ok: true, data: { saved: true, fileName: basename(chosen) } };
  } catch {
    return failure(
      "IMPORT_TEMPLATE_SAVE_FAILED",
      "The import template could not be saved.",
    );
  }
}
