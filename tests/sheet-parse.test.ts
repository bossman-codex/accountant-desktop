import { describe, expect, it } from "vitest";
import {
  columnLetter,
  displayCell,
  formatAccounting,
  matchLookup,
  parseAmount,
  parseCell,
  parseDate,
  parseRow,
  parseTsv,
  sumValues,
  toTsv,
} from "../src/renderer/ui/sheet/parse";
import type { SheetColumn } from "../src/renderer/ui/sheet/types";

const ACCOUNTS = [
  { id: "acc-6000", label: "6000 — Rent", match: ["6000", "Rent"] },
  { id: "acc-6010", label: "6010 — Rent deposit", match: ["6010", "Rent deposit"] },
  { id: "acc-1010", label: "1010 — Bank", match: ["1010", "Bank", "Main bank"] },
  { id: "acc-1011", label: "1011 — Bank", match: ["1011", "Bank"] },
];

describe("sheet value parsing", () => {
  it("names columns like Excel", () => {
    expect([0, 1, 25, 26, 27, 701, 702].map(columnLetter)).toEqual(["A", "B", "Z", "AA", "AB", "ZZ", "AAA"]);
  });

  it("reads amounts the way they are pasted from Excel", () => {
    const ok = (text: string, allowNegative = true) => parseAmount(text, { scale: 2, allowNegative });
    expect(ok("1,250,000.5")).toEqual({ ok: true, value: "1250000.50" });
    expect(ok("₦ 2,150.75")).toEqual({ ok: true, value: "2150.75" });
    expect(ok("NGN1,000")).toEqual({ ok: true, value: "1000.00" });
    expect(ok("N500")).toEqual({ ok: true, value: "500.00" });
    expect(ok("(1,234.00)")).toEqual({ ok: true, value: "-1234.00" });
    expect(ok("1,234.00-")).toEqual({ ok: true, value: "-1234.00" });
    expect(ok("-0")).toEqual({ ok: true, value: "0.00" });
    expect(ok(".5")).toEqual({ ok: true, value: "0.50" });
    expect(ok("  ")).toEqual({ ok: true, value: null });
    expect(ok("(100)", false)).toMatchObject({ ok: false });
    expect(ok("1.005")).toEqual({ ok: false, error: "Use at most 2 decimal places." });
    expect(ok("12,34")).toMatchObject({ ok: false });
    expect(ok("abc")).toMatchObject({ ok: false });
    expect(ok("=SUM(A1:A3)")).toEqual({ ok: false, error: "Enter a value. Formulas are not used in this sheet." });
    expect(ok("12345678901234567")).toEqual({ ok: false, error: "The number is too large." });
  });

  it("reads day-first dates and refuses dates that do not exist", () => {
    expect(parseDate("15/09/2026")).toEqual({ ok: true, value: "2026-09-15" });
    expect(parseDate("5.9.26")).toEqual({ ok: true, value: "2026-09-05" });
    expect(parseDate("2026-09-15")).toEqual({ ok: true, value: "2026-09-15" });
    expect(parseDate("15 Sep 2026")).toEqual({ ok: true, value: "2026-09-15" });
    expect(parseDate("September 15, 2026")).toEqual({ ok: true, value: "2026-09-15" });
    expect(parseDate("09/15/2026", "mdy")).toEqual({ ok: true, value: "2026-09-15" });
    expect(parseDate("29/02/2024")).toEqual({ ok: true, value: "2024-02-29" });
    expect(parseDate("29/02/2026")).toEqual({ ok: false, error: "That date does not exist." });
    expect(parseDate("31/09/2026")).toEqual({ ok: false, error: "That date does not exist." });
    expect(parseDate("09/15/2026")).toEqual({ ok: false, error: "That date does not exist." });
    expect(parseDate("tomorrow")).toMatchObject({ ok: false });
  });

  it("matches pasted codes and names to one entry", () => {
    expect(matchLookup("6000", ACCOUNTS)).toEqual({ ok: true, value: "acc-6000" });
    expect(matchLookup("  rent ", ACCOUNTS)).toEqual({ ok: true, value: "acc-6000" });
    expect(matchLookup("6000 — Rent", ACCOUNTS)).toEqual({ ok: true, value: "acc-6000" });
    expect(matchLookup("main  BANK", ACCOUNTS)).toEqual({ ok: true, value: "acc-1010" });
    expect(matchLookup("acc-1011", ACCOUNTS)).toEqual({ ok: true, value: "acc-1011" });
    expect(matchLookup("Bank", ACCOUNTS)).toEqual({ ok: false, error: '"Bank" matches more than one entry. Use the code.' });
    expect(matchLookup("9999", ACCOUNTS)).toEqual({ ok: false, error: '"9999" was not found.' });
  });

  it("parses rows, fills calculated columns and does not flag blank rows", () => {
    const columns: SheetColumn[] = [
      { key: "account", header: "Account", type: "lookup", required: true, options: ACCOUNTS },
      { key: "qty", header: "Qty", type: "number", scale: 2 },
      { key: "price", header: "Price", type: "money" },
      { key: "status", header: "Status", type: "select", options: [{ value: "d", label: "Draft" }] },
      { key: "amount", header: "Amount", type: "computed", compute: (v) => (v.qty && v.price ? `${Number(v.qty) * Number(v.price)}` : "") },
    ];
    expect(parseRow(columns, { id: "a", cells: {} })).toEqual({
      values: { account: null, qty: null, price: null, status: null, amount: null },
      errors: {},
      blank: true,
    });
    const row = parseRow(columns, { id: "b", cells: { qty: "2", price: "150", status: "draft" } });
    expect(row.errors).toEqual({ account: "Required." });
    expect(row.values).toMatchObject({ qty: "2.00", price: "150.00", status: "d", amount: "300" });
    expect(parseCell(columns[3]!, "Posted")).toEqual({ ok: false, error: "Choose one of: Draft." });
  });

  it("displays values in accounting format", () => {
    expect(formatAccounting("-1234567.5")).toBe("(1,234,567.50)");
    expect(formatAccounting("0")).toBe("0.00");
    const money: SheetColumn = { key: "m", header: "M", type: "money" };
    expect(displayCell(money, "-50", { ok: true, value: "-50.00" })).toBe("(50.00)");
    const date: SheetColumn = { key: "d", header: "D", type: "date" };
    expect(displayCell(date, "2026-09-15", { ok: true, value: "2026-09-15" })).toBe("15/09/2026");
    const number: SheetColumn = { key: "n", header: "N", type: "number" };
    expect(displayCell(number, "1250.5", { ok: true, value: "1250.500000" })).toBe("1,250.5");
    expect(displayCell(number, "x", { ok: false, error: "bad" })).toBe("x");
  });

  it("sums exactly without floating point drift", () => {
    expect(sumValues(["0.10", "0.20", "-0.30"])).toBe("0.00");
    expect(sumValues(["9999999999999999.99", "0.01"])).toBe("10000000000000000.00");
    expect(sumValues(["-5", null, undefined, "2.5"])).toBe("-2.50");
  });

  it("round-trips Excel clipboard text, including quoted cells", () => {
    const text = 'JV-1\t"Rent, ""Head office""\nSeptember"\t1,000\r\nJV-2\t\t\r\n';
    const grid = parseTsv(text);
    expect(grid).toEqual([
      ["JV-1", 'Rent, "Head office"\nSeptember', "1,000"],
      ["JV-2", "", ""],
    ]);
    expect(parseTsv(toTsv(grid))).toEqual(grid);
    expect(parseTsv("single")).toEqual([["single"]]);
  });
});
