import { useState } from "react";
import type { ApiError } from "../../shared/ipc.types";
import type {
  PayrollEmployeeResult,
  Payslip,
} from "../../shared/payroll.types";
import { useIdentity } from "../app/identity";
import { moduleRoute, navigate, recordRoute } from "../app/router";
import { Button } from "../components/Button";
import { InlineNotice } from "../components/InlineNotice";
import { StatusBadge } from "../components/StatusBadge";
import { DateInput } from "../ui/DateInput";
import { Dialog } from "../ui/Dialog";
import { RecordHeader } from "../ui/RecordHeader";
import { TextInput } from "../ui/TextInput";
import { StatementGrid } from "../ui/statement/StatementGrid";

/** Height left for a statement under the top bar, page header and toolbar. */
const STATEMENT_HEIGHT = "max(320px, calc(100vh - 206px))";
import type { StatementColumn, StatementRow } from "../ui/statement/types";
import { ErrorNotice, LoadOrError } from "../books/components";
import { money, shortDate, today } from "../books/format";
import { useDesktop, useQuery } from "../books/hooks";

const STATUS_TONE: Record<
  string,
  "neutral" | "info" | "success" | "warning" | "danger"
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
const STATUS_LABEL: Record<string, string> = {
  draft: "Draft",
  calculated: "Calculated",
  requires_review: "Needs review",
  approved: "Approved",
  posted: "Posted",
  paid: "Paid",
  cancelled: "Cancelled",
  reversed: "Reversed",
};

const money4 = (key: string, header: string, width = 140): StatementColumn => ({
  key,
  header,
  type: "money",
  scale: 4,
  allowNegative: true,
  width,
  total: true,
});

const COLUMNS: StatementColumn[] = [
  { key: "number", header: "Employee no", type: "text", width: 120 },
  { key: "name", header: "Employee", type: "text", width: 220 },
  money4("gross", "Gross earnings"),
  money4("statutory", "Statutory deductions"),
  money4("deductions", "Other deductions"),
  money4("contributions", "Employee contributions"),
  money4("employer", "Employer contributions"),
  money4("net", "Net pay"),
  { key: "review", header: "Needs review", type: "text", width: 260 },
];

const resultRow = (result: PayrollEmployeeResult): StatementRow => ({
  id: result.employeeId,
  cells: {
    number: result.context.employee.employeeNumber,
    name: `${result.context.employee.firstName} ${result.context.employee.lastName}`,
    gross: result.grossEarnings,
    statutory: result.statutoryDeductions ?? "",
    deductions: result.employeeDeductions,
    contributions: result.employeeContributions,
    employer: result.employerContributions,
    net: result.netPay ?? "",
    review: result.requiresReview ? result.reviewReasons.join("; ") : "",
  },
});

/**
 * One payroll run: what the engine calculated for each employee, and the steps
 * that move it on. Every figure is read-only here. A figure that looks wrong is
 * changed in Pay setup and the run is calculated again.
 */
