import { useState } from "react";
import type { AccountingPeriod } from "../../shared/master-data.types";
import type { Employee } from "../../shared/payroll.types";
import { Button } from "../components/Button";
import { InlineNotice } from "../components/InlineNotice";
import { DateInput } from "../ui/DateInput";
import { Dialog } from "../ui/Dialog";
import { SelectInput } from "../ui/SelectInput";
import { TextInput } from "../ui/TextInput";
import { describeMasterDataError } from "../master-data/errors";
import { monthBounds, today } from "../books/format";
import { useDesktop, useOrgKey, useQuery } from "../books/hooks";

/**
 * Starts a payroll run: the period it covers, when it is paid, and who is in
 * it. Nothing is calculated here; the run is created as a draft and the API
 * works out the figures when it is calculated.
 */
export function NewRunDialog({
  open,
  employees,
  onClose,
  onCreated,
}: {
  open: boolean;
  employees: readonly Employee[];
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const desktop = useDesktop();
  const orgKey = useOrgKey();
  const bounds = monthBounds(today());
  const [name, setName] = useState("");
  const [start, setStart] = useState(bounds.fromDate);
  const [end, setEnd] = useState(bounds.toDate);
  const [payment, setPayment] = useState(bounds.toDate);
  const [frequency, setFrequency] = useState("monthly");
  const [periodId, setPeriodId] = useState<string | null>(null);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const periods = useQuery(
    desktop && open ? () => desktop.periods.list({ limit: 100 }) : null,
    `${orgKey}:payroll:periods:${open}`,
  );
  const openPeriods = (periods.data?.items ?? []).filter(
    (p: AccountingPeriod) => p.status !== "closed",
  );
  const period =
    periodId ??
    openPeriods.find((p) => p.startDate <= end && p.endDate >= end)?.id ??
    openPeriods[0]?.id ??
    null;
  const included = employees.filter((e) => !excluded.has(e.id));

  const toggle = (id: string) =>
    setExcluded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const create = async () => {
    if (!desktop || !period || !name.trim() || included.length === 0) return;
    setBusy(true);
    setError(null);
    const result = await desktop.payroll.runs.create({
      name: name.trim(),
      accountingPeriodId: period,
      periodStart: start,
      periodEnd: end,
      paymentDate: payment,
      currencyCode: "NGN",
      frequency: frequency as "monthly" | "weekly" | "biweekly" | "custom",
      employeeIds: included.map((e) => e.id),
    });
    setBusy(false);
    if (!result.ok) return setError(describeMasterDataError(result.error));
    onCreated(result.data.id);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New payroll run"
      description="The run is created as a draft. Calculating it works out gross, statutory deductions and net pay from the pay setup and the verified rules."
      dismissible
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => void create()}
            disabled={busy || !name.trim() || !period || included.length === 0}
          >
            Create draft run
          </Button>
        </>
      }
    >
      <div className="identity-form">
        {error ? <InlineNotice tone="danger" title={error} /> : null}
        <TextInput
          label="Run name"
          value={name}
          onChange={setName}
          required
          maxLength={200}
          placeholder="September salaries"
        />
        <div className="payroll-run-dates">
          <DateInput
            label="Period from"
            value={start}
            onChange={(v) => v && setStart(v)}
            required
          />
          <DateInput
            label="Period to"
            value={end}
            onChange={(v) => v && setEnd(v)}
            required
          />
          <DateInput
            label="Payment date"
            value={payment}
            onChange={(v) => v && setPayment(v)}
            required
          />
        </div>
        <SelectInput
          label="Frequency"
          value={frequency}
          onChange={(v) => setFrequency(v ?? "monthly")}
          options={[
            { value: "monthly", label: "Monthly" },
            { value: "biweekly", label: "Every two weeks" },
            { value: "weekly", label: "Weekly" },
            { value: "custom", label: "One-off" },
          ]}
        />
        <SelectInput
          label="Accounting period"
          value={period ?? ""}
          onChange={(v) => setPeriodId(v ?? null)}
          options={openPeriods.map((p) => ({
            value: p.id,
            label: `${p.name} (${p.startDate} to ${p.endDate})`,
          }))}
          help={
            openPeriods.length
              ? undefined
              : "No open accounting period. Create one under Setup first."
          }
        />
        <fieldset className="payroll-people">
          <legend>
            Employees in this run ({included.length} of {employees.length})
          </legend>
          {employees.length === 0 ? (
            <p className="books-hint">No active employees yet.</p>
          ) : null}
          <div className="payroll-people__list">
            {employees.map((employee) => (
              <label key={employee.id} className="payroll-people__item">
                <input
                  type="checkbox"
                  checked={!excluded.has(employee.id)}
                  onChange={() => toggle(employee.id)}
                />
                <span>
                  {employee.employeeNumber} — {employee.firstName}{" "}
                  {employee.lastName}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </Dialog>
  );
}
