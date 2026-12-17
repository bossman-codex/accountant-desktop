import { useState, type ReactNode } from "react";
import type {
  Employee,
  PayrollAssignment,
  PayrollComponent,
  PayrollRunStatus,
  PayrollRunSummary,
} from "../../shared/payroll.types";
import { useIdentity } from "../app/identity";
import { navigate, recordRoute } from "../app/router";
import { useWorkingPeriod } from "../app/working-period";
import { Button } from "../components/Button";
import type { DataTableColumn } from "../ui/DataTable";
import { SearchInput } from "../ui/SearchInput";
import { SelectInput } from "../ui/SelectInput";
import { StatusBadge } from "../components/StatusBadge";
import { LoadOrError } from "../books/components";
import { money, shortDate, today } from "../books/format";
import { RegisterPage } from "../books/RegisterPage";
import { useDebounced, useDesktop, useOrgKey, useQuery } from "../books/hooks";
import { NewRunDialog } from "./NewRunDialog";
import {
  AssignmentForm,
  ComponentForm,
  EmployeeForm,
} from "./forms/PayrollForms";

type Tab = "employees" | "components" | "setup" | "runs";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "employees", label: "Employees" },
  { id: "components", label: "Pay components" },
  { id: "setup", label: "Pay setup" },
  { id: "runs", label: "Payroll runs" },
];

/**
 * Payroll: the people, what each is entitled to, and the runs that turn those
 * into posted journals. Each area is a table of what has been saved, with a
 * structured form for adding or editing a record. The desktop never
 * calculates pay; PAYE, pension and every other statutory figure comes from
 * the API's payroll engine.
 */