export function PayrollRunWorkspace({ runId }: { runId: string }) {
  const desktop = useDesktop();
  const { can } = useIdentity();
  const query = useQuery(
    desktop ? () => desktop.payroll.runs.get(runId) : null,
    `payroll:run:${runId}`,
  );
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiError | string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);
  const [reason, setReason] = useState("");
  const [posting, setPosting] = useState(false);
  const [postingDate, setPostingDate] = useState(today());
  const [payslip, setPayslip] = useState<Payslip | null>(null);
  const back = () => navigate(moduleRoute("payroll"));
  const manage = can("payroll.manage");

  if (query.status !== "ready" || !query.data)
    return (
      <div className="page">
        <RecordHeader
          title="Payroll run"
          back={{ label: "Payroll", onSelect: back }}
        />
        <div className="books-body">
          <LoadOrError
            status={query.status}
            error={query.error}
            onRetry={query.reload}
            noun="payroll run"
          />
        </div>
      </div>
    );

  const run = query.data;
  const result = run.result;
  const employees = result?.employees ?? [];
  const reviewing = employees.filter((e) => e.requiresReview);

  const act = async (
    work: () => Promise<
      { ok: true; data: unknown } | { ok: false; error: ApiError }
    >,
    done: string,
  ) => {
    if (!desktop || busy) return;
    setBusy(true);
    setFailure(null);
    const outcome = await work();
    setBusy(false);
    if (!outcome.ok) return setFailure(outcome.error);
    setNotice(done);
    query.reload();
  };

  const openPayslip = async (employeeId: string) => {
    if (!desktop) return;
    const outcome = await desktop.payroll.runs.payslip({ runId, employeeId });
    if (!outcome.ok) return setFailure(outcome.error);
    setPayslip(outcome.data);
  };

  return (
    <div className="page">
      <RecordHeader
        title={run.name}
        subtitle={`${shortDate(run.periodStart)} to ${shortDate(run.periodEnd)} · paid ${shortDate(run.paymentDate)}`}
        status={
          <StatusBadge tone={STATUS_TONE[run.status] ?? "neutral"}>
            {STATUS_LABEL[run.status] ?? run.status}
          </StatusBadge>
        }
        back={{ label: "Payroll", onSelect: back }}
        meta={
          <span className="books-meta">
            {employees.length} employee{employees.length === 1 ? "" : "s"}
            {run.journalId ? (
              <>
                {" "}
                ·{" "}
                <a href={recordRoute("journal", run.journalId)}>Open journal</a>
              </>
            ) : null}
            {run.reversalJournalId ? (
              <>
                {" "}
                ·{" "}
                <a href={recordRoute("journal", run.reversalJournalId)}>
                  Reversal journal
                </a>
              </>
            ) : null}
          </span>
        }
        actions={
          manage ? (
            <div className="record-toolbar">
              {["draft", "calculated", "requires_review"].includes(
                run.status,
              ) ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    void act(
                      () => desktop!.payroll.runs.calculate(runId),
                      "Calculated.",
                    )
                  }
                >
                  {run.status === "draft" ? "Calculate" : "Calculate again"}
                </Button>
              ) : null}
              {run.status === "calculated" && !result?.requiresReview ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => setApproving(true)}
                >
                  Approve…
                </Button>
              ) : null}
              {run.status === "approved" ? (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={busy}
                  onClick={() => setPosting(true)}
                >
                  Post to ledger…
                </Button>
              ) : null}
            </div>
          ) : undefined
        }
      />
      <div className="books-body">
        {notice ? (
          <InlineNotice
            tone="info"
            title={notice}
            actions={
              <Button variant="ghost" size="sm" onClick={() => setNotice(null)}>
                Dismiss
              </Button>
            }
          />
        ) : null}
        {failure ? (
          <ErrorNotice error={failure} onDismiss={() => setFailure(null)} />
        ) : null}
        {result?.reviewReasons.length ? (
          <InlineNotice
            tone="warning"
            title={`This run needs attention: ${result.reviewReasons.join("; ")}`}
          />
        ) : null}
        {!result ? (
          <InlineNotice
            tone="info"
            title="Not calculated yet. Calculating works out each employee's pay from the pay setup and the verified statutory rules."
          />
        ) : null}
        <StatementGrid
          label="Payroll run results"
          columns={COLUMNS}
          rows={employees.map(resultRow)}
          height={STATEMENT_HEIGHT}
          onOpenRow={(row) => void openPayslip(row.id)}
          rowErrors={Object.fromEntries(
            reviewing.map((e) => [
              e.employeeId,
              e.reviewReasons.join("; ") || "Needs review.",
            ]),
          )}
          emptyMessage="Nothing calculated yet."
          status={
            <>
              <span>Double-click an employee for the payslip.</span>
              {reviewing.length ? (
                <span className="sheet__status-errors">
                  {reviewing.length === 1
                    ? "1 employee needs review"
                    : `${reviewing.length} employees need review`}
                </span>
              ) : result ? (
                <span className="sheet__status-ok">
                  Net pay {money(result.netPay ?? "0")}
                </span>
              ) : null}
            </>
          }
        />
      </div>
      <Dialog
        open={approving}
        onClose={() => setApproving(false)}
        title="Approve this payroll run"
        description="Approval is recorded with your reason. Once approved, the run can be posted to the ledger."
        dismissible
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setApproving(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={busy || !reason.trim()}
              onClick={() =>
                void act(
                  () =>
                    desktop!.payroll.runs.approve({
                      id: runId,
                      reason: reason.trim(),
                    }),
                  "Approved.",
                ).then(() => setApproving(false))
              }
            >
              Approve
            </Button>
          </>
        }
      >
        <div className="identity-form">
          <TextInput
            label="Reason"
            value={reason}
            onChange={setReason}
            required
            maxLength={2000}
          />
        </div>
      </Dialog>
      <Dialog
        open={posting}
        onClose={() => setPosting(false)}
        title="Post payroll to the ledger"
        description="Posting creates the payroll journal. A posted run is corrected by a reversal, never by editing."
        dismissible
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setPosting(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() =>
                void act(
                  () => desktop!.payroll.runs.post({ id: runId, postingDate }),
                  "Posted to the ledger.",
                ).then(() => setPosting(false))
              }
            >
              Post
            </Button>
          </>
        }
      >
        <div className="identity-form">
          <DateInput
            label="Posting date"
            value={postingDate}
            onChange={(v) => v && setPostingDate(v)}
            required
          />
        </div>
      </Dialog>
      <Dialog
        open={!!payslip}
        onClose={() => setPayslip(null)}
        title={
          payslip
            ? `${payslip.employee.employeeNumber} — ${payslip.employee.firstName} ${payslip.employee.lastName}`
            : "Payslip"
        }
        description={
          payslip
            ? `${shortDate(payslip.periodStart)} to ${shortDate(payslip.periodEnd)}`
            : undefined
        }
        dismissible
        size="md"
        footer={
          <Button variant="secondary" onClick={() => setPayslip(null)}>
            Close
          </Button>
        }
      >
        {payslip ? (
          <table className="ledger-table" aria-label="Payslip lines">
            <thead>
              <tr>
                <th>Code</th>
                <th>Item</th>
                <th>Type</th>
                <th className="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {payslip.lines.map((line) => (
                <tr key={`${line.code}-${line.name}`}>
                  <td>{line.code}</td>
                  <td>{line.name}</td>
                  <td>{line.type.replace(/_/g, " ")}</td>
                  <td className="num">{money(line.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}>Gross earnings</td>
                <td className="num">{money(payslip.grossEarnings)}</td>
              </tr>
              <tr>
                <td colSpan={3}>Statutory deductions</td>
                <td className="num">
                  {money(payslip.statutoryDeductions ?? "0")}
                </td>
              </tr>
              <tr>
                <td colSpan={3}>Net pay</td>
                <td className="num">{money(payslip.netPay ?? "0")}</td>
              </tr>
            </tfoot>
          </table>
        ) : null}
      </Dialog>
    </div>
  );
}
