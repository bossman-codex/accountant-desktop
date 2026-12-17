import {
  isVersionConflict,
  useEditSnapshot,
  VersionConflictNotice,
} from "../../master-data/version-conflict";
import { useEffect, useMemo, useState } from "react";
import type {
  Employee,
  EmployeeInput,
  PayrollAssignmentInput,
  PayrollComponent,
  PayrollComponentInput,
} from "../../../shared/payroll.types";
import { Button } from "../../components/Button";
import { InlineNotice } from "../../components/InlineNotice";
import { DateInput } from "../../ui/DateInput";
import { DecimalInput } from "../../ui/DecimalInput";
import { Dialog } from "../../ui/Dialog";
import { EntityPicker } from "../../ui/EntityPicker";
import { MoneyInput } from "../../ui/MoneyInput";
import { SelectInput } from "../../ui/SelectInput";
import { TextInput } from "../../ui/TextInput";
import { FormActions, FormRow, FormSection } from "../../ui/form/FormLayout";
import { useDecimalField, useSubmitGuard } from "../../ui/form/hooks";
import { describeMasterDataError } from "../../master-data/errors";
import { isZero, today } from "../../books/format";
import { useDesktop, useReferenceData } from "../../books/hooks";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Payroll entry forms. Employees, pay components and pay setup are typed into
 * structured forms, one record at a time; the tables behind them review what
 * has been saved. The desktop never works out pay — these forms only say what
 * each person is entitled to.
 */

