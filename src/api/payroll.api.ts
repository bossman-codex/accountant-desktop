// Typed wrappers for the payroll routes. Like the ledger client, the active
// organization is added here (never by the renderer) and every response is
// checked before it leaves the main process. No pay is calculated here: the
// API's payroll engine owns every figure.
import type { ApiClient } from "./client";
import { clientError } from "./errors";
import type { OrganizationScope } from "./master-data.api";
import type { Paged } from "../shared/ledger.types";
import type {
  Employee,
  EmployeeChanges,
  EmployeeInput,
  EmployeeListQuery,
  PayrollAssignment,
  PayrollAssignmentInput,
  PayrollComponent,
  PayrollComponentInput,
  PayrollRunDetail,
  PayrollRunInput,
  PayrollRunStatus,
  PayrollRunSummary,
  Payslip,
} from "../shared/payroll.types";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function data(value: unknown): Record<string, unknown> {
  if (!isObject(value) || !isObject(value.data))
    throw new Error("Missing data envelope");
  return value.data;
}

function rows<T>(value: unknown, required: readonly string[]): T[] {
  if (!Array.isArray(value)) throw new Error("Expected rows");
  for (const row of value)
    if (!isObject(row) || required.some((key) => typeof row[key] !== "string"))
      throw new Error("Invalid row");
  return value as T[];
}

function paged<T>(
  value: unknown,
  key: string,
  required: readonly string[],
): Paged<T> {
  const payload = data(value);
  if (typeof payload.hasMore !== "boolean") throw new Error("Invalid page");
  return { items: rows<T>(payload[key], required), hasMore: payload.hasMore };
}

function object<T>(value: unknown, required: readonly string[]): T {
  const payload = data(value);
  if (required.some((key) => typeof payload[key] !== "string"))
    throw new Error("Invalid record");
  return payload as T;
}

const query = (
  values: Record<string, string | number | boolean | undefined>,
) => {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(values))
    if (value !== undefined) out[key] = String(value);
  return out;
};

const EMPLOYEE_KEYS = [
  "id",
  "employeeNumber",
  "firstName",
  "lastName",
  "employmentStatus",
  "hireDate",
] as const;
const COMPONENT_KEYS = ["id", "code", "name", "componentType"] as const;
const ASSIGNMENT_KEYS = [
  "id",
  "employeeId",
  "componentId",
  "code",
  "name",
  "amount",
  "effectiveFrom",
] as const;
const RUN_KEYS = [
  "id",
  "name",
  "status",
  "startDate",
  "endDate",
  "paymentDate",
] as const;

export function payrollApi(client: ApiClient, scope: OrganizationScope) {
  const org = () => {
    const id = scope();
    if (!id)
      throw clientError(
        "ORGANIZATION_REQUIRED",
        "Choose a company to continue.",
        "validation",
      );
    return id;
  };
  const get = <T>(
    path: string,
    validate: (value: unknown) => T,
    values: Record<string, string | number | boolean | undefined> = {},
  ) =>
    client.request(path, validate, {
      query: { ...query(values), organizationId: org() },
    });
  const send = <T>(
    path: string,
    method: "POST" | "PATCH",
    validate: (value: unknown) => T,
    body: Record<string, unknown>,
  ) =>
    client.request(path, validate, {
      method,
      body: { ...body, organizationId: org() },
    });

  return {
    employees: {
      list: (q: EmployeeListQuery) =>
        get(
          "/payroll/employees",
          (v) => paged<Employee>(v, "employees", EMPLOYEE_KEYS),
          { ...q },
        ),
      create: (input: EmployeeInput) =>
        send(
          "/payroll/employees",
          "POST",
          (v) => object<Employee>(v, EMPLOYEE_KEYS),
          { data: input },
        ),
      update: (id: string, changes: EmployeeChanges) =>
        send(
          `/payroll/employees/${id}`,
          "PATCH",
          (v) => object<Employee>(v, EMPLOYEE_KEYS),
          { data: changes },
        ),
    },
    components: {
      list: (q: { onDate?: string; limit?: number; offset?: number }) =>
        get(
          "/payroll/components",
          (v) => paged<PayrollComponent>(v, "components", COMPONENT_KEYS),
          { ...q },
        ),
      create: (input: PayrollComponentInput) =>
        send(
          "/payroll/components",
          "POST",
          (v) => object<{ id: string }>(v, ["id"]),
          { data: input },
        ),
    },
    assignments: {
      list: (q: {
        employeeId?: string;
        onDate?: string;
        limit?: number;
        offset?: number;
      }) =>
        get(
          "/payroll/assignments",
          (v) => paged<PayrollAssignment>(v, "assignments", ASSIGNMENT_KEYS),
          { ...q },
        ),
      create: (input: PayrollAssignmentInput) =>
        send(
          "/payroll/assignments",
          "POST",
          (v) => object<{ id: string }>(v, ["id"]),
          { data: input },
        ),
      end: (id: string, effectiveTo: string) =>
        send(
          `/payroll/assignments/${id}/end`,
          "POST",
          (v) => object<{ id: string }>(v, ["id"]),
          { effectiveTo },
        ),
    },
    runs: {
      list: (q: {
        status?: PayrollRunStatus;
        fromDate?: string;
        toDate?: string;
        limit?: number;
        offset?: number;
      }) =>
        get(
          "/payroll/runs",
          (v) => paged<PayrollRunSummary>(v, "runs", RUN_KEYS),
          { ...q },
        ),
      get: (id: string) =>
        get(`/payroll/runs/${id}`, (v) => {
          const run = object<PayrollRunDetail>(v, [
            "id",
            "name",
            "status",
            "periodStart",
            "periodEnd",
            "paymentDate",
          ]);
          if (run.result !== null && !isObject(run.result))
            throw new Error("Invalid payroll snapshot");
          if (run.result && !Array.isArray(run.result.employees))
            throw new Error("Invalid payroll snapshot");
          return run;
        }),
      create: (input: PayrollRunInput) =>
        send(
          "/payroll/runs",
          "POST",
          (v) => object<{ id: string }>(v, ["id"]),
          { data: input },
        ),
      calculate: (id: string) =>
        send(
          `/payroll/runs/${id}/calculate`,
          "POST",
          (v) => object<{ id: string; status: string }>(v, ["id", "status"]),
          {},
        ),
      approve: (id: string, reason: string) =>
        send(
          `/payroll/runs/${id}/approve`,
          "POST",
          (v) => object<{ id: string; status: string }>(v, ["id", "status"]),
          { reason },
        ),
      post: (id: string, postingDate: string) =>
        send(
          `/payroll/runs/${id}/post`,
          "POST",
          (v) => object<{ journalId: string }>(v, ["journalId"]),
          { postingDate },
        ),
      payslip: (runId: string, employeeId: string) =>
        get(`/payroll/runs/${runId}/employees/${employeeId}/payslip`, (v) => {
          const slip = object<Payslip>(v, ["runId", "grossEarnings"]);
          if (
            !Array.isArray(slip.lines) ||
            !isObject(slip.employee) ||
            typeof slip.employee.employeeNumber !== "string"
          )
            throw new Error("Invalid payslip");
          return slip;
        }),
    },
  };
}

export type PayrollApiClient = ReturnType<typeof payrollApi>;