export function PayrollWorkspace() {
  const [tab, setTab] = useState<Tab>("employees");
  const switcher = (
    <div
      className="register__switch"
      role="radiogroup"
      aria-label="Payroll area"
    >
      {TABS.map((item) => (
        <button
          key={item.id}
          type="button"
          role="radio"
          aria-checked={tab === item.id}
          className="btn btn--sm"
          onClick={() => setTab(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
  if (tab === "employees") return <EmployeesTab switcher={switcher} />;
  if (tab === "components") return <ComponentsTab switcher={switcher} />;
  if (tab === "setup") return <PaySetupTab switcher={switcher} />;
  return <RunsTab switcher={switcher} />;
}

const STATUS_TONES: Record<string, "success" | "neutral" | "warning"> = {
  active: "success",
  inactive: "neutral",
  terminated: "warning",
};
const STATUS_LABEL: Record<string, string> = {
  active: "Active",
  inactive: "Inactive",
  terminated: "Terminated",
};

function useEmployees(status?: "active") {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  return useQuery(
    desktop
      ? () =>
          desktop.payroll.employees.list({
            limit: 200,
            ...(status ? { status } : {}),
          })
      : null,
    `${orgKey}:payroll:employees:${status ?? "all"}`,
  );
}

function useComponents() {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  return useQuery(
    desktop ? () => desktop.payroll.components.list({ limit: 500 }) : null,
    `${orgKey}:payroll:components`,
  );
}

// ---- Employees ----------------------------------------------------------------

function EmployeesTab({ switcher }: { switcher: ReactNode }) {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  const { can } = useIdentity();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Employee | null>(null);
  const [open, setOpen] = useState(false);
  const debounced = useDebounced(search.trim(), 250);
  const list = useQuery(
    desktop
      ? () =>
          desktop.payroll.employees.list({
            limit: 200,
            ...(debounced ? { search: debounced } : {}),
          })
      : null,
    `${orgKey}:payroll:employees:search:${debounced}`,
  );
  const employees = list.data?.items ?? [];
  const manage = can("payroll.manage") && !!desktop;

  const columns: DataTableColumn<Employee>[] = [
    {
      key: "number",
      header: "Employee no",
      width: "9rem",
      value: (e) => e.employeeNumber,
      sortable: true,
    },
    {
      key: "name",
      header: "Name",
      value: (e) => `${e.firstName} ${e.lastName}`,
      sortable: true,
    },
    {
      key: "email",
      header: "Email",
      width: "14rem",
      value: (e) => e.email ?? "",
    },
    {
      key: "phone",
      header: "Phone",
      width: "10rem",
      value: (e) => e.phone ?? "",
    },
    {
      key: "hire",
      header: "Hire date",
      width: "8rem",
      value: (e) => e.hireDate,
      render: (e) => shortDate(e.hireDate),
      sortable: true,
    },
    {
      key: "termination",
      header: "Termination",
      width: "8rem",
      value: (e) => e.terminationDate ?? "",
      render: (e) => shortDate(e.terminationDate),
    },
    {
      key: "status",
      header: "Status",
      width: "7rem",
      value: (e) => e.employmentStatus,
      render: (e) => (
        <StatusBadge tone={STATUS_TONES[e.employmentStatus] ?? "neutral"}>
          {STATUS_LABEL[e.employmentStatus] ?? e.employmentStatus}
        </StatusBadge>
      ),
    },
  ];

  return (
    <>
      <RegisterPage<Employee>
        title="Payroll"
        label="Employees"
        switcher={switcher}
        columns={columns}
        items={employees}
        itemId={(e) => e.id}
        loading={list.status === "loading"}
        error={
          list.status === "error" ? (
            <LoadOrError
              status={list.status}
              error={list.error}
              onRetry={list.reload}
              noun="employees"
            />
          ) : null
        }
        empty="No employees yet. Add the first person with New employee."
        {...(manage
          ? { onOpen: (employee: Employee) => setEditing(employee) }
          : {})}
        onChanged={list.reload}
        primary={
          manage ? (
            <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
              New employee
            </Button>
          ) : null
        }
        filters={
          <SearchInput
            label="Search employees"
            placeholder="Number, name or email"
            value={search}
            onChange={setSearch}
          />
        }
        status={
          manage ? <span>Open an employee to edit their details.</span> : null
        }
      />
      <EmployeeForm
        open={open || editing !== null}
        employee={
          editing
            ? (employees.find((row) => row.id === editing.id) ?? editing)
            : null
        }
        onRefresh={list.refresh}
        onClose={() => {
          setOpen(false);
          setEditing(null);
        }}
        onSaved={() => {
          setOpen(false);
          setEditing(null);
          list.reload();
        }}
      />
    </>
  );
}

// ---- Pay components -------------------------------------------------------------

const COMPONENT_TYPE_LABEL: Record<string, string> = {
  earning: "Earning",
  deduction: "Deduction (employee)",
  employee_contribution: "Employee contribution",
  employer_contribution: "Employer contribution",
};

function ComponentsTab({ switcher }: { switcher: ReactNode }) {
  const desktop = useDesktop();
  const { can } = useIdentity();
  const list = useComponents();
  const components = list.data?.items ?? [];
  const [creating, setCreating] = useState(false);
  const manage = can("payroll.manage") && !!desktop;

  const columns: DataTableColumn<PayrollComponent>[] = [
    {
      key: "code",
      header: "Code",
      width: "9rem",
      value: (c) => c.code,
      sortable: true,
    },
    { key: "name", header: "Name", value: (c) => c.name, sortable: true },
    {
      key: "type",
      header: "Type",
      width: "13rem",
      value: (c) => COMPONENT_TYPE_LABEL[c.componentType] ?? c.componentType,
    },
    {
      key: "calculation",
      header: "Worked out as",
      width: "10rem",
      value: (c) =>
        c.calculationType === "percentage" ? "Percentage" : "Fixed amount",
    },
    {
      key: "statutory",
      header: "Statutory",
      width: "7rem",
      value: (c) => (c.isStatutory ? "Yes" : "No"),
    },
    {
      key: "from",
      header: "In force from",
      width: "9rem",
      value: (c) => c.effectiveFrom ?? "",
      render: (c) => shortDate(c.effectiveFrom),
    },
    {
      key: "to",
      header: "Until",
      width: "8rem",
      value: (c) => c.effectiveTo ?? "",
      render: (c) => shortDate(c.effectiveTo),
    },
  ];

  return (
    <>
      <RegisterPage<PayrollComponent>
        title="Payroll"
        label="Pay components"
        switcher={switcher}
        columns={columns}
        items={components}
        itemId={(c) => c.id}
        loading={list.status === "loading"}
        error={
          list.status === "error" ? (
            <LoadOrError
              status={list.status}
              error={list.error}
              onRetry={list.reload}
              noun="pay components"
            />
          ) : null
        }
        empty="No pay components yet. Basic, Housing, PAYE and pension are what pay is made of."
        onChanged={list.reload}
        primary={
          manage ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setCreating(true)}
            >
              New component
            </Button>
          ) : null
        }
      />
      <ComponentForm
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={() => {
          setCreating(false);
          list.reload();
        }}
      />
    </>
  );
}

// ---- Pay setup (assignments) ------------------------------------------------------

function PaySetupTab({ switcher }: { switcher: ReactNode }) {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  const { can } = useIdentity();
  const employeesQuery = useEmployees();
  const componentsQuery = useComponents();
  const [onlyCurrent, setOnlyCurrent] = useState("current");
  const [creating, setCreating] = useState(false);
  const list = useQuery(
    desktop
      ? () =>
          desktop.payroll.assignments.list({
            limit: 500,
            ...(onlyCurrent === "current" ? { onDate: today() } : {}),
          })
      : null,
    `${orgKey}:payroll:assignments:${onlyCurrent}`,
  );
  const assignments = list.data?.items ?? [];
  const manage = can("payroll.manage") && !!desktop;

  const columns: DataTableColumn<PayrollAssignment>[] = [
    {
      key: "number",
      header: "Employee no",
      width: "9rem",
      value: (a) => a.employeeNumber,
      sortable: true,
    },
    {
      key: "employee",
      header: "Employee",
      value: (a) => a.employeeName,
      sortable: true,
    },
    {
      key: "component",
      header: "Component",
      width: "14rem",
      value: (a) => `${a.code} — ${a.name}`,
    },
    {
      key: "type",
      header: "Type",
      width: "12rem",
      value: (a) => COMPONENT_TYPE_LABEL[a.componentType] ?? a.componentType,
    },
    {
      key: "amount",
      header: "Amount",
      numeric: true,
      width: "9rem",
      value: (a) => (a.percentage ? "" : a.amount),
      render: (a) => (a.percentage ? "" : money(a.amount)),
    },
    {
      key: "percentage",
      header: "Percent",
      numeric: true,
      width: "7rem",
      value: (a) => a.percentage ?? "",
      render: (a) => (a.percentage ? `${a.percentage}%` : ""),
    },
    {
      key: "from",
      header: "From",
      width: "8rem",
      value: (a) => a.effectiveFrom,
      render: (a) => shortDate(a.effectiveFrom),
    },
    {
      key: "to",
      header: "Until",
      width: "8rem",
      value: (a) => a.effectiveTo ?? "",
      render: (a) => shortDate(a.effectiveTo),
    },
  ];

  return (
    <>
      <RegisterPage<PayrollAssignment>
        title="Payroll"
        label="Pay setup"
        switcher={switcher}
        columns={columns}
        items={assignments}
        itemId={(a) => a.id}
        loading={list.status === "loading"}
        error={
          list.status === "error" ? (
            <LoadOrError
              status={list.status}
              error={list.error}
              onRetry={list.reload}
              noun="pay setup"
            />
          ) : null
        }
        empty="Nothing set up yet. Add what each employee is entitled to."
        onChanged={() => {
          list.reload();
          componentsQuery.reload();
        }}
        primary={
          manage ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setCreating(true)}
            >
              New pay setup line
            </Button>
          ) : null
        }
        filters={
          <SelectInput
            label="Show"
            hideLabel
            value={onlyCurrent}
            onChange={(v) => setOnlyCurrent(v ?? "current")}
            options={[
              { value: "current", label: "In force today" },
              { value: "all", label: "All, including ended" },
            ]}
          />
        }
      />
      <AssignmentForm
        open={creating}
        employees={employeesQuery.data?.items ?? []}
        components={componentsQuery.data?.items ?? []}
        onClose={() => setCreating(false)}
        onSaved={() => {
          setCreating(false);
          list.reload();
        }}
      />
    </>
  );
}

// ---- Payroll runs -------------------------------------------------------------------

const RUN_STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  calculated: "Calculated",
  requires_review: "Needs review",
  approved: "Approved",
  posted: "Posted",
  paid: "Paid",
  cancelled: "Cancelled",
  reversed: "Reversed",
};

const RUN_STATUS_TONES: Record<
  string,
  "neutral" | "info" | "warning" | "success"
> = {
  draft: "neutral",
  calculated: "info",
  requires_review: "warning",
  approved: "info",
  posted: "success",
  paid: "success",
  cancelled: "neutral",
  reversed: "warning",
};

function RunsTab({ switcher }: { switcher: ReactNode }) {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  const { can } = useIdentity();
  const period = useWorkingPeriod();
  const [status, setStatus] = useState<PayrollRunStatus | "all">("all");
  const [creating, setCreating] = useState(false);
  const employeesQuery = useEmployees("active");
  const list = useQuery(
    desktop
      ? () =>
          desktop.payroll.runs.list({
            limit: 200,
            fromDate: period.fromDate,
            toDate: period.toDate,
            ...(status !== "all" ? { status } : {}),
          })
      : null,
    `${orgKey}:payroll:runs:${status}:${period.fromDate}:${period.toDate}`,
  );
  const runs = list.data?.items ?? [];

  const columns: DataTableColumn<PayrollRunSummary>[] = [
    { key: "name", header: "Run", value: (r) => r.name, sortable: true },
    {
      key: "start",
      header: "From",
      width: "8rem",
      value: (r) => r.startDate,
      render: (r) => shortDate(r.startDate),
      sortable: true,
    },
    {
      key: "end",
      header: "To",
      width: "8rem",
      value: (r) => r.endDate,
      render: (r) => shortDate(r.endDate),
    },
    {
      key: "payment",
      header: "Payment date",
      width: "9rem",
      value: (r) => r.paymentDate,
      render: (r) => shortDate(r.paymentDate),
    },
    {
      key: "employees",
      header: "Employees",
      numeric: true,
      width: "7rem",
      value: (r) => r.employeeCount,
    },
    {
      key: "gross",
      header: "Gross",
      numeric: true,
      width: "10rem",
      value: (r) => r.grossEarnings,
      render: (r) => money(r.grossEarnings),
    },
    {
      key: "net",
      header: "Net pay",
      numeric: true,
      width: "10rem",
      value: (r) => r.netPay,
      render: (r) => money(r.netPay),
    },
    {
      key: "status",
      header: "Status",
      width: "9rem",
      value: (r) => r.status,
      render: (r) => (
        <StatusBadge tone={RUN_STATUS_TONES[r.status] ?? "neutral"}>
          {RUN_STATUS_LABEL[r.status] ?? r.status}
        </StatusBadge>
      ),
    },
  ];

  return (
    <>
      <RegisterPage<PayrollRunSummary>
        title="Payroll"
        label="Payroll runs"
        switcher={switcher}
        columns={columns}
        items={runs}
        itemId={(r) => r.id}
        loading={list.status === "loading"}
        error={
          list.status === "error" ? (
            <LoadOrError
              status={list.status}
              error={list.error}
              onRetry={list.reload}
              noun="payroll runs"
            />
          ) : null
        }
        empty={`No payroll runs from ${shortDate(period.fromDate)} to ${shortDate(period.toDate)}.`}
        onOpen={(r) => navigate(recordRoute("payroll", r.id))}
        onChanged={list.reload}
        primary={
          can("payroll.manage") ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => setCreating(true)}
            >
              New run…
            </Button>
          ) : null
        }
        filters={
          <SelectInput
            label="Status"
            hideLabel
            value={status}
            onChange={(v) =>
              setStatus((v ?? "all") as PayrollRunStatus | "all")
            }
            options={[
              { value: "all", label: "All statuses" },
              { value: "draft", label: "Draft" },
              { value: "calculated", label: "Calculated" },
              { value: "requires_review", label: "Needs review" },
              { value: "approved", label: "Approved" },
              { value: "posted", label: "Posted" },
            ]}
          />
        }
        status={
          <span>
            {shortDate(period.fromDate)} to {shortDate(period.toDate)}
          </span>
        }
      />
      <NewRunDialog
        open={creating}
        employees={employeesQuery.data?.items ?? []}
        onClose={() => setCreating(false)}
        onCreated={(id) => {
          setCreating(false);
          list.reload();
          navigate(recordRoute("payroll", id));
        }}
      />
    </>
  );
}
