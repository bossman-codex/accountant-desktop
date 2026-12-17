import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { BankAccount } from "../../shared/master-data.types";
import type {
  Direction,
  StatementImportLine,
} from "../../shared/reconciliation.types";
import { Button } from "../components/Button";
import { InlineNotice } from "../components/InlineNotice";
import { money, subtract, sum, shortDate, isZero } from "../books/format";
import { DateInput } from "../ui/DateInput";
import { MoneyInput } from "../ui/MoneyInput";
import { SelectInput } from "../ui/SelectInput";
import { TextInput } from "../ui/TextInput";
import {
  FormActions,
  FormPage,
  FormRow,
  FormSection,
} from "../ui/form/FormLayout";
import { useUnsavedGuard } from "../ui/form/hooks";
import { LineItemForm, LineItemTable } from "../ui/form/LineItems";
import { useDesktop } from "../master-data/hooks";
import {
  describeReconciliationError,
  directionLabel,
  importErrorText,
} from "./reconciliation-labels";

/** The service accepts at most this many lines in one statement. */
export const MAX_STATEMENT_LINES = 100;

const DIRECTION_OPTIONS = [
  { value: "inflow", label: "Money in" },
  { value: "outflow", label: "Money out" },
];

interface Draft {
  transactionDate: string;
  description: string;
  reference: string;
  externalTransactionId: string;
  direction: Direction | null;
  amount: string;
}
const EMPTY_DRAFT: Draft = {
  transactionDate: "",
  description: "",
  reference: "",
  externalTransactionId: "",
  direction: null,
  amount: "",
};

/** Net movement of the lines: money in positive, money out negative. */
export function statementMovement(lines: readonly StatementImportLine[]) {
  return sum(
    lines.map((l) => (l.direction === "inflow" ? l.amount : `-${l.amount}`)),
  );
}

/**
 * Enters one bank statement exactly as the bank printed it: its period, its
 * opening and closing balances and every line. The statement is the bank's
 * evidence; importing it creates no accounting entries. A full form page, like
 * every other multi-line entry: a statement can run to 100 lines.
 */
