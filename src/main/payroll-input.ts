// Shape checks for payroll IPC arguments, mirroring the API's schemas closely
// enough that malformed renderer input never reaches the network. The API stays
// authoritative for every payroll rule, and organizationId is never accepted
// from the renderer.
import type { Result } from "../shared/ipc.types";
import {
  COMPONENT_TYPES,
  EMPLOYMENT_STATUSES,
  PAYROLL_RUN_STATUSES,
  type EmployeeChanges,
  type EmployeeInput,
  type EmployeeListQuery,
  type PayrollAssignmentInput,
  type PayrollComponentInput,
  type PayrollRunInput,
  type PayrollRunStatus,
} from "../shared/payroll.types";
import { INPUT_INVALID } from "./identity-input";

class Invalid extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONEY = /^(0|[1-9]\d{0,15})(\.\d{1,4})?$/;
const PERCENT = /^(0|[1-9]\d?|100)(\.\d{1,6})?$/;

const fail = (): never => {
  throw new Invalid();
};
const obj = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : fail();
const uuid = (value: unknown): string =>
  typeof value === "string" && UUID.test(value) ? value.toLowerCase() : fail();
const date = (value: unknown): string =>
  typeof value === "string" && DATE.test(value) ? value : fail();
const money = (value: unknown): string =>
  typeof value === "string" && MONEY.test(value) ? value : fail();
const text = (value: unknown, max: number): string =>
  typeof value === "string" &&
  value.trim().length >= 1 &&
  value.trim().length <= max
    ? value.trim()
    : fail();
const optionalText = (
  value: unknown,
  max: number,
): string | null | undefined => {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  return typeof value === "string" && value.trim().length <= max
    ? value.trim() || null
    : fail();
};
const optionalDate = (value: unknown): string | null | undefined =>
  value === undefined
    ? undefined
    : value === null || value === ""
      ? null
      : date(value);
const optional = <T>(
  value: unknown,
  parse: (value: unknown) => T,
): T | undefined => (value === undefined ? undefined : parse(value));
const int =
  (min: number, max: number) =>
  (value: unknown): number =>
    Number.isInteger(value) &&
    (value as number) >= min &&
    (value as number) <= max
      ? (value as number)
      : fail();
const oneOf =
  <T extends string>(values: readonly T[]) =>
  (value: unknown): T =>
    values.includes(value as T) ? (value as T) : fail();

function compact<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined),
  ) as T;
}

function guard<T>(parse: () => T): Result<T> {
  try {
    return { ok: true, data: parse() };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, error: INPUT_INVALID };
    throw error;
  }
}

export const parsePayrollId = (value: unknown): Result<string> =>
  guard(() => uuid(value));

export const parseEmployeeListQuery = (
  value: unknown,
): Result<EmployeeListQuery> =>
  guard(() => {
    const v = obj(value);
    return compact({
      search: optional(v.search, (s) => text(s, 200)),
      status: optional(v.status, oneOf(EMPLOYMENT_STATUSES)),
      limit: optional(v.limit, int(1, 200)),
      offset: optional(v.offset, int(0, 1_000_000)),
    });
  });

export const parseEmployeeCreate = (value: unknown): Result<EmployeeInput> =>
  guard(() => {
    const v = obj(value);
    const hireDate = date(v.hireDate);
    const terminationDate = optionalDate(v.terminationDate);
    if (terminationDate && terminationDate < hireDate) fail();
    return compact({
      employeeNumber: text(v.employeeNumber, 50),
      firstName: text(v.firstName, 200),
      lastName: text(v.lastName, 200),
      email: optionalText(v.email, 254),
      phone: optionalText(v.phone, 50),
      hireDate,
      terminationDate,
      employmentStatus: optional(
        v.employmentStatus,
        oneOf(EMPLOYMENT_STATUSES),
      ),
    });
  });

export const parseEmployeeUpdate = (
  value: unknown,
): Result<{ id: string; changes: EmployeeChanges }> =>
  guard(() => {
    const v = obj(value);
    const c = obj(v.changes);
    const changes = compact({
      firstName: optional(c.firstName, (s) => text(s, 200)),
      lastName: optional(c.lastName, (s) => text(s, 200)),
      email: optionalText(c.email, 254),
      phone: optionalText(c.phone, 50),
      hireDate: optional(c.hireDate, date),
      terminationDate: optionalDate(c.terminationDate),
      employmentStatus: optional(
        c.employmentStatus,
        oneOf(EMPLOYMENT_STATUSES),
      ),
    });
    if (Object.keys(changes).length === 0) fail();
    // The version this edit started from; only alongside a real change.
    const version = optional(c.version, int(1, 2_147_483_647));
    return {
      id: uuid(v.id),
      changes: version === undefined ? changes : { ...changes, version },
    };
  });

export const parseComponentListQuery = (
  value: unknown,
): Result<{ onDate?: string; limit?: number; offset?: number }> =>
  guard(() => {
    const v = obj(value);
    return compact({
      onDate: optional(v.onDate, date),
      limit: optional(v.limit, int(1, 500)),
      offset: optional(v.offset, int(0, 1_000_000)),
    });
  });

