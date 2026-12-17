// Payroll contract. Field names mirror accountant-api's payroll module.
// The desktop never calculates pay: components and assignments say what an
// employee is entitled to, and the API's payroll engine works out gross,
// statutory deductions and net pay from verified rules.
import type { Result } from "./ipc.types";
import type { DecimalString, IsoDate, Paged } from "./ledger.types";

export const EMPLOYMENT_STATUSES = [
  "active",
  "inactive",
  "terminated",
] as const;
export type EmploymentStatus = (typeof EMPLOYMENT_STATUSES)[number];

export interface Employee {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  employmentStatus: EmploymentStatus;
  hireDate: IsoDate;
  terminationDate: IsoDate | null;
  currencyCode: string | null;
  /** Rises by one on every save. Sent back with an update so a save made from an outdated copy is refused (VERSION_CONFLICT). Absent from APIs without record versions. */
  version?: number;
}

export interface EmployeeListQuery {
  search?: string;
  status?: EmploymentStatus;
  limit?: number;
  offset?: number;
}

export interface EmployeeInput {
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email?: string | null;
  phone?: string | null;
  hireDate: IsoDate;
  terminationDate?: IsoDate | null;
  employmentStatus?: EmploymentStatus;
}

export interface EmployeeChanges {
  firstName?: string;
  lastName?: string;
  email?: string | null;
  phone?: string | null;
  hireDate?: IsoDate;
  terminationDate?: IsoDate | null;
  employmentStatus?: EmploymentStatus;
  /** The version this edit started from; see the record's version. */
  version?: number;
}

export const COMPONENT_TYPES = [
  "earning",
  "deduction",
  "employer_contribution",
  "employee_contribution",
] as const;
export type ComponentType = (typeof COMPONENT_TYPES)[number];

export interface PayrollComponent {
  id: string;
  code: string;
  name: string;
  componentType: ComponentType;
  calculationType: "fixed_amount" | "percentage" | null;
  isStatutory: boolean | null;
  effectiveFrom: IsoDate | null;
  effectiveTo: IsoDate | null;
  expenseAccountId: string | null;
  liabilityAccountId: string | null;
}

export interface PayrollComponentInput {
  code: string;
  name: string;
  componentType: ComponentType;
  calculationType: "fixed_amount" | "percentage";
  isStatutory: boolean;
  effectiveFrom: IsoDate;
  effectiveTo: IsoDate | null;
  expenseAccountId: string | null;
  liabilityAccountId: string | null;
}

/** What one employee is entitled to (or is deducted) under one component. */
export interface PayrollAssignment {
  id: string;
  employeeId: string;
  employeeNumber: string;
  employeeName: string;
  componentId: string;
  code: string;
  name: string;
  componentType: ComponentType;
  calculationType: "fixed_amount" | "percentage" | null;
  isStatutory: boolean | null;
  amount: DecimalString;
  percentage: DecimalString | null;
  baseComponentId: string | null;
  effectiveFrom: IsoDate;
  effectiveTo: IsoDate | null;
}

export interface PayrollAssignmentInput {
  employeeId: string;
  componentId: string;
  amount: DecimalString;
  percentage: DecimalString | null;
  baseComponentId: string | null;
  roundingMode: "exact" | null;
  effectiveFrom: IsoDate;
  effectiveTo: IsoDate | null;
}

export const PAYROLL_RUN_STATUSES = [
  "draft",
  "calculated",
  "requires_review",
  "approved",
  "posted",
  "paid",
  "cancelled",
  "reversed",
] as const;
export type PayrollRunStatus = (typeof PAYROLL_RUN_STATUSES)[number];

export interface PayrollRunSummary {
  id: string;
  name: string;
  status: PayrollRunStatus;
  startDate: IsoDate;
  endDate: IsoDate;
  paymentDate: IsoDate;
  frequency: string | null;
  currencyCode: string | null;
  employeeCount: number;
  grossEarnings: DecimalString;
  netPay: DecimalString;
  postedJournalEntryId: string | null;
  reversalJournalEntryId: string | null;
}

