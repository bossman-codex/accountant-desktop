import { describe, expect, it } from "vitest";
import {
  addDecimals,
  formatDecimal,
  formatMoney,
  multiplyDecimals,
  parseDecimal,
  roundDecimal,
  sumDecimals,
} from "../src/renderer/ui/decimal";

describe("decimal text handling", () => {
  it("preserves exact decimal text without floating point", () => {
    for (const text of ["0.10", "0.20", "1000.01", "1000000.99", "0.1"]) {
      const parsed = parseDecimal(text, { scale: 2, fixedScale: true });
      expect(parsed.ok && parsed.value).toBe(text.length === 3 ? "0.10" : text);
    }
    expect(addDecimals("0.10", "0.20")).toBe("0.30");
    expect(addDecimals("1000000.99", "0.01")).toBe("1000001.00");
    expect(multiplyDecimals("3", "0.10")).toBe("0.30");
    expect(multiplyDecimals("2", "50.00")).toBe("100.00");
    expect(sumDecimals(["0.1", "0.2", "0.3"])).toBe("0.6");
  });

  it("rejects exponential notation and malformed text", () => {
    for (const text of ["1e5", "1E3", "1.2.3", "abc", "--1", "1,00,0.x", "."])
      expect(parseDecimal(text).ok, text).toBe(false);
  });

  it("applies negative, zero and scale rules", () => {
    expect(parseDecimal("-5").ok).toBe(false);
    expect(parseDecimal("-5", { allowNegative: true })).toMatchObject({
      ok: true,
      value: "-5",
    });
    expect(parseDecimal("0.00", { allowZero: false }).ok).toBe(false);
    expect(parseDecimal("-0", { allowNegative: true })).toMatchObject({
      ok: true,
      value: "0",
    });
    expect(parseDecimal("1.234", { scale: 2 }).ok).toBe(false);
    expect(
      parseDecimal("1,000.5", { scale: 2, fixedScale: true }),
    ).toMatchObject({ ok: true, value: "1000.50" });
    expect(parseDecimal("007")).toMatchObject({ ok: true, value: "7" });
  });

  it("formats, rounds and never prints exponents", () => {
    expect(formatMoney("1000000.99")).toBe("1,000,000.99");
    expect(formatMoney("0.1")).toBe("0.10");
    expect(formatMoney("-1234.5")).toBe("-1,234.50");
    expect(formatDecimal("12345678901234567890.123456")).toBe(
      "12,345,678,901,234,567,890.123456",
    );
    expect(roundDecimal("2.345", 2)).toBe("2.35");
    expect(roundDecimal("2.344", 2)).toBe("2.34");
    expect(roundDecimal("-2.345", 2)).toBe("-2.35");
    expect(roundDecimal("5", 2)).toBe("5.00");
  });
});