export const parseComponentCreate = (
  value: unknown,
): Result<PayrollComponentInput> =>
  guard(() => {
    const v = obj(value);
    const effectiveFrom = date(v.effectiveFrom);
    const effectiveTo =
      v.effectiveTo === null || v.effectiveTo === ""
        ? null
        : date(v.effectiveTo);
    if (effectiveTo && effectiveTo < effectiveFrom) fail();
    return {
      code: text(v.code, 200),
      name: text(v.name, 200),
      componentType: oneOf(COMPONENT_TYPES)(v.componentType),
      calculationType: oneOf(["fixed_amount", "percentage"] as const)(
        v.calculationType,
      ),
      isStatutory: typeof v.isStatutory === "boolean" ? v.isStatutory : fail(),
      effectiveFrom,
      effectiveTo,
      expenseAccountId:
        v.expenseAccountId === null ? null : uuid(v.expenseAccountId),
      liabilityAccountId:
        v.liabilityAccountId === null ? null : uuid(v.liabilityAccountId),
    };
  });

export const parseAssignmentListQuery = (
  value: unknown,
): Result<{
  employeeId?: string;
  onDate?: string;
  limit?: number;
  offset?: number;
}> =>
  guard(() => {
    const v = obj(value);
    return compact({
      employeeId: optional(v.employeeId, uuid),
      onDate: optional(v.onDate, date),
      limit: optional(v.limit, int(1, 500)),
      offset: optional(v.offset, int(0, 1_000_000)),
    });
  });

export const parseAssignmentCreate = (
  value: unknown,
): Result<PayrollAssignmentInput> =>
  guard(() => {
    const v = obj(value);
    const effectiveFrom = date(v.effectiveFrom);
    const effectiveTo =
      v.effectiveTo === null || v.effectiveTo === ""
        ? null
        : date(v.effectiveTo);
    if (effectiveTo && effectiveTo < effectiveFrom) fail();
    const percentage =
      v.percentage === null || v.percentage === undefined
        ? null
        : typeof v.percentage === "string" && PERCENT.test(v.percentage)
          ? v.percentage
          : fail();
    return {
      employeeId: uuid(v.employeeId),
      componentId: uuid(v.componentId),
      amount: money(v.amount),
      percentage,
      baseComponentId:
        v.baseComponentId === null || v.baseComponentId === undefined
          ? null
          : uuid(v.baseComponentId),
      roundingMode:
        v.roundingMode === "exact"
          ? "exact"
          : v.roundingMode === null || v.roundingMode === undefined
            ? null
            : fail(),
      effectiveFrom,
      effectiveTo,
    };
  });

export const parseAssignmentEnd = (
  value: unknown,
): Result<{ id: string; effectiveTo: string }> =>
  guard(() => {
    const v = obj(value);
    return { id: uuid(v.id), effectiveTo: date(v.effectiveTo) };
  });

export const parseRunListQuery = (
  value: unknown,
): Result<{
  status?: PayrollRunStatus;
  fromDate?: string;
  toDate?: string;
  limit?: number;
  offset?: number;
}> =>
  guard(() => {
    const v = obj(value);
    const fromDate = optional(v.fromDate, date);
    const toDate = optional(v.toDate, date);
    if (fromDate && toDate && toDate < fromDate) fail();
    return compact({
      status: optional(v.status, oneOf(PAYROLL_RUN_STATUSES)),
      fromDate,
      toDate,
      limit: optional(v.limit, int(1, 200)),
      offset: optional(v.offset, int(0, 1_000_000)),
    });
  });

export const parseRunCreate = (value: unknown): Result<PayrollRunInput> =>
  guard(() => {
    const v = obj(value);
    const periodStart = date(v.periodStart);
    const periodEnd = date(v.periodEnd);
    if (periodEnd < periodStart) fail();
    const employeeIds =
      Array.isArray(v.employeeIds) &&
      v.employeeIds.length >= 1 &&
      v.employeeIds.length <= 100
        ? v.employeeIds.map(uuid)
        : fail();
    if (new Set(employeeIds).size !== employeeIds.length) fail();
    return {
      name: text(v.name, 200),
      accountingPeriodId: uuid(v.accountingPeriodId),
      periodStart,
      periodEnd,
      paymentDate: date(v.paymentDate),
      currencyCode:
        typeof v.currencyCode === "string" && /^[A-Z]{3}$/.test(v.currencyCode)
          ? v.currencyCode
          : fail(),
      frequency: oneOf(["monthly", "weekly", "biweekly", "custom"] as const)(
        v.frequency,
      ),
      employeeIds,
    };
  });

export const parseRunApprove = (
  value: unknown,
): Result<{ id: string; reason: string }> =>
  guard(() => {
    const v = obj(value);
    return { id: uuid(v.id), reason: text(v.reason, 2000) };
  });

export const parseRunPost = (
  value: unknown,
): Result<{ id: string; postingDate: string }> =>
  guard(() => {
    const v = obj(value);
    return { id: uuid(v.id), postingDate: date(v.postingDate) };
  });

export const parsePayslipRef = (
  value: unknown,
): Result<{ runId: string; employeeId: string }> =>
  guard(() => {
    const v = obj(value);
    return { runId: uuid(v.runId), employeeId: uuid(v.employeeId) };
  });