/** One employee's calculated figures inside a run snapshot. */
export interface PayrollEmployeeResult {
  employeeId: string;
  grossEarnings: DecimalString;
  employeeDeductions: DecimalString;
  employeeContributions: DecimalString;
  employerContributions: DecimalString;
  statutoryDeductions: DecimalString | null;
  netPay: DecimalString | null;
  requiresReview: boolean;
  reviewReasons: string[];
  lines: Array<{
    code: string;
    name: string;
    type: string;
    amount: DecimalString;
    explanation?: string;
  }>;
  context: {
    employee: { employeeNumber: string; firstName: string; lastName: string };
  };
}

export interface PayrollRunDetail {
  id: string;
  name: string;
  periodStart: IsoDate;
  periodEnd: IsoDate;
  paymentDate: IsoDate;
  currencyCode: string | null;
  frequency: string | null;
  status: PayrollRunStatus;
  journalId: string | null;
  reversalJournalId: string | null;
  /** Null until the run has been calculated. */
  result: {
    employees: PayrollEmployeeResult[];
    grossEarnings: DecimalString;
    employeeDeductions: DecimalString;
    employeeContributions: DecimalString;
    employerContributions: DecimalString;
    netPay: DecimalString | null;
    requiresReview: boolean;
    reviewReasons: string[];
  } | null;
}

export interface PayrollRunInput {
  name: string;
  accountingPeriodId: string;
  periodStart: IsoDate;
  periodEnd: IsoDate;
  paymentDate: IsoDate;
  currencyCode: string;
  frequency: "monthly" | "weekly" | "biweekly" | "custom";
  employeeIds: string[];
}

export interface Payslip {
  runId: string;
  periodStart: IsoDate;
  periodEnd: IsoDate;
  paymentDate: IsoDate;
  status: string;
  employee: {
    id: string;
    employeeNumber: string;
    firstName: string;
    lastName: string;
  };
  grossEarnings: DecimalString;
  employeeDeductions: DecimalString;
  employeeContributions: DecimalString;
  employerContributions: DecimalString;
  statutoryDeductions: DecimalString | null;
  netPay: DecimalString | null;
  requiresReview: boolean;
  reviewReasons: string[];
  lines: Array<{
    code: string;
    name: string;
    type: string;
    amount: DecimalString;
  }>;
}

export interface PayrollApi {
  employees: {
    list(query: EmployeeListQuery): Promise<Result<Paged<Employee>>>;
    create(input: EmployeeInput): Promise<Result<Employee>>;
    update(input: {
      id: string;
      changes: EmployeeChanges;
    }): Promise<Result<Employee>>;
  };
  components: {
    list(query: {
      onDate?: IsoDate;
      limit?: number;
      offset?: number;
    }): Promise<Result<Paged<PayrollComponent>>>;
    create(input: PayrollComponentInput): Promise<Result<{ id: string }>>;
  };
  assignments: {
    list(query: {
      employeeId?: string;
      onDate?: IsoDate;
      limit?: number;
      offset?: number;
    }): Promise<Result<Paged<PayrollAssignment>>>;
    create(input: PayrollAssignmentInput): Promise<Result<{ id: string }>>;
    end(input: {
      id: string;
      effectiveTo: IsoDate;
    }): Promise<Result<{ id: string }>>;
  };
  runs: {
    list(query: {
      status?: PayrollRunStatus;
      fromDate?: IsoDate;
      toDate?: IsoDate;
      limit?: number;
      offset?: number;
    }): Promise<Result<Paged<PayrollRunSummary>>>;
    get(id: string): Promise<Result<PayrollRunDetail>>;
    create(input: PayrollRunInput): Promise<Result<{ id: string }>>;
    calculate(id: string): Promise<Result<{ id: string; status: string }>>;
    approve(input: {
      id: string;
      reason: string;
    }): Promise<Result<{ id: string; status: string }>>;
    post(input: {
      id: string;
      postingDate: IsoDate;
    }): Promise<Result<{ journalId: string }>>;
    payslip(input: {
      runId: string;
      employeeId: string;
    }): Promise<Result<Payslip>>;
  };
}