// ---- Employee ----------------------------------------------------------------
export function EmployeeForm({
  open,
  employee,
  onClose,
  onSaved,
  onRefresh,
}: {
  open: boolean;
  /** Present when editing an existing person; the person as currently shown. */
  employee?: Employee | null;
  onClose: () => void;
  onSaved: () => void;
  /** Refetch quietly (after a save was refused as outdated). */
  onRefresh?: () => void;
}) {
  const desktop = useDesktop();
  const editing = Boolean(employee);
  // The person as they were when the dialog opened; live refreshes of the
  // list behind the dialog never overwrite what is being typed.
  const snapshot = useEditSnapshot(open, employee ?? undefined, onRefresh);
  const start =
    snapshot.base?.id === employee?.id ? snapshot.base : (employee ?? undefined);
  const [employeeNumber, setEmployeeNumber] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [hireDate, setHireDate] = useState(today());
  const [terminationDate, setTerminationDate] = useState("");
  const [status, setStatus] = useState<"active" | "inactive" | "terminated">(
    "active",
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const { pending, run } = useSubmitGuard();

  useEffect(() => {
    if (!open) return;
    const employee = start;
    setEmployeeNumber(employee?.employeeNumber ?? "");
    setFirstName(employee?.firstName ?? "");
    setLastName(employee?.lastName ?? "");
    setEmail(employee?.email ?? "");
    setPhone(employee?.phone ?? "");
    setHireDate(employee?.hireDate ?? today());
    setTerminationDate(employee?.terminationDate ?? "");
    setStatus(employee?.employmentStatus ?? "active");
    setErrors({});
    setFailure(null);
  }, [open, start]);

  const submit = () => {
    const next: Record<string, string> = {};
    if (!editing && employeeNumber.trim() === "")
      next.employeeNumber = "Enter the employee number.";
    if (firstName.trim() === "") next.firstName = "Enter the first name.";
    if (lastName.trim() === "") next.lastName = "Enter the last name.";
    if (!hireDate) next.hireDate = "Choose the hire date.";
    if (email.trim() !== "" && !EMAIL.test(email.trim()))
      next.email = "Enter a valid email address, or leave it empty.";
    if (terminationDate && hireDate && terminationDate < hireDate)
      next.terminationDate =
        "The termination date cannot be before the hire date.";
    setErrors(next);
    setFailure(null);
    if (Object.keys(next).length || !desktop) return;
    const common = {
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim() || null,
      phone: phone.trim() || null,
      hireDate,
      terminationDate: terminationDate || null,
      employmentStatus: status,
    };
    run(async () => {
      const result = employee
        ? await desktop.payroll.employees.update({
            id: employee.id,
            changes: { ...common, version: snapshot.version },
          })
        : await desktop.payroll.employees.create({
            employeeNumber: employeeNumber.trim(),
            ...common,
          } satisfies EmployeeInput);
      if (!result.ok && employee && isVersionConflict(result.error))
        return snapshot.markConflict();
      if (!result.ok) return setFailure(describeMasterDataError(result.error));
      onSaved();
    });
  };

  return (
    <Dialog
      open={open}
      onClose={pending ? () => undefined : onClose}
      title={editing ? "Edit employee" : "New employee"}
      size="md"
      closeOnEscape={!pending}
      dismissible
    >
      <div className="dialog-form">
        {snapshot.conflict ? (
          <VersionConflictNotice
            noun="employee"
            waiting={snapshot.waiting}
            onReload={snapshot.reload}
          />
        ) : failure ? (
          <InlineNotice tone="danger" title={failure} />
        ) : null}
        <FormSection title="Person">
          <FormRow columns={2}>
            <TextInput
              label="Employee number"
              value={employeeNumber}
              onChange={setEmployeeNumber}
              required={!editing}
              disabled={editing || pending}
              maxLength={50}
              error={errors.employeeNumber ?? null}
              {...(editing ? { help: "Set when the employee was added." } : {})}
            />
            <SelectInput
              label="Status"
              value={status}
              onChange={(value) =>
                setStatus((value ?? "active") as typeof status)
              }
              disabled={pending}
              options={[
                { value: "active", label: "Active" },
                { value: "inactive", label: "Inactive" },
                { value: "terminated", label: "Terminated" },
              ]}
            />
          </FormRow>
          <FormRow columns={2}>
            <TextInput
              label="First name"
              value={firstName}
              onChange={setFirstName}
              required
              disabled={pending}
              maxLength={100}
              error={errors.firstName ?? null}
            />
            <TextInput
              label="Last name"
              value={lastName}
              onChange={setLastName}
              required
              disabled={pending}
              maxLength={100}
              error={errors.lastName ?? null}
            />
          </FormRow>
        </FormSection>
        <FormSection title="Contact and dates">
          <FormRow columns={2}>
            <TextInput
              label="Email"
              value={email}
              onChange={setEmail}
              type="email"
              disabled={pending}
              maxLength={254}
              error={errors.email ?? null}
            />
            <TextInput
              label="Phone"
              value={phone}
              onChange={setPhone}
              disabled={pending}
              maxLength={50}
            />
          </FormRow>
          <FormRow columns={2}>
            <DateInput
              label="Hire date"
              value={hireDate}
              onChange={setHireDate}
              required
              disabled={pending}
              error={errors.hireDate ?? null}
              className="field--narrow"
            />
            <DateInput
              label="Termination date"
              value={terminationDate}
              onChange={setTerminationDate}
              disabled={pending}
              error={errors.terminationDate ?? null}
              className="field--narrow"
              help="Leave empty while the employee is still with the company."
            />
          </FormRow>
        </FormSection>
        <FormActions>
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={submit}
            disabled={pending}
          >
            {pending ? "Saving…" : editing ? "Save changes" : "Add employee"}
          </Button>
        </FormActions>
      </div>
    </Dialog>
  );
}

// ---- Pay component -------------------------------------------------------------
export function ComponentForm({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const desktop = useDesktop();
  const refs = useReferenceData({ accounts: true });
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [componentType, setComponentType] =
    useState<PayrollComponentInput["componentType"]>("earning");
  const [calculationType, setCalculationType] =
    useState<PayrollComponentInput["calculationType"]>("fixed_amount");
  const [statutory, setStatutory] = useState("no");
  const [effectiveFrom, setEffectiveFrom] = useState(today());
  const [effectiveTo, setEffectiveTo] = useState("");
  const [expenseAccountId, setExpenseAccountId] = useState<string | null>(null);
  const [liabilityAccountId, setLiabilityAccountId] = useState<string | null>(
    null,
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const { pending, run } = useSubmitGuard();

  useEffect(() => {
    if (!open) return;
    setCode("");
    setName("");
    setComponentType("earning");
    setCalculationType("fixed_amount");
    setStatutory("no");
    setEffectiveFrom(today());
    setEffectiveTo("");
    setExpenseAccountId(null);
    setLiabilityAccountId(null);
    setErrors({});
    setFailure(null);
  }, [open]);

  const submit = () => {
    const next: Record<string, string> = {};
    if (code.trim() === "")
      next.code = "Enter a short code, for example BASIC.";
    if (name.trim() === "") next.name = "Enter the name shown on payslips.";
    if (!effectiveFrom)
      next.effectiveFrom = "Choose the date this comes into force.";
    if (effectiveTo && effectiveFrom && effectiveTo < effectiveFrom)
      next.effectiveTo = "The end date cannot be before the start date.";
    setErrors(next);
    setFailure(null);
    if (Object.keys(next).length || !desktop) return;
    const input: PayrollComponentInput = {
      code: code.trim().toUpperCase(),
      name: name.trim(),
      componentType,
      calculationType,
      isStatutory: statutory === "yes",
      effectiveFrom,
      effectiveTo: effectiveTo || null,
      expenseAccountId,
      liabilityAccountId,
    };
    run(async () => {
      const result = await desktop.payroll.components.create(input);
      if (!result.ok) return setFailure(describeMasterDataError(result.error));
      onSaved();
    });
  };

  return (
    <Dialog
      open={open}
      onClose={pending ? () => undefined : onClose}
      title="New pay component"
      size="md"
      closeOnEscape={!pending}
      dismissible
    >
      <div className="dialog-form">
        {failure ? <InlineNotice tone="danger" title={failure} /> : null}
        <FormSection title="Component">
          <FormRow columns={2}>
            <TextInput
              label="Code"
              value={code}
              onChange={setCode}
              required
              disabled={pending}
              maxLength={50}
              error={errors.code ?? null}
            />
            <TextInput
              label="Name"
              value={name}
              onChange={setName}
              required
              disabled={pending}
              maxLength={200}
              error={errors.name ?? null}
            />
          </FormRow>
          <FormRow columns={3}>
            <SelectInput
              label="Type"
              value={componentType}
              onChange={(value) =>
                setComponentType(
                  (value ??
                    "earning") as PayrollComponentInput["componentType"],
                )
              }
              disabled={pending}
              options={[
                { value: "earning", label: "Earning" },
                { value: "deduction", label: "Deduction (employee)" },
                {
                  value: "employee_contribution",
                  label: "Employee contribution",
                },
                {
                  value: "employer_contribution",
                  label: "Employer contribution",
                },
              ]}
            />
            <SelectInput
              label="Worked out as"
              value={calculationType}
              onChange={(value) =>
                setCalculationType(
                  (value ??
                    "fixed_amount") as PayrollComponentInput["calculationType"],
                )
              }
              disabled={pending}
              options={[
                { value: "fixed_amount", label: "Fixed amount" },
                { value: "percentage", label: "Percentage" },
              ]}
            />
            <SelectInput
              label="Statutory"
              value={statutory}
              onChange={(value) => setStatutory(value ?? "no")}
              disabled={pending}
              options={[
                { value: "no", label: "No" },
                { value: "yes", label: "Yes" },
              ]}
            />
          </FormRow>
          <FormRow columns={2}>
            <DateInput
              label="In force from"
              value={effectiveFrom}
              onChange={setEffectiveFrom}
              required
              disabled={pending}
              error={errors.effectiveFrom ?? null}
              className="field--narrow"
            />
            <DateInput
              label="Until"
              value={effectiveTo}
              onChange={setEffectiveTo}
              disabled={pending}
              error={errors.effectiveTo ?? null}
              className="field--narrow"
            />
          </FormRow>
        </FormSection>
        <FormSection
          title="Where it posts"
          description="Leave empty to use the company's payroll defaults."
        >
          <FormRow columns={2}>
            <EntityPicker
              label="Expense account"
              value={expenseAccountId}
              options={refs.accountOptions}
              onChange={setExpenseAccountId}
              placeholder="Optional"
              disabled={pending}
              loading={refs.loading}
              emptyState="No matching account"
            />
            <EntityPicker
              label="Liability account"
              value={liabilityAccountId}
              options={refs.accountOptions}
              onChange={setLiabilityAccountId}
              placeholder="Optional"
              disabled={pending}
              loading={refs.loading}
              emptyState="No matching account"
            />
          </FormRow>
        </FormSection>
        <FormActions>
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={submit}
            disabled={pending}
          >
            {pending ? "Saving…" : "Add component"}
          </Button>
        </FormActions>
      </div>
    </Dialog>
  );
}

// ---- Pay setup (assignment) ------------------------------------------------------
export function AssignmentForm({
  open,
  employees,
  components,
  onClose,
  onSaved,
}: {
  open: boolean;
  employees: readonly {
    id: string;
    employeeNumber: string;
    firstName: string;
    lastName: string;
  }[];
  components: readonly PayrollComponent[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const desktop = useDesktop();
  const [employeeId, setEmployeeId] = useState<string | null>(null);
  const [componentId, setComponentId] = useState<string | null>(null);
  const [baseComponentId, setBaseComponentId] = useState<string | null>(null);
  const [effectiveFrom, setEffectiveFrom] = useState(today());
  const [effectiveTo, setEffectiveTo] = useState("");
  const amount = useDecimalField();
  const percentage = useDecimalField();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const { pending, run } = useSubmitGuard();

  useEffect(() => {
    if (!open) return;
    setEmployeeId(null);
    setComponentId(null);
    setBaseComponentId(null);
    setEffectiveFrom(today());
    setEffectiveTo("");
    amount.reset();
    percentage.reset();
    setErrors({});
    setFailure(null);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const component = components.find((c) => c.id === componentId) ?? null;
  const isPercentage = component?.calculationType === "percentage";
  const employeeOptions = useMemo(
    () =>
      employees.map((e) => ({
        id: e.id,
        label: `${e.firstName} ${e.lastName}`,
        secondary: e.employeeNumber,
      })),
    [employees],
  );
  const componentOptions = useMemo(
    () => components.map((c) => ({ id: c.id, label: `${c.code} — ${c.name}` })),
    [components],
  );

  const submit = () => {
    const next: Record<string, string> = {};
    if (!employeeId) next.employeeId = "Choose the employee.";
    if (!componentId) next.componentId = "Choose the pay component.";
    if (isPercentage) {
      if (percentage.error || !percentage.value)
        next.percentage = "Enter the percentage.";
      if (!baseComponentId)
        next.baseComponentId = "Choose the component this is a percentage of.";
      else if (baseComponentId === componentId)
        next.baseComponentId = "A component cannot be a percentage of itself.";
    } else if (amount.error || !amount.value || isZero(amount.value)) {
      next.amount = "Enter an amount greater than zero.";
    }
    if (!effectiveFrom) next.effectiveFrom = "Choose the date this starts.";
    if (effectiveTo && effectiveFrom && effectiveTo < effectiveFrom)
      next.effectiveTo = "The end date cannot be before the start date.";
    setErrors(next);
    setFailure(null);
    if (Object.keys(next).length || !desktop || !employeeId || !componentId)
      return;
    const input: PayrollAssignmentInput = {
      employeeId,
      componentId,
      amount: isPercentage ? "0" : (amount.value ?? "0"),
      percentage: isPercentage ? percentage.value : null,
      baseComponentId: isPercentage ? baseComponentId : null,
      roundingMode: null,
      effectiveFrom,
      effectiveTo: effectiveTo || null,
    };
    run(async () => {
      const result = await desktop.payroll.assignments.create(input);
      if (!result.ok) return setFailure(describeMasterDataError(result.error));
      onSaved();
    });
  };

  return (
    <Dialog
      open={open}
      onClose={pending ? () => undefined : onClose}
      title="New pay setup line"
      size="md"
      closeOnEscape={!pending}
      dismissible
    >
      <div className="dialog-form">
        {failure ? <InlineNotice tone="danger" title={failure} /> : null}
        <FormSection title="Who and what">
          <FormRow columns={2}>
            <EntityPicker
              label="Employee"
              value={employeeId}
              options={employeeOptions}
              onChange={setEmployeeId}
              placeholder="Name or number"
              required
              disabled={pending}
              error={errors.employeeId ?? null}
              emptyState="No matching employee"
            />
            <EntityPicker
              label="Pay component"
              value={componentId}
              options={componentOptions}
              onChange={(id) => {
                setComponentId(id);
                setErrors({});
              }}
              placeholder="Code or name"
              required
              disabled={pending}
              error={errors.componentId ?? null}
              emptyState="No matching component"
            />
          </FormRow>
        </FormSection>
        <FormSection
          title="Entitlement"
          description={
            isPercentage
              ? "This component is worked out as a percentage of another."
              : "A fixed amount each pay run."
          }
        >
          <FormRow columns={2}>
            {isPercentage ? (
              <>
                <DecimalInput
                  label="Percentage"
                  value={percentage.text}
                  onChange={percentage.onChange}
                  error={errors.percentage ?? percentage.error}
                  scale={6}
                  required
                  disabled={pending}
                  className="field--narrow"
                />
                <EntityPicker
                  label="Percentage of"
                  value={baseComponentId}
                  options={componentOptions.filter(
                    (option) => option.id !== componentId,
                  )}
                  onChange={setBaseComponentId}
                  placeholder="Component"
                  required
                  disabled={pending}
                  error={errors.baseComponentId ?? null}
                  emptyState="No matching component"
                />
              </>
            ) : (
              <MoneyInput
                label="Amount"
                value={amount.text}
                onChange={amount.onChange}
                error={errors.amount ?? amount.error}
                required
                disabled={pending}
                className="field--narrow"
              />
            )}
          </FormRow>
          <FormRow columns={2}>
            <DateInput
              label="From"
              value={effectiveFrom}
              onChange={setEffectiveFrom}
              required
              disabled={pending}
              error={errors.effectiveFrom ?? null}
              className="field--narrow"
            />
            <DateInput
              label="Until"
              value={effectiveTo}
              onChange={setEffectiveTo}
              disabled={pending}
              error={errors.effectiveTo ?? null}
              className="field--narrow"
            />
          </FormRow>
        </FormSection>
        <FormActions>
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={pending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={submit}
            disabled={pending}
          >
            {pending ? "Saving…" : "Add line"}
          </Button>
        </FormActions>
      </div>
    </Dialog>
  );
}