export function StatementImportForm({
  bankAccount,
  onCancel,
  onImported,
}: {
  bankAccount: BankAccount;
  onCancel: () => void;
  onImported: (summary: { lines: number; needsReview: number }) => void;
}) {
  const desktop = useDesktop();
  const [reference, setReference] = useState("");
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [opening, setOpening] = useState({ text: "", value: null as string | null });
  const [closing, setClosing] = useState({ text: "", value: null as string | null });
  const [lines, setLines] = useState<StatementImportLine[]>([]);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [amountText, setAmountText] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  // A fresh amount box after each line, so an emptied box isn't flagged as an error.
  const [amountKey, setAmountKey] = useState(0);
  const [lineError, setLineError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string[] | null>(null);
  const [pending, setPending] = useState(false);
  const requestId = useRef<string>("");
  const inFlight = useRef(false);

  // A retry of exactly the same statement reuses its request id, so a lost
  // response can never import the statement twice. Any change is a new import.
  const content = JSON.stringify([reference, periodStart, periodEnd, opening.value, closing.value, lines]);
  useEffect(() => {
    requestId.current = crypto.randomUUID();
  }, [content]);

  const dirty =
    reference.trim() !== "" ||
    periodStart !== "" ||
    periodEnd !== "" ||
    opening.text !== "" ||
    closing.text !== "" ||
    lines.length > 0 ||
    draft.description.trim() !== "" ||
    amountText !== "";
  const guard = useUnsavedGuard(dirty, {
    title: "Discard this statement?",
    description: "What has been entered here has not been imported and will be lost.",
  });
  const cancel = () => guard.request(onCancel);

  const movement = useMemo(() => statementMovement(lines), [lines]);
  const gap =
    opening.value !== null && closing.value !== null
      ? subtract(subtract(closing.value, opening.value), movement)
      : null;

  const setDraftField = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setLineError(null);
  };

  const addLine = () => {
    if (!draft.transactionDate) return setLineError("Enter the line's date.");
    if (periodStart && draft.transactionDate < periodStart)
      return setLineError("The date is before the statement period.");
    if (periodEnd && draft.transactionDate > periodEnd)
      return setLineError("The date is after the statement period.");
    if (!draft.description.trim())
      return setLineError("Enter the description the bank shows.");
    if (!draft.direction) return setLineError("Choose money in or money out.");
    if (!draft.amount || isZero(draft.amount))
      return setLineError("Enter an amount greater than zero.");
    if (editing === null && lines.length >= MAX_STATEMENT_LINES)
      return setLineError(
        `A statement can have at most ${MAX_STATEMENT_LINES} lines. Split the period into two statements.`,
      );
    const line: StatementImportLine = {
      transactionDate: draft.transactionDate,
      valueDate: null,
      description: draft.description.trim(),
      reference: draft.reference.trim() || null,
      externalTransactionId: draft.externalTransactionId.trim() || null,
      amount: draft.amount,
      direction: draft.direction,
    };
    setLines((current) =>
      editing === null
        ? [...current, line]
        : current.map((l, i) => (i === editing ? line : l)),
    );
    setEditing(null);
    // Keep the date: statement lines usually arrive in date order.
    setDraft({ ...EMPTY_DRAFT, transactionDate: draft.transactionDate });
    setAmountText("");
    setAmountKey((k) => k + 1);
  };

  const editLine = (line: StatementImportLine, index: number) => {
    setEditing(index);
    setDraft({
      transactionDate: line.transactionDate,
      description: line.description,
      reference: line.reference ?? "",
      externalTransactionId: line.externalTransactionId ?? "",
      direction: line.direction,
      amount: line.amount,
    });
    setAmountText(line.amount);
    setLineError(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (inFlight.current || !desktop) return;
    const next: Record<string, string> = {};
    if (!reference.trim())
      next.reference = "Enter the statement's name or number, e.g. March 2026.";
    if (!periodStart) next.periodStart = "Enter the first day of the statement.";
    if (!periodEnd) next.periodEnd = "Enter the last day of the statement.";
    if (periodStart && periodEnd && periodStart > periodEnd)
      next.periodEnd = "The last day can't be before the first.";
    if (opening.value === null) next.opening = "Enter the opening balance.";
    if (closing.value === null) next.closing = "Enter the closing balance.";
    const outside = lines.findIndex(
      (l) =>
        (periodStart && l.transactionDate < periodStart) ||
        (periodEnd && l.transactionDate > periodEnd),
    );
    setErrors(next);
    setFailure(
      outside >= 0
        ? [`Line ${outside + 1} is dated outside the statement period.`]
        : null,
    );
    if (Object.keys(next).length || outside >= 0) return;
    inFlight.current = true;
    setPending(true);
    const result = await desktop.reconciliation.importStatement({
      requestId: requestId.current,
      bankAccountId: bankAccount.id,
      statementReference: reference.trim(),
      periodStart,
      periodEnd,
      openingBalance: opening.value!,
      closingBalance: closing.value!,
      currencyCode: bankAccount.currencyCode,
      lines,
    });
    inFlight.current = false;
    setPending(false);
    if (!result.ok) return setFailure([describeReconciliationError(result.error)]);
    if (!result.data.accepted)
      return setFailure(
        result.data.errors.length
          ? result.data.errors.map(importErrorText)
          : ["The statement was not imported. Check its lines and try again."],
      );
    onImported({ lines: lines.length, needsReview: result.data.reviewRows.length });
  };

  const currency = bankAccount.currencyCode;
  return (
    <FormPage
      title="Import bank statement"
      subtitle={`${bankAccount.accountName}. Enter the statement exactly as the bank shows it. Importing it records the bank's evidence only; it creates no accounting entries.`}
      back={{ label: bankAccount.accountName, onSelect: cancel }}
      onSubmit={submit}
      notice={
        failure ? (
          <InlineNotice tone="danger" title="The statement was not imported.">
            <ul>
              {failure.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </InlineNotice>
        ) : null
      }
      actions={
        <FormActions>
          <Button type="button" variant="secondary" onClick={cancel} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={pending}>
            {pending
              ? "Importing…"
              : `Import statement${lines.length ? ` (${lines.length} ${lines.length === 1 ? "line" : "lines"})` : ""}`}
          </Button>
        </FormActions>
      }
    >
        <FormSection title="Statement">
          <FormRow columns={3}>
            <TextInput
              label="Statement name"
              value={reference}
              onChange={(v) => {
                setReference(v);
                setErrors((e) => ({ ...e, reference: "" }));
              }}
              required
              maxLength={200}
              placeholder="e.g. March 2026 or statement number 14"
              error={errors.reference || null}
              disabled={pending}
            />
            <DateInput
              label="From"
              value={periodStart}
              onChange={(v) => {
                setPeriodStart(v);
                setErrors((e) => ({ ...e, periodStart: "" }));
              }}
              required
              error={errors.periodStart || null}
              disabled={pending}
            />
            <DateInput
              label="To"
              value={periodEnd}
              onChange={(v) => {
                setPeriodEnd(v);
                setErrors((e) => ({ ...e, periodEnd: "" }));
              }}
              min={periodStart || undefined}
              required
              error={errors.periodEnd || null}
              disabled={pending}
            />
          </FormRow>
          <FormRow columns={2}>
            <MoneyInput
              label="Opening balance"
              currency={currency}
              allowNegative
              value={opening.text}
              onChange={(v) => {
                setOpening({ text: v.text, value: v.error ? null : v.value });
                setErrors((e) => ({ ...e, opening: "" }));
              }}
              required
              error={errors.opening || null}
              help="An overdrawn balance is entered as a negative amount."
              disabled={pending}
            />
            <MoneyInput
              label="Closing balance"
              currency={currency}
              allowNegative
              value={closing.text}
              onChange={(v) => {
                setClosing({ text: v.text, value: v.error ? null : v.value });
                setErrors((e) => ({ ...e, closing: "" }));
              }}
              required
              error={errors.closing || null}
              disabled={pending}
            />
          </FormRow>
        </FormSection>

        <FormSection title="Lines">
          <LineItemForm
            title="Statement line"
            description="One line per entry on the statement."
            editing={editing !== null}
            onSubmit={addLine}
            onCancelEdit={() => {
              setEditing(null);
              setDraft(EMPTY_DRAFT);
              setAmountText("");
              setAmountKey((k) => k + 1);
              setLineError(null);
            }}
            addLabel="Add line"
            updateLabel="Update line"
            error={lineError}
            disabled={pending}
          >
            <FormRow columns={3}>
              <DateInput
                label="Date"
                value={draft.transactionDate}
                onChange={(v) => setDraftField({ transactionDate: v })}
                min={periodStart || undefined}
                max={periodEnd || undefined}
                required
                disabled={pending}
              />
              <SelectInput
                label="Money in or out"
                value={draft.direction}
                onChange={(v) =>
                  setDraftField({ direction: (v as Direction | null) ?? null })
                }
                options={DIRECTION_OPTIONS}
                placeholder="Choose"
                required
                disabled={pending}
              />
              <MoneyInput
                key={amountKey}
                label="Amount"
                currency={currency}
                allowZero={false}
                value={amountText}
                onChange={(v) => {
                  setAmountText(v.text);
                  setDraftField({ amount: v.error || !v.value ? "" : v.value });
                }}
                required
                disabled={pending}
              />
            </FormRow>
            <FormRow columns={1}>
              <TextInput
                label="Description"
                value={draft.description}
                onChange={(v) => setDraftField({ description: v })}
                maxLength={500}
                required
                disabled={pending}
              />
            </FormRow>
            <FormRow columns={2}>
              <TextInput
                label="Reference"
                value={draft.reference}
                onChange={(v) => setDraftField({ reference: v })}
                maxLength={200}
                disabled={pending}
              />
              <TextInput
                label="Bank transaction ID"
                value={draft.externalTransactionId}
                onChange={(v) => setDraftField({ externalTransactionId: v })}
                maxLength={200}
                help="The bank's own ID for the line, if the statement shows one. Without it the line can't be matched automatically, only by hand."
                disabled={pending}
              />
            </FormRow>
          </LineItemForm>

          <LineItemTable
            label="Statement lines"
            lines={lines}
            lineKey={(_l, i) => String(i)}
            editingKey={editing === null ? null : String(editing)}
            onEdit={editLine}
            onRemove={(_l, index) => {
              setLines((current) => current.filter((_x, i) => i !== index));
              if (editing === index) setEditing(null);
            }}
            disabled={pending}
            actions="menu"
            empty="No lines yet. A statement with no activity can be imported without lines."
            columns={[
              { key: "date", header: "Date", width: "7.5rem", render: (l) => shortDate(l.transactionDate) },
              {
                key: "description",
                header: "Description",
                render: (l) => (
                  <>
                    {l.description}
                    {l.reference ? <span className="muted"> · {l.reference}</span> : null}
                  </>
                ),
              },
              { key: "in", header: "Money in", numeric: true, width: "8rem", render: (l) => (l.direction === "inflow" ? money(l.amount) : "") },
              { key: "out", header: "Money out", numeric: true, width: "8rem", render: (l) => (l.direction === "outflow" ? money(l.amount) : "") },
            ]}
          />
          {gap !== null ? (
            isZero(gap) ? (
              <InlineNotice tone="info" title="The lines account for the whole change between the opening and closing balances." />
            ) : (
              <InlineNotice
                tone="warning"
                title={`The lines don't add up to the change in balance. ${money(gap)} is unaccounted for.`}
              >
                Opening {money(opening.value)} plus money in, minus money out
                should equal the closing balance of {money(closing.value)}. Check
                for a missing or mistyped line. The statement can still be
                imported, but the reconciliation won't be able to complete
                until it adds up.
              </InlineNotice>
            )
          ) : null}
        </FormSection>
        {guard.dialog}
    </FormPage>
  );
}
