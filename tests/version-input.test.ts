import { describe, expect, it } from "vitest";
import { parseBranchUpdate } from "../src/main/control-input";
import {
  parseAccountUpdate,
  parseCompanySave,
  parseCustomerUpdate,
  parseSupplierUpdate,
} from "../src/main/master-data-input";
import { parseEmployeeUpdate } from "../src/main/payroll-input";
import { parseProductServiceUpdate } from "../src/main/product-service-input";

const ID = "44444444-4444-4444-8444-444444444444";
const BAD = ["3", 0, -1, 1.5, null, Number.NaN];

/** Each versioned save, as the renderer sends it, with a version slot. */
const cases: Array<{
  name: string;
  parse: (value: unknown) => { ok: boolean; data?: unknown };
  input: (version: unknown) => unknown;
  version: (data: unknown) => unknown;
}> = [
  {
    name: "customer",
    parse: parseCustomerUpdate,
    input: (version) => ({ id: ID, changes: { name: "A", version } }),
    version: (d) => (d as { changes: { version?: number } }).changes.version,
  },
  {
    name: "supplier",
    parse: parseSupplierUpdate,
    input: (version) => ({ id: ID, changes: { name: "A", version } }),
    version: (d) => (d as { changes: { version?: number } }).changes.version,
  },
  {
    name: "account",
    parse: parseAccountUpdate,
    input: (version) => ({ id: ID, changes: { name: "A", version } }),
    version: (d) => (d as { changes: { version?: number } }).changes.version,
  },
  {
    name: "product or service",
    parse: parseProductServiceUpdate,
    input: (version) => ({ id: ID, changes: { name: "A", version } }),
    version: (d) => (d as { changes: { version?: number } }).changes.version,
  },
  {
    name: "employee",
    parse: parseEmployeeUpdate,
    input: (version) => ({ id: ID, changes: { firstName: "A", version } }),
    version: (d) => (d as { changes: { version?: number } }).changes.version,
  },
  {
    name: "branch",
    parse: parseBranchUpdate,
    input: (version) => ({
      id: ID,
      name: "A",
      isHeadOffice: false,
      isActive: true,
      version,
    }),
    version: (d) => (d as { version?: number }).version,
  },
  {
    name: "company",
    parse: parseCompanySave,
    input: (version) => ({
      name: "A",
      invoiceBranchDisplay: "hidden",
      version,
    }),
    version: (d) => (d as { version?: number }).version,
  },
];

describe("versions crossing the IPC boundary", () => {
  for (const c of cases)
    it(`passes a ${c.name} save's version through and refuses a malformed one`, () => {
      const accepted = c.parse(c.input(7));
      expect(accepted.ok).toBe(true);
      expect(c.version(accepted.data)).toBe(7);
      const without = c.parse(c.input(undefined));
      expect(without.ok).toBe(true);
      expect(c.version(without.data)).toBeUndefined();
      for (const bad of BAD) expect(c.parse(c.input(bad)).ok, String(bad)).toBe(false);
    });

  it("never treats a version alone as a change", () => {
    expect(parseAccountUpdate({ id: ID, changes: { version: 2 } }).ok).toBe(false);
    expect(
      parseProductServiceUpdate({ id: ID, changes: { version: 2 } }).ok,
    ).toBe(false);
    expect(parseEmployeeUpdate({ id: ID, changes: { version: 2 } }).ok).toBe(
      false,
    );
  });
});
